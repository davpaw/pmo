import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'

import { createEvent } from '../../../src/contracts/event.js'
import {
  matchesEventType, createEventLog, createEventBus, createEventBackbone, getEventLog, subscribeToEvents,
} from './event-backbone.js'
import { createMemoryStorage } from './audit-log.js'
import {
  clearState, readState, update, confirmAid, placeAidHold, submitRegistration, loadScenario,
} from './index.js'

const makeStorage = () => {
  const map = new Map()
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
  }
}

beforeEach(() => {
  globalThis.localStorage = makeStorage()
})

test('patterns match an exact type, a prefix, or everything', () => {
  assert.equal(matchesEventType('aid.confirmed', 'aid.confirmed'), true)
  assert.equal(matchesEventType('aid.confirmed', 'aid.hold_placed'), false)
  assert.equal(matchesEventType('aid.*', 'aid.hold_placed'), true)
  assert.equal(matchesEventType('aid.*', 'aidx.thing'), false)
  assert.equal(matchesEventType('aid.*', 'registration.submitted'), false)
  assert.equal(matchesEventType('*', 'anything.at_all'), true)
})

test('the log rejects an invalid envelope and numbers what it keeps', () => {
  const log = createEventLog({ storage: createMemoryStorage() })
  assert.throws(() => log.append({ type: 'nope' }), /Event rejected/)
  const first = log.append(createEvent({ type: 'a.one' }))
  const second = log.append(createEvent({ type: 'a.two' }))
  assert.deepEqual([first.seq, second.seq], [1, 2])
  assert.equal(log.count(), 2)
})

test('the log is never capped, unlike the UI trace', () => {
  const log = createEventLog({ storage: createMemoryStorage() })
  for (let i = 0; i < 250; i += 1) log.append(createEvent({ type: 'bulk.entry' }))
  assert.equal(log.all().length, 250)
})

test('the log filters by type pattern, entity and time', () => {
  const log = createEventLog({ storage: createMemoryStorage() })
  log.append(createEvent({ type: 'aid.hold_placed', entityRefs: [{ type: 'student', id: 's1' }], at: '2026-01-01T00:00:00.000Z' }))
  log.append(createEvent({ type: 'registration.submitted', entityRefs: [{ type: 'student', id: 's2' }], at: '2026-02-01T00:00:00.000Z' }))
  assert.equal(log.all({ type: 'aid.*' }).length, 1)
  assert.equal(log.all({ entity: { type: 'student', id: 's2' } }).length, 1)
  assert.equal(log.all({ until: '2026-01-15T00:00:00.000Z' }).length, 1)
})

test('a typed subscription hears only what it asked for and can unsubscribe', () => {
  const bus = createEventBus()
  const heard = []
  const stop = bus.subscribe(['aid.*', 'term.started'], (event) => heard.push(event.type))
  bus.publish(createEvent({ type: 'aid.confirmed' }))
  bus.publish(createEvent({ type: 'registration.submitted' }))
  bus.publish(createEvent({ type: 'term.started' }))
  stop()
  bus.publish(createEvent({ type: 'aid.hold_placed' }))
  assert.deepEqual(heard, ['aid.confirmed', 'term.started'])
})

test('a listener that throws does not stop the others', () => {
  const bus = createEventBus()
  const heard = []
  bus.subscribe('*', () => { throw new Error('boom') })
  bus.subscribe('*', (event) => heard.push(event.type))
  assert.doesNotThrow(() => bus.publish(createEvent({ type: 'x.y' })))
  assert.deepEqual(heard, ['x.y'])
})

test('publish appends before it notifies, so a subscriber can read what it was told about', () => {
  const backbone = createEventBackbone({ log: createEventLog({ storage: createMemoryStorage() }) })
  let seenInLog = null
  backbone.subscribe('*', (event) => { seenInLog = backbone.events().some((entry) => entry.id === event.id) })
  backbone.publish(createEvent({ type: 'a.b' }))
  assert.equal(seenInLog, true)
})

test('update emits a full envelope as well as the UI trace entry', () => {
  const heard = []
  const stop = subscribeToEvents('aid.*', (event) => heard.push(event))
  confirmAid('enrollee', { name: 'Mateo' })
  stop()

  const [event] = getEventLog({ type: 'aid.confirmed' })
  assert.equal(event.type, 'aid.confirmed')
  assert.deepEqual(event.entityRefs, [{ type: 'student', id: 'enrollee' }])
  assert.equal(event.actor.kind, 'system')
  assert.equal(event.payload.statusPatch.activeHolds, 0)
  assert.match(event.payload.detail, /Mateo/)
  assert.equal(heard.length, 1)
  assert.equal(heard[0].id, event.id)
  // the capped trace the demo UI reads is unchanged
  assert.equal(readState().events.at(-1).type, 'aid.confirmed')
})

test('events carry the status flags they set, so state can be rebuilt by replay', () => {
  placeAidHold('enrollee', { name: 'Mateo', severity: 'high', reason: 'unpaid balance' })
  const [event] = getEventLog({ type: 'aid.hold_placed' })
  assert.deepEqual(event.payload.statusPatch, { activeHolds: 1, holdSeverity: 'high', holds: [] })
  assert.equal(readState().students.enrollee.status.activeHolds, 1)
})

test('a registration event names the student and each course', () => {
  submitRegistration('enrollee', { name: 'Mateo', planId: 'plan-b', courses: ['CHEM-201', 'MATH-140'] })
  const [event] = getEventLog({ type: 'registration.submitted' })
  assert.deepEqual(event.entityRefs, [
    { type: 'student', id: 'enrollee' },
    { type: 'course', id: 'CHEM-201' },
    { type: 'course', id: 'MATH-140' },
  ])
  assert.deepEqual(event.payload.courses, ['CHEM-201', 'MATH-140'])
  assert.equal(event.payload.planId, 'plan-b')
})

test('an invalid event leaves the store untouched', () => {
  assert.throws(() => update((state) => ({ ...state, scenario: 'changed' }), { type: 'Not Valid' }), /type must be dotted/)
  assert.equal(readState().scenario, null)
  assert.equal(getEventLog().length, 0)
})

test('an update with no event writes state and emits nothing', () => {
  update((state) => ({ ...state, scenario: 'quiet' }))
  assert.equal(readState().scenario, 'quiet')
  assert.equal(getEventLog().length, 0)
})

test('loading a scenario and resetting are recorded as events, not deletions', () => {
  confirmAid('enrollee')
  loadScenario('narrative-a')
  clearState()
  assert.deepEqual(getEventLog().map((event) => event.type), ['aid.confirmed', 'scenario.loaded', 'scenario.reset'])
  const loaded = getEventLog({ type: 'scenario.loaded' })[0]
  assert.equal(loaded.payload.scenario, 'narrative-a')
  assert.equal(loaded.payload.students.enrollee.status.activeHolds, 1)
})
