import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { accountsModule, aidDirectorModule, aidReviewerModule } from './index.js'
import { IMPACT_GATE_MESSAGES } from './impact-gate-copy.js'

const clock = () => new Date('2026-12-15T12:00:00Z')
const host = () => createHost({ modules: [aidReviewerModule, aidDirectorModule, accountsModule], clock })
const as = (store, role) => { assert.equal(store.setRole(role).ok, true); store.navigate('impact-gate'); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)
const visible = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

test('the current limit, who set it and when appear beside the field', () => {
  const store = as(host(), 'aid-director')
  let out = page(store), text = visible(out)
  assert.match(text, /Limit in force 5% of students/)
  assert.match(text, /Starting value\. Nobody has changed it yet\./)
  assert.ok(out.indexOf('data-gate-current') < out.indexOf('data-form="impact-gate"'))
  assert.equal(store.setImpactGate({ maxNewlyAtRiskPct: 8 }).changed, true)
  store.navigate('impact-gate')
  text = visible(page(store))
  assert.match(text, /8% of students/)
  assert.match(text, /Set by .*\(.*\) on Dec 15, 2026, 12:00 PM/)
  assert.deepEqual(Object.keys(store.getState().impactGateSet), ['by', 'at'])
  store.setPreferences({ language: 'es-US', locale: 'es-US' })
  assert.match(visible(page(store)), /Definido por .* el 15 dic 2026/)
})

test('a typed percentage shows the number of students it allows, from current data', () => {
  const store = as(host(), 'aid-director')
  const considered = Number(/out of (\d+) considered/.exec(visible(page(store)))[1])
  assert.ok(considered > 0)
  store.draftImpactGate('10')
  const text = visible(page(store))
  assert.ok(text.includes(`Typed value: up to ${Math.floor(considered / 10)} student`), text.match(/Typed value[^.]*\./)?.[0])
  assert.match(page(store), /value="10"/, 'the field keeps what was typed')
  store.draftImpactGate('25')
  assert.match(visible(page(store)), /more than 20 percent cannot be saved/)
  store.draftImpactGate('0')
  assert.match(visible(page(store)), /no student may be newly at risk/)
  assert.equal(as(store, 'aid-reviewer').draftImpactGate('3').code, 'POLICY_DENIED')
})

test('saving above 20% is refused with a plain reason, and a save is recorded', () => {
  const store = as(host(), 'aid-director')
  const ledger = store.getState().ledger.length
  store.draftImpactGate('25')
  assert.equal(store.setImpactGate({ maxNewlyAtRiskPct: 25 }).code, 'ELIGIBILITY_RULE_REJECTED')
  assert.equal(store.getState().impactGate.maxNewlyAtRiskPct, 5)
  assert.equal(store.getState().ledger.length, ledger, 'a refused save changes nothing')
  assert.match(visible(page(store)), /The limit cannot be more than 20%\. A higher limit would let a single change put too many students at risk\. Enter 20 or less\./)
  store.setPreferences({ language: 'es-US', locale: 'es-US' })
  assert.match(visible(page(store)), /El límite no puede ser mayor que 20 %/)
  store.setPreferences({ language: 'en-US', locale: 'en-US' })
  assert.equal(store.setImpactGate({ maxNewlyAtRiskPct: 20 }).changed, true, '20 is the ceiling and is allowed')
  const entry = store.getState().ledger.at(-1)
  assert.equal(entry.action, 'policy.eligibility_impact_gate_changed')
  assert.match(entry.actor, /\(/)
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
  assert.equal(store.getState().impactGateError, null)
})

test('the list is retitled and shows blocked and passed proposals with the limit each was checked against', () => {
  const store = host()
  assert.equal(store.proposeEligibility({ minGpa: 2.5 }).code, 'ELIGIBILITY_BLOCKED')
  assert.equal(as(store, 'aid-director').setImpactGate({ maxNewlyAtRiskPct: 10 }).ok, true)
  assert.equal(as(store, 'aid-reviewer').proposeEligibility({ minGpa: 2.5 }).ok, true)
  const text = visible(page(as(store, 'aid-director')))
  assert.match(text, /Proposals checked against the limit/)
  assert.ok(!/Changes/.test(text))
  assert.match(text, /Blocked/)
  assert.match(text, /Passed/)
  assert.match(text, /Limit then: 5%/)
  assert.match(text, /Limit then: 10%/)
  assert.equal(store.getState().impactGateChecks.map((item) => item.outcome).join(), 'passed,blocked')
  assert.match(visible(page(as(host(), 'aid-director'))), /No proposal has been checked against the limit yet/)
})

test('the reviewer only reads the limit, the catalog has the same keys, and no colour is hard-coded', () => {
  const store = as(host(), 'aid-reviewer')
  const out = page(store)
  assert.ok(!/data-form="impact-gate"/.test(out))
  assert.match(visible(out), /up to 5% of students at risk/)
  assert.deepEqual(Object.keys(IMPACT_GATE_MESSAGES['es-US']).sort(), Object.keys(IMPACT_GATE_MESSAGES['en-US']).sort())
  assert.ok(!/#[0-9a-f]{3,8}\b/i.test(readFileSync(new URL('./impact-gate-copy.js', import.meta.url), 'utf8')))
})
