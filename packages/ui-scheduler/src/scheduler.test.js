import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { operationsModule } from '@highered/ui-operations'
import { registrarSchedulerModule, schedulerModule } from './index.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const modules = [schedulerModule, registrarSchedulerModule]
const standalone = () => { const store = createHost({ modules, clock }); store.navigate('scenario'); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)
const as = (store, role) => { assert.equal(store.setRole(role).ok, true); if (role === 'scheduler') store.navigate('scenario'); return store }

const OUTAGE = 'CL-100'

test('the scheduler module runs alone with Home and opens the scenario as it stands', () => {
  const store = createHost({ modules, clock })
  assert.equal(store.getState().role, 'scheduler')
  assert.equal(store.getState().route, 'scheduler-home')
  assert.match(page(store), /Open Scenario/)
  store.navigate('scenario')
  assert.match(page(store), /Current schedule/)
  assert.deepEqual(store.getState().scenarioGate, { maxHardViolations: 0, maxUnassignedPct: 2 })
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

test('assumptions are checked, and a modeled result is labelled as modeled', () => {
  const store = standalone()
  for (const bad of [49, 201, 100.5, Number.NaN]) assert.equal(store.setWhatIf({ demandPct: bad }).code, 'WHATIF_INVALID', String(bad))
  assert.equal(store.setWhatIf({ demandPct: 100, roomOutage: 'no-such-room' }).code, 'WHATIF_INVALID')
  assert.equal(store.setWhatIf({ demandPct: 130, roomOutage: OUTAGE }).ok, true)
  assert.match(page(store), /What-if \(modeled\)/)
  assert.match(page(store), /its room is out of service/)
  assert.equal(as(store, 'registrar').setWhatIf({ demandPct: 120 }).code, 'POLICY_DENIED')
})

test('a scenario within the gate goes to the registrar, who decides it and prepares the handoff', () => {
  const store = standalone()
  const sent = store.requestApproval()
  assert.equal(sent.ok, true)
  assert.equal(store.requestApproval().code, 'SCENARIO_REQUESTED')
  assert.equal(store.decide(sent.proposalId, 'approve', 'Mine').code, 'POLICY_DENIED', 'the scheduler cannot approve their own scenario')
  const proposal = store.getState().proposals.find((item) => item.id === sent.proposalId)
  assert.equal(proposal.approverRole, 'registrar')
  assert.equal(proposal.impact['hard violations'], 0)
  assert.equal(as(store, 'scheduler').prepareHandoff(sent.scenarioId).code, 'POLICY_DENIED')
  as(store, 'registrar')
  assert.equal(store.prepareHandoff(sent.scenarioId).code, 'SCENARIO_NOT_APPROVED', 'not before the registrar decides')
  assert.equal(store.decide(sent.proposalId, 'approve', 'Within our limits').ok, true)
  const handoff = store.prepareHandoff(sent.scenarioId)
  assert.equal(handoff.ok, true)
  assert.equal(store.prepareHandoff(sent.scenarioId).code, 'SCENARIO_REQUESTED')
  const request = store.getState().proposals.find((item) => item.id === handoff.proposalId)
  assert.equal(request.approverRole, 'scheduler')
  assert.equal(request.impact['published automatically'], 'never')
  assert.equal(store.decide(handoff.proposalId, 'approve', 'Mine').code, 'POLICY_DENIED', 'the registrar cannot accept their own handoff')
  assert.equal(as(store, 'scheduler').decide(handoff.proposalId, 'approve', 'Taking it in for review').ok, true)
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('a tighter gate blocks a room outage the default allowed, and the screen says why', () => {
  const store = standalone()
  store.setWhatIf({ demandPct: 100, roomOutage: OUTAGE })
  assert.equal(as(store, 'registrar').setScenarioGate({ maxUnassignedPct: 1 }).ok, true)
  as(store, 'scheduler')
  assert.equal(store.requestApproval().code, 'SCENARIO_BLOCKED')
  assert.match(page(store), /Too many sections have no room/)
  assert.doesNotMatch(page(store), /data-action="request-approval"/)
})

test('only the registrar moves the gate, within its ceiling, and each change is recorded', () => {
  const store = standalone()
  assert.equal(store.setScenarioGate({ maxUnassignedPct: 5 }).code, 'POLICY_DENIED', 'the scheduler cannot')
  as(store, 'registrar')
  for (const bad of [11, -1, Number.NaN]) assert.equal(store.setScenarioGate({ maxUnassignedPct: bad }).code, 'SCHEDULE_RULE_REJECTED', String(bad))
  assert.equal(store.setScenarioGate({ maxHardViolations: 3 }).code, 'SCHEDULE_RULE_REJECTED', 'a hard constraint is never traded away')
  assert.equal(store.getState().scenarioGate.maxUnassignedPct, 2)
  const before = store.getState().ledger.length
  assert.equal(store.setScenarioGate({ maxUnassignedPct: 2 }).changed, false)
  assert.equal(store.getState().ledger.length, before, 'no change, no record')
  assert.equal(store.setScenarioGate({ maxUnassignedPct: 5 }).ok, true)
  assert.equal(store.getState().ledger.at(-1).action, 'policy.scenario_gate_changed')
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('the gate screen shows a form only to the registrar', () => {
  const store = standalone()
  assert.doesNotMatch(page(as(store, 'scheduler').navigate('scenario-gate') && store), /data-form="scenario-gate"/)
  assert.match(page(as(store, 'registrar').navigate('scenario-gate') && store), /data-form="scenario-gate"/)
})

test('changes are paused while the audit record is unverified', () => {
  const store = createHost({ modules: [...modules, operationsModule], clock })
  assert.equal(as(store, 'admin').injectFault().ok, true)
  as(store, 'registrar')
  assert.equal(store.setScenarioGate({ maxUnassignedPct: 5 }).code, 'LEDGER_INTEGRITY')
  assert.equal(as(store, 'scheduler').requestApproval().code, 'LEDGER_INTEGRITY')
})

test('the package writes nothing to the page directly and holds no colour values', () => {
  for (const name of readdirSync(new URL('.', import.meta.url)).filter((file) => file.endsWith('.js') && !file.endsWith('.test.js'))) {
    const src = readFileSync(new URL(name, import.meta.url), 'utf8')
    assert.ok(!/\.innerHTML\s*=/.test(src), `${name} writes innerHTML`)
    assert.ok(!/#[0-9a-f]{3,8}\b/i.test(src.replace(/\/\/.*$/gm, '')), `${name} holds a colour value`)
  }
})
