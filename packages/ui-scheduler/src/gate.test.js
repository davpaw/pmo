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

test('the gate screen has one h1 and short empty states; About this page says the explanation is unavailable when no platform answers', () => {
  const store = as(standalone(), 'registrar'); store.navigate('scenario-gate')
  const out = main(store)
  assert.equal(out.match(/<h1\b/g).length, 1)
  assert.match(out, /<h1 id="gate-h">Scenario gate<\/h1>/)
  assert.doesNotMatch(out, /data-def=/, 'the definitions left the screen')
  assert.match(out, /None sent yet\./)
  assert.match(out, /Never changed; still 2%\./)
  store.ask('About this page')
  const about = main(store)
  assert.match(about, /The explanation is not available right now\. Nothing was changed\./)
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
  assert.match(out, /<summary>Sections without a room<\/summary>[\s\S]*its room is out of service/)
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
  assert.match(main(store), /data-gate-assist[\s\S]*raising the limit to [\d.]+% admits it, leaving up to \d+ more sections? without a room/)
  store.ask('Why is it blocked? Suggest a limit')
  const answer = store.getState().answer
  assert.equal(answer.title, 'The scenario gate')
  assert.match(answer.lines.join(' '), /No scenario has been sent to you yet/)
  assert.match(answer.lines.join(' '), /raising the limit to/)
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
  assert.match(out, /Máximo sin asignar/)
  assert.doesNotMatch(out, /Scenario gate|What these words mean|No scenarios have been sent/)
  assert.equal(schedulerMessage({ preferences: { language: 'es-US', locale: 'de-DE' } }, 'gate.current', { limit: '2 %' }).includes('2 %'), true)
})

test('the scheduler sees the rule but no form, and the gate screen uses tokens and escaped records only', () => {
  const store = as(standalone(), 'scheduler'); store.navigate('scenario-gate')
  assert.doesNotMatch(main(store), /data-form="scenario-gate"/)
  assert.match(main(store), /data-gate-rule="unassigned"[\s\S]*Limit: 2% · Current: 0%/)
  assert.match(main(store), /data-gate-rule="hard"[\s\S]*Limit: 0 · Current: 0/)
  const source = ['gate-view.js', 'gate-copy.js', 'gate-model.js'].map((file) => readFileSync(new URL(file, import.meta.url), 'utf8')).join('\n')
  assert.doesNotMatch(source, /#[0-9a-fA-F]{3,8}\b/, 'no hex colours')
  assert.doesNotMatch(source, /innerHTML/)
})

test('scheduler exception text is editable local data and never changes the gate or sends a proposal', () => {
 const store = as(standalone(), 'scheduler');store.navigate('scenario-gate')
 const gate = structuredClone(store.getState().scenarioGate), before = store.getState().proposals.length
 assert.equal(store.draftGateException().ok, true)
 assert.match(store.getState().gateExceptionDraft, /Please review the scheduling assumptions/)
 assert.equal(store.editGateException('Please review <script>changeGate()</script>').ok, true)
 assert.match(main(store), /&lt;script&gt;changeGate\(\)&lt;\/script&gt;/)
 assert.match(main(store), /Draft only; the gate stays unchanged/)
 assert.deepEqual(store.getState().scenarioGate, gate)
 assert.equal(store.getState().proposals.length, before)
 assert.equal(store.editGateException('x'.repeat(2001)).ok, false)
 store.setRole('registrar')
 assert.equal(store.getState().gateExceptionDraft, null)
 assert.equal(store.draftGateException().ok, false)
 assert.equal(store.editGateException('Change it.').ok, false)
})
