import assert from 'node:assert/strict'
import test from 'node:test'
import { validateEvent } from '../../../src/contracts/event.js'
import { MAINTENANCE_SCHEDULED_EVENT, ROOMMATES_MATCHED_EVENT, matchRoommates, maintenanceScheduledEvent, recordMaintenanceScheduled, recordRoommatesMatched, roommatesMatchedEvent, scheduleMaintenance } from './index.js'

const log = () => { const events = []; return { events, audit: { append: ({ event }) => events.push(event) } } }
const prefs = [
  { studentId: 'S2', sleep: 'early', cleanliness: 4, guests: 'rarely', smokes: false },
  { studentId: 'S1', sleep: 'early', cleanliness: 4, guests: 'rarely', smokes: false },
]

test('an accepted roommate pair is an event with both students and the score, and no habit', () => {
  const [pair] = matchRoommates(prefs).pairs
  const { events, audit } = log()
  const event = recordRoommatesMatched(audit, { ...pair, by: 'housing-coordinator', at: '2026-11-06T10:00:00Z' })
  assert.deepEqual(validateEvent(event), [])
  assert.equal(event.type, ROOMMATES_MATCHED_EVENT)
  assert.deepEqual(event.entityRefs, [{ type: 'student', id: 'S1' }, { type: 'student', id: 'S2' }])
  assert.deepEqual(event.payload, { score: pair.score })
  assert.doesNotMatch(JSON.stringify(event), /sleep|cleanliness|smokes|early/)
  assert.equal(roommatesMatchedEvent({ a: 'S2', b: 'S1', score: pair.score, by: 'x', at: '2026-11-06T10:00:00Z' }).id, event.id, 'the order of the pair does not change the id')
  assert.equal(events.length, 1)
})

test('a roommate event needs two different students, who accepted it, and an audit log', () => {
  assert.throws(() => roommatesMatchedEvent({ a: 'S1', b: 'S1', by: 'x', at: '2026-11-06T10:00:00Z' }), TypeError)
  assert.throws(() => roommatesMatchedEvent({ a: 'S1', b: 'S2', at: '2026-11-06T10:00:00Z' }), TypeError)
  assert.throws(() => recordRoommatesMatched(null, { a: 'S1', b: 'S2', by: 'x', at: '2026-11-06T10:00:00Z' }), TypeError)
})

test('a scheduled repair is an event with the request, the crew and the day', () => {
  const crews = [{ id: 'C1', name: 'Plumbing A', trade: 'plumbing', dailyCapacity: 2 }]
  const result = scheduleMaintenance({ id: 'M1', studentId: 'S1', trade: 'plumbing', status: 'approved', history: [] }, { crewId: 'C1', day: '2026-11-10', at: '2026-11-06T10:00:00Z', by: 'staff-1' }, crews)
  assert.equal(result.ok, true)
  const { events, audit } = log()
  const event = recordMaintenanceScheduled(audit, result.request, { by: 'staff-1', at: '2026-11-06T10:00:00Z' })
  assert.deepEqual(validateEvent(event), [])
  assert.equal(event.type, MAINTENANCE_SCHEDULED_EVENT)
  assert.deepEqual(event.entityRefs, [{ type: 'maintenance_request', id: 'M1' }, { type: 'student', id: 'S1' }])
  assert.deepEqual(event.payload, { crewId: 'C1', day: '2026-11-10' })
  assert.equal(maintenanceScheduledEvent(result.request, { by: 'staff-1', at: '2026-11-06T10:00:00Z' }).id, event.id)
  assert.equal(events.length, 1)
  assert.throws(() => maintenanceScheduledEvent({ id: 'M1', status: 'approved' }, { by: 'x', at: '2026-11-06T10:00:00Z' }), TypeError)
})
