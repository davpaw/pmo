import test from 'node:test'
import { EXPLAIN } from './page-asks.js'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { operationsModule } from '@highered/ui-operations'
import { accountsModule, aidDirectorModule, aidReviewerModule } from './index.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const modules = [aidReviewerModule, aidDirectorModule, accountsModule]
const standalone = () => createHost({ modules, clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const as = (store, role) => { assert.equal(store.setRole(role).ok, true); return store }

test('the money modules run alone and open on the reviewer’s eligibility screen', () => {
  const store = standalone()
  assert.equal(store.getState().role, 'aid-reviewer')
  assert.equal(store.getState().route, 'eligibility')
  assert.match(page(store), /GPA at least 2\.00, pace at least 67%/)
  assert.deepEqual(store.getState().impactGate, { maxNewlyAtRiskPct: 5 })
  assert.deepEqual(store.getState().planTerms, { maxInstallments: 4, minBalanceCents: 50000 })
})

test('every screen renders for every role', () => {
  const store = standalone()
  for (const [role, routes] of Object.entries(store.meta.routes)) {
    as(store, role)
    for (const route of routes) {
      store.navigate(route.id)
      assert.ok(!/undefined|\[object Object\]|NaN/.test(page(store)), `${role}/${route.id}`)
    }
  }
})

test('a preview shows the modeled effect without sending anything, and small counts are a floor', () => {
  const store = standalone()
  const open = store.getState().proposals.length
  assert.equal(store.previewEligibility({ minGpa: 2.25, minPace: 67 }).ok, true)
  assert.match(page(store), /Modeled effect/)
  assert.match(page(store), /fewer than 5/)
  assert.equal(store.getState().proposals.length, open)
  for (const bad of [{ minGpa: Number.NaN }, { minGpa: 4.5 }, { minPace: -1 }, { minPace: 101 }]) {
    assert.equal(store.previewEligibility(bad).code, 'ELIGIBILITY_RULE_REJECTED', JSON.stringify(bad))
  }
  assert.equal(as(store, 'aid-director').previewEligibility({ minGpa: 2.25 }).code, 'POLICY_DENIED')
})

test('a change within the gate goes to the director, who decides it; the reviewer cannot', () => {
  const store = standalone()
  const sent = store.proposeEligibility({ minGpa: 2.25, minPace: 67 })
  assert.equal(sent.ok, true)
  assert.equal(store.proposeEligibility({ minGpa: 2.25, minPace: 67 }).code, 'ELIGIBILITY_REQUESTED')
  assert.equal(store.decide(sent.proposalId, 'approve', 'Mine').code, 'POLICY_DENIED')
  const proposal = store.getState().proposals.find((item) => item.id === sent.proposalId)
  assert.equal(proposal.approverRole, 'aid-director')
  assert.equal(proposal.impact.basis, 'modeled')
  assert.match(page(store), /Awaiting the director/)
  assert.match(page(store), /GPA at least 2\.00/, 'still the old thresholds until the director decides')
  as(store, 'aid-director')
  assert.equal(store.decide(sent.proposalId, 'approve', 'Effect understood').ok, true)
  as(store, 'aid-reviewer')
  assert.match(page(store), /GPA at least 2\.25, pace at least 67%/)
  assert.match(page(store), /In force/)
  assert.equal(store.proposeEligibility({ minGpa: 2.25, minPace: 67 }).code, 'ELIGIBILITY_UNCHANGED')
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('a declined change leaves the thresholds where they were', () => {
  const store = standalone()
  const sent = store.proposeEligibility({ minGpa: 2.25 })
  assert.equal(as(store, 'aid-director').decide(sent.proposalId, 'reject', 'Not this term').ok, true)
  as(store, 'aid-reviewer')
  assert.match(page(store), /GPA at least 2\.00/)
  assert.match(page(store), /Declined/)
})

test('a change over the director’s limit is blocked until the director widens it', () => {
  const store = standalone()
  assert.equal(store.proposeEligibility({ minGpa: 2.5 }).code, 'ELIGIBILITY_BLOCKED')
  store.previewEligibility({ minGpa: 2.5 })
  assert.match(page(store), /Over the limit/)
  assert.equal(store.setImpactGate({ maxNewlyAtRiskPct: 10 }).code, 'POLICY_DENIED', 'the reviewer cannot loosen the check on their own proposal')
  assert.equal(as(store, 'aid-director').setImpactGate({ maxNewlyAtRiskPct: 10 }).ok, true)
  assert.equal(as(store, 'aid-reviewer').proposeEligibility({ minGpa: 2.5 }).ok, true)
})

test('the director moves the gate within its ceiling and each change is recorded', () => {
  const store = as(standalone(), 'aid-director')
  for (const bad of [21, -1, Number.NaN]) assert.equal(store.setImpactGate({ maxNewlyAtRiskPct: bad }).code, 'ELIGIBILITY_RULE_REJECTED', String(bad))
  const before = store.getState().ledger.length
  assert.equal(store.setImpactGate({ maxNewlyAtRiskPct: 5 }).changed, false)
  assert.equal(store.getState().ledger.length, before, 'no change, no record')
  assert.equal(store.setImpactGate({ maxNewlyAtRiskPct: 8 }).changed, true)
  assert.equal(store.getState().ledger.at(-1).action, 'policy.eligibility_impact_gate_changed')
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('student accounts sets plan terms within the limits, and only they can', () => {
  const store = standalone()
  assert.equal(store.setPlanTerms({ maxInstallments: 6 }).code, 'POLICY_DENIED')
  as(store, 'student-accounts')
  for (const bad of [{ maxInstallments: 11 }, { maxInstallments: 1 }, { maxInstallments: 2.5 }, { maxInstallments: Number.NaN }, { minBalanceCents: -1 }, { minBalanceCents: Number.NaN }]) {
    assert.equal(store.setPlanTerms(bad).code, 'PLAN_TERMS_REJECTED', JSON.stringify(bad))
  }
  assert.equal(store.getState().planTerms.maxInstallments, 4)
  const before = store.getState().ledger.length
  assert.equal(store.setPlanTerms({ maxInstallments: 4 }).changed, false)
  assert.equal(store.getState().ledger.length, before, 'no change, no record')
  assert.equal(store.setPlanTerms({ maxInstallments: 6, minBalanceCents: 20000 }).changed, true)
  assert.equal(store.getState().ledger.at(-1).action, 'policy.plan_terms_changed')
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
  store.navigate('plan-terms')
  assert.match(page(store), /value="6"/)
})

test('the accounts screen shows counts, never names or ids', () => {
  const store = as(standalone(), 'student-accounts')
  store.navigate('accounts')
  assert.match(page(store), /With a balance/)
  assert.doesNotMatch(page(store), /S1\d{6}/)
})

test('forms appear only for the role that may use them', () => {
  const store = standalone()
  assert.match(page(store), /data-form="eligibility-rule"/)
  assert.doesNotMatch(page(store.navigate('impact-gate') && store), /data-form="impact-gate"/)
  assert.match(page(as(store, 'aid-director').navigate('impact-gate') && store), /data-form="impact-gate"/)
})

test('changes are paused while the audit record is unverified', () => {
  const store = createHost({ modules: [...modules, operationsModule], clock })
  assert.equal(as(store, 'admin').injectFault().ok, true)
  assert.equal(as(store, 'aid-director').setImpactGate({ maxNewlyAtRiskPct: 8 }).code, 'LEDGER_INTEGRITY')
  assert.equal(as(store, 'student-accounts').setPlanTerms({ maxInstallments: 6 }).code, 'LEDGER_INTEGRITY')
  assert.equal(as(store, 'aid-reviewer').proposeEligibility({ minGpa: 2.25 }).code, 'LEDGER_INTEGRITY')
})

test('the package writes nothing to the page directly and holds no colour values', () => {
  for (const name of readdirSync(new URL('.', import.meta.url)).filter((file) => file.endsWith('.js') && !file.endsWith('.test.js'))) {
    const src = readFileSync(new URL(name, import.meta.url), 'utf8')
    assert.ok(!/\.innerHTML\s*=/.test(src), `${name} writes innerHTML`)
    assert.ok(!/#[0-9a-f]{3,8}\b/i.test(src.replace(/\/\/.*$/gm, '')), `${name} holds a colour value`)
  }
})

test('reconciliation shows counts and totals to student accounts only, never a name', () => {
  const store = as(standalone(), 'student-accounts')
  store.navigate('reconciliation')
  assert.match(page(store), /Where records do not agree/)
  assert.match(page(store), /Accounts with an exception/)
  assert.ok(!/\bstu-\d|S-\d{3}/.test(page(store)), 'no student identifier on the page')
  for (const role of ['aid-reviewer', 'aid-director']) {
    assert.ok(!as(store, role) || !store.meta.routes[role].some((route) => route.id === 'reconciliation'), role)
  }
})

test('a plan request is checked against the terms in force and nothing is sent', () => {
  const store = as(standalone(), 'student-accounts')
  const proposals = store.getState().proposals.length
  const fits = store.checkPlanRequest({ balanceCents: 120000, installments: 4 })
  assert.deepEqual(fits, { ok: true, fits: true })
  const schedule = store.getState().planCheck.schedule
  assert.equal(schedule.length, 4)
  assert.equal(schedule.reduce((total, item) => total + item.amountCents, 0), 120000)
  store.navigate('plan-check')
  assert.match(page(store), /Fits the terms/)
  assert.equal(store.checkPlanRequest({ balanceCents: 120000, installments: 12 }).fits, false)
  assert.match(page(store), /more installments than the terms allow/)
  assert.equal(store.checkPlanRequest({ balanceCents: 20000, installments: 4 }).fits, false)
  assert.match(page(store), /below the smallest balance/)
  for (const bad of [{ balanceCents: Number.NaN, installments: 4 }, { balanceCents: -1, installments: 4 }, { balanceCents: 200_000_000, installments: 4 }, { balanceCents: 1000, installments: 2.5 }, { balanceCents: 1000, installments: 25 }]) {
    assert.equal(store.checkPlanRequest(bad).code, 'PLAN_CHECK_REJECTED', JSON.stringify(bad))
  }
  assert.equal(store.getState().proposals.length, proposals)
  assert.equal(as(store, 'aid-reviewer').checkPlanRequest({ balanceCents: 120000, installments: 4 }).code, 'POLICY_DENIED')
})

test('the reviewer sees disbursement dates and aid across years, and the aid terms are shown without a way to change them here', () => {
  const store = standalone()
  store.navigate('aid-disbursement')
  assert.match(page(store), /Where awards stand/)
  assert.match(page(store), /How firm each date is/)
  store.navigate('aid-multi-year')
  assert.match(page(store), /data-modeled/)
  // 8.2.39: the caution line moved to the page explanation.
  assert.match(EXPLAIN.multiYear.messages['en-US'], /modeled, not promised/)
  store.navigate('aid-terms')
  assert.match(page(store), /Maximum timeframe[\s\S]*Not set/)
  const terms = page(store).split('id="terms-aid-h"')[1].split('</section>')[0]
  assert.equal((terms.match(/<form/g) || []).length, 1, 'the only form drafts a request; no term can be edited')
  assert.match(terms, /data-form="terms-request"/)
  const director = as(store, 'aid-director')
  director.navigate('aid-terms')
  assert.match(page(director), /Timeframe and renewal terms/)
  for (const role of ['student-accounts']) assert.ok(!store.meta.routes[role].some((route) => route.id === 'aid-terms'))
})
