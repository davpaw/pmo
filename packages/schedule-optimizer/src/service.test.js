import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultDataset } from '@highered/synthetic-data'
import { createScheduleReadHandlers, createScheduleService, DEFAULT_SCENARIO_GATE, HARD_VIOLATION_KINDS, validateScenarioGate } from './service.js'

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

const meet = (days, start, end) => ({ days, start, end })
const sect = (id, roomId, instructorId, meeting, extra = {}) => ({ id, term: '2026-fall', courseId: `C-${id}`, capacity: 20, enrolled: 10, meeting, roomId, instructorId, modality: 'In person', status: 'open', ...extra })
const small = (sections, rules) => {
  const base = defaultDataset()
  const rooms = [
    { id: 'R1', building: 'Alpha', number: '1', capacity: 30 },
    { id: 'R2', building: 'Alpha', number: '2', capacity: 30 },
    { id: 'R3', building: 'Beta', number: '3', capacity: 30 },
  ]
  return createScheduleService({ ...base, tables: { ...base.tables, rooms, sections } }, { rules })
}
const kindsOf = (sections, rules) => small(sections, rules).scenario('2026-fall').violationKinds.sort()

test('a clean small schedule has no hard violations', () => {
  const result = small([sect('A', 'R1', 'I1', meet(['M'], 540, 630)), sect('B', 'R2', 'I2', meet(['M'], 540, 630))]).scenario('2026-fall')
  assert.equal(result.hardViolations, 0)
  assert.deepEqual(result.violationCounts, {})
})

test('room and instructor double-booking are still hard violations', () => {
  assert.deepEqual(kindsOf([sect('A', 'R1', 'I1', meet(['M'], 540, 630)), sect('B', 'R1', 'I1', meet(['M'], 600, 690))]), ['instructor-double-booked', 'room-double-booked'])
  assert.deepEqual(kindsOf([sect('A', 'R1', 'I1', meet(['M'], 540, 630)), sect('B', null, 'I1', meet(['M'], 600, 690))]), ['instructor-double-booked'], 'an instructor cannot be in two places even if one section has no room yet')
})

test('a section larger than its room, or enrolled past its own capacity, is a hard violation', () => {
  assert.deepEqual(kindsOf([sect('A', 'R1', 'I1', meet(['M'], 540, 630), { capacity: 35, enrolled: 10 })]), ['capacity-over-room'])
  assert.deepEqual(kindsOf([sect('A', 'R1', 'I1', meet(['M'], 540, 630), { capacity: 20, enrolled: 31 })]).sort(), ['over-room-capacity', 'over-section-capacity'])
})

test('a meeting outside teaching hours is a hard violation, and the hours are the registrar\u2019s to set', () => {
  const early = sect('A', 'R1', 'I1', meet(['M'], 6 * 60, 7 * 60 + 30))
  const late = sect('B', 'R2', 'I2', meet(['M'], 21 * 60, 22 * 60 + 30))
  assert.deepEqual(kindsOf([early, late]), ['outside-teaching-hours'])
  assert.equal(small([early, late]).scenario('2026-fall').violationCounts['outside-teaching-hours'], 2)
  assert.equal(small([early, late], { teachingHours: { start: 300, end: 1400 } }).scenario('2026-fall').hardViolations, 0)
})

test('an instructor needs travel time between buildings, but not within one', () => {
  const first = sect('A', 'R1', 'I1', meet(['M'], 540, 600))
  assert.deepEqual(kindsOf([first, sect('B', 'R3', 'I1', meet(['M'], 605, 660))]), ['instructor-travel-gap'])
  assert.deepEqual(kindsOf([first, sect('B', 'R3', 'I1', meet(['M'], 610, 660))]), [], 'ten minutes is enough')
  assert.deepEqual(kindsOf([first, sect('B', 'R2', 'I1', meet(['M'], 600, 660))]), [], 'same building needs none')
  assert.deepEqual(kindsOf([first, sect('B', 'R3', 'I1', meet(['Tu'], 600, 660))]), [], 'different days')
  assert.deepEqual(kindsOf([first, sect('B', 'R3', 'I1', meet(['M'], 605, 660))], { minTravelMinutes: 0 }), [])
})

test('an instructor load limit is off until set, then counts every live section', () => {
  const rows = [sect('A', 'R1', 'I1', meet(['M'], 540, 600)), sect('B', 'R1', 'I1', meet(['Tu'], 540, 600)), sect('C', 'R1', 'I1', meet(['W'], 540, 600)), sect('D', 'R1', 'I1', meet(['Th'], 540, 600), { status: 'cancelled' })]
  assert.deepEqual(kindsOf(rows), [])
  assert.deepEqual(kindsOf(rows, { maxSectionsPerInstructor: 2 }), ['instructor-overloaded'])
  assert.deepEqual(kindsOf(rows, { maxSectionsPerInstructor: 3 }), [], 'the cancelled section does not count')
})

test('a cancelled section and an online section do not hold a room', () => {
  const held = sect('A', 'R1', 'I1', meet(['M'], 540, 630))
  assert.deepEqual(kindsOf([held, sect('B', 'R1', 'I2', meet(['M'], 540, 630), { status: 'cancelled' })]), [])
  assert.deepEqual(kindsOf([held, sect('B', 'R1', 'I2', meet(['M'], 540, 630), { modality: 'Online' })]), [])
  assert.deepEqual(kindsOf([held, sect('B', 'R1', 'I1', meet(['M'], 540, 630), { modality: 'Online' })]), ['instructor-double-booked'], 'an online section still needs its instructor')
})

test('a meeting that cannot be read and a room that is not on file are hard violations, not a crash', () => {
  assert.deepEqual(kindsOf([sect('A', 'R1', 'I1', { days: [], start: 540, end: 600 }), sect('B', 'R1', 'I2', meet(['M'], 700, 600))]), ['invalid-meeting'])
  assert.deepEqual(kindsOf([sect('A', 'RX', 'I1', meet(['M'], 540, 600))]), ['unknown-room'])
})

test('the gate blocks a scenario with any new kind of hard violation, and the kinds are named', () => {
  const bad = small([sect('A', 'R1', 'I1', meet(['M'], 6 * 60, 7 * 60))])
  const gate = bad.approvalGate('2026-fall')
  assert.equal(gate.allowed, false)
  assert.ok(gate.blockers[0].startsWith('hard-violations:1>0'))
  assert.ok(HARD_VIOLATION_KINDS.includes('outside-teaching-hours'))
})

test('hard-rule counts name kinds and section ids only, never a person', () => {
  const text = JSON.stringify(small([sect('A', 'R1', 'I-SECRET', meet(['M'], 6 * 60, 7 * 60))]).scenario('2026-fall'))
  assert.doesNotMatch(text, /I-SECRET/)
})


test('the scheduling room read contains only source identifiers, buildings and capacity', () => {
  const rooms = createScheduleReadHandlers(service)['highered.schedule-optimizer.scenario'].run({ query: { view: 'rooms' } }).rooms
  assert.ok(rooms.length > 0)
  for (const room of rooms) {
    assert.deepEqual(Object.keys(room).sort(), ['building', 'capacity', 'id'])
    assert.equal(typeof room.id, 'string')
    assert.equal(typeof room.building, 'string')
    assert.equal(typeof room.capacity, 'number')
  }
})
