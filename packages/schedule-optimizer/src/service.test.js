import assert from 'node:assert/strict'
import test from 'node:test'
import { createScheduleReadHandlers, createScheduleService, DEFAULT_SCENARIO_GATE, validateScenarioGate } from './service.js'

const service = createScheduleService()

test('the observed scenario has no hard violations and uses counts and section ids only', () => {
  const scenario = service.scenario('2026-fall')
  assert.equal(scenario.basis, 'observed')
  assert.equal(scenario.hardViolations, 0)
  assert.ok(scenario.unassignedSections.every((item) => Object.keys(item).sort().join() === 'courseId,id,reason'))
})

test('a room outage leaves sections unassigned and is labelled modeled', () => {
  const room = service.rooms().find((item) => service.simulate({ roomOutage: item.id }).unassigned > 0)
  const result = service.simulate({ roomOutage: room.id })
  assert.equal(result.basis, 'modeled')
  assert.ok(result.unassigned > 0)
  assert.ok(result.unassignedSections.every((item) => item.reason === 'room-unavailable'))
})

test('higher demand raises seats short and lowers nothing else', () => {
  const base = service.simulate({ demandPct: 100 })
  const high = service.simulate({ demandPct: 150 })
  assert.ok(high.seatsShort > base.seatsShort)
  assert.equal(high.hardViolations, base.hardViolations)
})

test('the gate blocks a scenario above the unassigned limit and an office can tighten it', () => {
  const room = service.rooms().find((item) => service.simulate({ roomOutage: item.id }).unassigned > 0)
  const outage = { roomOutage: room.id }
  const tight = { ...DEFAULT_SCENARIO_GATE, maxUnassignedPct: 0 }
  assert.equal(service.approvalGate('2026-fall', DEFAULT_SCENARIO_GATE).allowed, true)
  const blocked = service.approvalGate('2026-fall', tight, outage)
  assert.equal(blocked.allowed, false)
  assert.ok(blocked.blockers[0].startsWith('unassigned:'))
})

test('a hard constraint cannot be traded away, and the unassigned limit has a ceiling', () => {
  assert.deepEqual(validateScenarioGate(DEFAULT_SCENARIO_GATE), [])
  assert.ok(validateScenarioGate({ ...DEFAULT_SCENARIO_GATE, maxHardViolations: 1 }).length >= 1)
  assert.ok(validateScenarioGate({ ...DEFAULT_SCENARIO_GATE, maxUnassignedPct: 50 }).length >= 1)
})

test('the handoff is review-only and says why it is never published automatically', () => {
  const handoff = service.handoff('2026-fall')
  assert.equal(handoff.autoPublish, false)
  assert.ok(handoff.reasons.length >= 2)
})

test('handlers are staff-only reads and clamp the demand input', () => {
  const handlers = createScheduleReadHandlers(service)
  assert.ok(handlers['highered.schedule-optimizer.scenario'].roles.includes('scheduler'))
  assert.equal(handlers['highered.schedule-optimizer.scenario'].roles.includes('student'), false)
  assert.equal(handlers['highered.schedule-optimizer.simulation'].run({ query: { demandPct: '9000' } }).demandPct, 100)
})

test('only the unassigned limit can be moved on the gate', async () => {
  const { applyScenarioGateChange } = await import('./service.js')
  assert.equal(applyScenarioGateChange(DEFAULT_SCENARIO_GATE, { maxUnassignedPct: 5 }).ok, true)
  assert.equal(applyScenarioGateChange(DEFAULT_SCENARIO_GATE, { maxHardViolations: 1 }).ok, false)
  assert.equal(applyScenarioGateChange(DEFAULT_SCENARIO_GATE, { maxUnassignedPct: 40 }).ok, false)
})
