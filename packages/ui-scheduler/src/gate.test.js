import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { registrarSchedulerModule, schedulerModule } from './index.js'
import { SCHEDULER_MESSAGES, schedulerMessage } from './copy.js'
import { suggestLimit } from './gate-model.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const standalone = (preferences) => createHost({ modules: [schedulerModule, registrarSchedulerModule], clock, preferences })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const as = (store, role) => { assert.equal(store.setRole(role).ok, true); return store }
const OUTAGE = 'CL-100'
const main = (store) => page(store).slice(page(store).indexOf('<main'))

test('the gate messages have the same keys in English and Spanish, and every placeholder matches', () => {
  const en = SCHEDULER_MESSAGES['en-US'], es = SCHEDULER_MESSAGES['es-US']
  assert.deepEqual(Object.keys(es).sort(), Object.keys(en).sort())
  const names = (text) => [...new Set([...text.matchAll(/\{(\w+)\s*[,}]/g)].filter((match) => !/(=\d+|zero|one|two|few|many|other)\s*$/.test(text.slice(0, match.index))).map((match) => match[1]))].sort()
  for (const key of Object.keys(en)) assert.deepEqual(names(es[key]), names(en[key]), key)
})

test('the gate screen has one h1, plain definitions of unassigned and hard constraint, and the review-only handoff', () => {
  const store = as(standalone(), 'registrar'); store.navigate('scenario-gate')
  const out = main(store)
  assert.equal(out.match(/<h1\b/g).length, 1)
  assert.match(out, /<h1 id="gate-h">Scenario gate<\/h1>/)
  assert.match(out, /data-def="unassigned"[\s\S]*has no room, or whose room is out of service/)
  assert.match(out, /data-def="hard"[\s\S]*A rule a schedule must never break/)
  assert.match(out, /data-def="handoff"[\s\S]*never publishes sections, reserves rooms or enrolls students/)
  assert.match(out, /No scenarios have been sent yet\./)
  assert.match(out, /The limit has not been changed\. It is still the starting value, 2%\./)
  assert.doesNotMatch(out, /undefined|\[object Object\]|NaN/)
})

test('Save proposes a limit and nothing changes until the registrar confirms it, then the change is listed', () => {
  const store = as(standalone(), 'registrar'); store.navigate('scenario-gate')
  const ledger = store.getState().ledger.length
  assert.deepEqual(store.proposeScenarioGate({ maxUnassignedPct: 5 }), { ok: true, pending: 5 })
  assert.equal(store.getState().scenarioGate.maxUnassignedPct, 2, 'the limit is unchanged before confirmation')
  assert.equal(store.getState().ledger.length, ledger, 'nothing is recorded before confirmation')
  assert.match(main(store), /data-gate-confirm="5"[\s\S]*Change the limit to 5%\?[\s\S]*moves from 2% to 5%[\s\S]*No scenario has been sent yet\./)
  store.meta.bindings.click['gate-cancel'](store)
  assert.equal(store.getState().gatePending, null)
  assert.equal(store.getState().scenarioGate.maxUnassignedPct, 2, 'cancelling keeps the limit')
  store.proposeScenarioGate({ maxUnassignedPct: 5 })
  assert.equal(store.meta.bindings.click['gate-confirm'](store).changed, true)
  assert.equal(store.getState().scenarioGate.maxUnassignedPct, 5)
  assert.equal(store.getState().ledger.at(-1).action, 'policy.scenario_gate_changed')
  assert.match(main(store), /data-gate-history[\s\S]*Registrar[\s\S]*changed the limit from 2% to 5\./i.source ? /data-gate-history[\s\S]*changed the limit from 2% to 5%\./ : /x/)
  assert.equal(store.proposeScenarioGate({ maxUnassignedPct: 11 }).code, 'SCHEDULE_RULE_REJECTED')
  assert.equal(store.getState().gatePending, null)
  assert.equal(store.proposeScenarioGate({ maxUnassignedPct: 5 }).changed, false)
  assert.equal(as(store, 'scheduler').proposeScenarioGate({ maxUnassignedPct: 4 }).code, 'POLICY_DENIED')
})

test('each sent scenario shows its unassigned share against the limit it was checked with, hard violations and who sent it', () => {
  const store = standalone()
  store.setWhatIf({ demandPct: 100, roomOutage: OUTAGE })
  assert.equal(as(store, 'registrar').setScenarioGate({ maxUnassignedPct: 5 }).ok, true)
  const sent = as(store, 'scheduler').requestApproval()
  assert.equal(sent.ok, true)
  assert.equal(as(store, 'registrar').setScenarioGate({ maxUnassignedPct: 1 }).ok, true)
  store.navigate('scenario-gate')
  const scenario = store.getState().scenarios[0], out = main(store)
  assert.equal(scenario.checked.limitPct, 5, 'a scenario already sent keeps the limit it was checked against')
  assert.ok(scenario.checked.unassigned > 0)
  assert.match(out, new RegExp(`data-scenario="${scenario.id}"[\\s\\S]*100% of expected demand, room ${OUTAGE} out of service`))
  assert.match(out, /data-unassigned>[^<]*of \d+ sections, against a limit of 5%/)
  assert.match(out, /data-hard>None</)
  assert.match(out, /data-sent-by>Casey Nguyen|data-sent-by>[A-Z]\w+ \w+/)
  assert.match(out, /data-sent-group="waiting"/)
  assert.match(out, /<summary>Which sections have no room, and why<\/summary>[\s\S]*its room is out of service/)
  // Decided history: the registrar's decision and reason.
  assert.equal(store.decide(sent.proposalId, 'approve', 'Within our limits').ok, true)
  store.navigate('scenario-gate')
  assert.match(main(store), /data-sent-group="decided"[\s\S]*approved it on .*: Within our limits/)
  assert.match(main(store), /data-action="prepare-handoff"/)
})

test('the assistant explains and proposes a limit with its trade-off but never saves or decides', () => {
  const store = as(standalone(), 'registrar')
  assert.equal(store.setScenarioGate({ maxUnassignedPct: 1 }).ok, true)
  store.setRole('scheduler'); store.setWhatIf({ demandPct: 100, roomOutage: OUTAGE }); store.setRole('registrar')
  const suggestion = suggestLimit(store.getState())
  assert.equal(suggestion.kind, 'raise')
  assert.ok(suggestion.proposed > 1 && suggestion.extra >= 1)
  store.navigate('scenario-gate')
  assert.match(main(store), /data-gate-assist[\s\S]*Raising the limit to [\d.]+% would let it come to you\. The trade-off: up to \d+ more sections? could be left without a room/)
  store.ask('Why is it blocked? Suggest a limit')
  const answer = store.getState().answer
  assert.equal(answer.title, 'The scenario gate')
  assert.match(answer.lines.join(' '), /No scenario has been sent to you yet/)
  assert.match(answer.lines.join(' '), /Raising the limit to/)
  assert.equal(store.getState().scenarioGate.maxUnassignedPct, 1, 'asking changes no limit')
  assert.equal(store.getState().gatePending, null)
  assert.equal(store.getState().scenarios.length, 0)
  // No limit helps a scenario that breaks a hard constraint or exceeds the ceiling.
  store.setRole('scheduler'); store.setWhatIf({ demandPct: 100, roomOutage: '' }); store.setRole('registrar')
  assert.equal(suggestLimit(store.getState()).kind, 'admitted')
})

test('the gate screen reads in Spanish with formatted numbers and no English left', () => {
  const store = as(standalone({ language: 'es-US', locale: 'es-US' }), 'registrar'); store.navigate('scenario-gate')
  const out = main(store)
  assert.match(out, /<h1 id="gate-h">Condición del escenario<\/h1>/)
  assert.match(out, /Restricción estricta/)
  assert.doesNotMatch(out, /Scenario gate|What these words mean|No scenarios have been sent/)
  assert.equal(schedulerMessage({ preferences: { language: 'es-US', locale: 'de-DE' } }, 'gate.current', { limit: '2 %' }).includes('2 %'), true)
})

test('the scheduler sees the rule but no form, and the gate screen uses tokens and escaped records only', () => {
  const store = as(standalone(), 'scheduler'); store.navigate('scenario-gate')
  assert.doesNotMatch(main(store), /data-form="scenario-gate"/)
  assert.match(main(store), /up to 2% of its sections without a room/)
  const source = ['gate-view.js', 'gate-copy.js', 'gate-model.js'].map((file) => readFileSync(new URL(file, import.meta.url), 'utf8')).join('\n')
  assert.doesNotMatch(source, /#[0-9a-fA-F]{3,8}\b/, 'no hex colours')
  assert.doesNotMatch(source, /innerHTML/)
})
