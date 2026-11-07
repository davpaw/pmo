import test from 'node:test'
import assert from 'node:assert/strict'
import { createEvent } from '../../../src/contracts/event.js'
import { ACTORS, createHarness } from './test-harness.js'
import { SUBJECT_REF_TYPES, createEventReadAccess, subjectsOf } from './event-read-access.js'

const actorOf = (id) => ACTORS.find((actor) => actor.id === id)

const OPEN = { type: 'enrollment.confirmed', entityRefs: [{ type: 'student', id: 'student-1' }], payload: { term: 'F26' } }
const OTHER = { type: 'enrollment.confirmed', entityRefs: [{ type: 'student', id: 'student-2' }], payload: { term: 'F26' } }
const HEALTH = { type: 'student_health.visit_logged', entityRefs: [{ type: 'person', id: 'student-1' }], payload: { workspaceId: 'student-health' } }
const RECORDS = { type: 'records.transcript_sent', entityRefs: [{ type: 'person', id: 'student-1' }], payload: { workspaceId: 'records' } }
const NOBODY = { type: 'term.opened', entityRefs: [{ type: 'term', id: 'F26' }], payload: { term: 'F26' } }
const BOTH = { type: 'enrollment.swapped', entityRefs: [{ type: 'student', id: 'student-1' }, { type: 'student', id: 'student-2' }], payload: { term: 'F26' } }

const world = async (assignments) => {
  const h = createHarness(assignments ? { assignments } : {})
  // These tests are about who reads what once an event is placed; declaration is off so events can be written without one.
  assert.equal((await h.call('admin-1', 'PUT', '/v1/platform/workspaces/declaration', { body: { required: false } })).status, 200)
  const ids = {}
  for (const [name, body] of Object.entries({ OPEN, OTHER, HEALTH, RECORDS, NOBODY, BOTH })) {
    const posted = await h.call('service-1', 'POST', '/v1/platform/events', { body })
    assert.equal(posted.status, 201, name)
    ids[name] = posted.body.id
  }
  const seen = (actorId, filter = {}) => {
    const found = h.api.eventStore.all({ actor: actorOf(actorId), ...filter }).map((event) => event.id)
    return Object.keys(ids).filter((name) => found.includes(ids[name])).sort()
  }
  return { h, ids, seen }
}

const ALL_BUT = (...names) => ['BOTH', 'HEALTH', 'NOBODY', 'OPEN', 'OTHER', 'RECORDS'].filter((name) => !names.includes(name))

test('subjects of an event are the students and people it references, once each', () => {
  assert.deepEqual(SUBJECT_REF_TYPES, ['student', 'person'])
  assert.deepEqual(subjectsOf(BOTH), { subjects: ['student-1', 'student-2'], unresolved: false })
  assert.deepEqual(subjectsOf({ entityRefs: [{ type: 'student', id: 'a' }, { type: 'person', id: 'a' }, { type: 'term', id: 'F26' }] }), { subjects: ['a'], unresolved: false })
  assert.deepEqual(subjectsOf(NOBODY), { subjects: [], unresolved: false })
  assert.deepEqual(subjectsOf({}), { subjects: [], unresolved: false })
})

test('subjects are also read from the payload and from a proposal\'s subject', () => {
  const payload = { entityRefs: [], payload: { studentId: 'a', personIds: ['b', 'c'] } }
  assert.deepEqual(subjectsOf(payload).subjects, ['a', 'b', 'c'])
  const viaProposal = { entityRefs: [{ type: 'proposal', id: 'p-1' }] }
  assert.deepEqual(subjectsOf(viaProposal, { subjectOfProposal: () => 's-9' }), { subjects: ['s-9'], unresolved: false })
  // a proposal whose subject is not known, a reference that cannot be read: not guessed at
  assert.equal(subjectsOf(viaProposal).unresolved, true)
  assert.equal(subjectsOf({ entityRefs: [{ type: 'student', id: '' }] }).unresolved, true)
  assert.equal(subjectsOf({ entityRefs: [{ type: 'person' }] }).unresolved, true)
  assert.equal(subjectsOf({ payload: { studentIds: 'a' } }).unresolved, true)
  assert.equal(subjectsOf({ payload: { studentId: { id: 'a' } } }).unresolved, true)
  // a proposal alongside a named person is about that person
  assert.equal(subjectsOf({ entityRefs: [{ type: 'proposal', id: 'gone' }, { type: 'person', id: 'a' }] }).unresolved, false)
})

test('a student reads events about themselves and about no one, never another student\'s', async () => {
  const { seen } = await world()
  assert.deepEqual(seen('student-1'), ['HEALTH', 'NOBODY', 'OPEN', 'RECORDS'])
  assert.deepEqual(seen('student-2'), ['NOBODY', 'OTHER'])
})

test('with no actor, or an actor that holds no role, only events about no one are returned', async () => {
  const { h, ids, seen } = await world()
  assert.deepEqual(h.api.eventStore.all().map((event) => event.id), [ids.NOBODY])
  assert.deepEqual(h.api.eventStore.all({ actor: {} }).map((event) => event.id), [ids.NOBODY])
  assert.equal(h.api.eventStore.count(), 1)
  assert.deepEqual(seen('service-1'), ['NOBODY'])
  assert.deepEqual(seen('proxy-1'), ['NOBODY'])
  assert.deepEqual(seen('recruiter-1'), ['NOBODY'])
})

test('office roles read events about students in their own work, and not those in a protected workspace they lack', async () => {
  const { seen } = await world()
  // outside protected workspaces every office role reads the student body
  for (const id of ['registrar-1', 'admin-1', 'aid-1', 'accounts-1', 'id-office-1', 'housing-1', 'dining-1', 'parking-1', 'reader-1', 'director-1']) {
    const protectedNames = id === 'registrar-1' ? ['HEALTH'] : ['HEALTH', 'RECORDS']
    assert.deepEqual(seen(id), ALL_BUT(...protectedNames), id)
  }
})

test('the health workspace is read by health staff only, and only for students assigned to them', async () => {
  const { seen } = await world()
  assert.deepEqual(seen('health-1'), ['BOTH', 'HEALTH', 'NOBODY', 'OPEN', 'OTHER'])
  for (const id of ['admin-1', 'auditor-1', 'registrar-1', 'advisor-1', 'coach-1', 'aid-1']) assert.equal(seen(id).includes('HEALTH'), false, id)
  const bare = await world([])
  assert.deepEqual(bare.seen('health-1'), ['NOBODY'])
})

test('the records workspace is read by the registrar and assigned advisors, not by an administrator or auditor', async () => {
  const { seen } = await world()
  assert.equal(seen('registrar-1').includes('RECORDS'), true)
  assert.equal(seen('advisor-1').includes('RECORDS'), true)
  for (const id of ['admin-1', 'auditor-1', 'health-1', 'coach-1', 'aid-1']) assert.equal(seen(id).includes('RECORDS'), false, id)
})

test('caseload roles read only students assigned to them', async () => {
  const { seen } = await world([{ staffId: 'advisor-1', studentIds: ['student-1'] }, { staffId: 'coach-1', studentIds: ['student-2'] }])
  // an event about two students needs both
  assert.deepEqual(seen('advisor-1'), ['NOBODY', 'OPEN', 'RECORDS'])
  assert.deepEqual(seen('coach-1'), ['NOBODY', 'OTHER'])
  assert.deepEqual((await world([])).seen('advisor-1'), ['NOBODY'])
})

test('an assignment that ends takes effect on the next read', async () => {
  const { h, seen } = await world([{ staffId: 'advisor-1', studentIds: ['student-1'] }])
  assert.equal(seen('advisor-1').includes('OPEN'), true)
  const [assignment] = h.api.assignments.list({ staffId: 'advisor-1' })
  h.api.assignments.end(assignment.id, actorOf('registrar-1'))
  assert.equal(seen('advisor-1').includes('OPEN'), false)
})

test('an auditor reads events about students outside protected workspaces, and none inside them', async () => {
  const { seen } = await world()
  assert.deepEqual(seen('auditor-1'), ['BOTH', 'NOBODY', 'OPEN', 'OTHER'])
})

test('an entity filter does not return what the reader may not see', async () => {
  const { seen } = await world([{ staffId: 'advisor-1', studentIds: ['student-1'] }])
  assert.deepEqual(seen('advisor-1', { entity: { type: 'student', id: 'student-2' } }), [])
  assert.deepEqual(seen('advisor-1', { entity: { type: 'student', id: 'student-1' } }), ['OPEN'])
  assert.deepEqual(seen('advisor-1', { type: 'term.opened' }), ['NOBODY'])
})

test('the feed route returns what the store allows, counts what it withheld, and does not leak by entity', async () => {
  const { h } = await world()
  const feed = await h.call('admin-1', 'GET', '/v1/platform/events')
  assert.equal(feed.body.total, 4)
  assert.equal(feed.body.withheld, 2)
  assert.equal(JSON.stringify(feed.body).includes('student_health'), false)
  const byEntity = await h.call('auditor-1', 'GET', '/v1/platform/events', { query: { entityType: 'person', entityId: 'student-1' } })
  assert.deepEqual(byEntity.body.events, [])
  assert.equal(byEntity.body.withheld, undefined)
  assert.equal((await h.call('student-1', 'GET', '/v1/platform/events')).status, 403)
})

test('a subscriber is handed only the events its actor may read', async () => {
  const { h } = await world([{ staffId: 'advisor-1', studentIds: ['student-1'] }])
  const heard = { advisor: [], student2: [], anonymous: [] }
  const stops = [
    h.api.eventStore.subscribe('*', (event) => heard.advisor.push(event.type), { headers: { authorization: `Bearer ${h.tokens['advisor-1']}` } }),
    h.api.eventStore.subscribe('enrollment.*', (event) => heard.student2.push(event.entityRefs[0].id), { headers: { authorization: `Bearer ${h.tokens['student-2']}` } }),
    h.api.eventStore.subscribe('*', (event) => heard.anonymous.push(event.type)),
  ]
  for (const body of [OPEN, OTHER, HEALTH, NOBODY]) await h.call('service-1', 'POST', '/v1/platform/events', { body })
  assert.deepEqual(heard.advisor, ['enrollment.confirmed', 'term.opened'])
  assert.deepEqual(heard.student2, ['student-2'])
  assert.deepEqual(heard.anonymous, ['term.opened'])
  for (const stop of stops) stop()
  await h.call('service-1', 'POST', '/v1/platform/events', { body: NOBODY })
  assert.equal(heard.advisor.length, 2)
})

const lookupsFor = (extra = {}) => () => ({ scopeOf: () => [], unitKnown: (id) => id === 'unit-known', subjectOfProposal: () => null, ...extra })
const fakeStore = (events, extra = {}, assigned = () => ({ ok: false })) => {
  const log = { append: (event) => { events.push(event); return { seq: events.length, event } }, all: ({ type } = {}) => events.filter((event) => !type || event.type === type) }
  return createEventReadAccess({ log, assignments: { covers: assigned }, lookups: lookupsFor(extra) })
}
const evt = (type, entityRefs, payload = {}) => createEvent({ type, entityRefs, payload, actor: { kind: 'system', id: 'svc' } })
const person = (id, ...roles) => ({ id, roles })

test('the reader needs a log, assignments and lookups', () => {
  assert.throws(() => createEventReadAccess({ assignments: {}, lookups: lookupsFor() }), TypeError)
  assert.throws(() => createEventReadAccess({ log: {}, lookups: lookupsFor() }), TypeError)
  assert.throws(() => createEventReadAccess({ log: {}, assignments: {} }), /lookups/)
})

test('an event that names nobody but belongs to a protected workspace is read only by that workspace\'s roles', () => {
  const events = [
    evt('proposal.review_requested', [{ type: 'proposal', id: 'p-gone' }]),
    evt('student_health.rollup_run', [{ type: 'term', id: 'F26' }]),
    evt('term.opened', [{ type: 'term', id: 'F26' }], { workspaceId: 'student-health' }),
    evt('term.opened', [{ type: 'term', id: 'F26' }]),
  ]
  const store = fakeStore(events, { scopeOf: (event) => (event.type === 'proposal.review_requested' ? ['student-health'] : []) })
  const types = (actor) => store.all({ actor }).length
  assert.equal(types(person('h', 'health-staff')), 3)
  assert.equal(types(person('a', 'institution-admin')), 1)
  assert.equal(types(person('x', 'auditor')), 1)
  assert.equal(types(undefined), 1)
  // the proposal-only event is not readable by anyone: its subject cannot be found
  assert.equal(store.mayRead(person('h', 'health-staff'), events[0]), false)
})

test('an event that names a workspace or work unit nobody knows is treated as belonging to every protected workspace', () => {
  const store = fakeStore([])
  const subject = [{ type: 'student', id: 's-1' }]
  for (const payload of [{ workspaceId: 'Student-Health' }, { workspaceId: 'made-up' }, { workspaceIds: ['records', 'made-up'] }, { workUnitId: 'unit-unknown' }, { workUnitIds: ['unit-known', 'unit-unknown'] }, { workspaceId: 7 }]) {
    const event = evt('enrollment.confirmed', subject, payload)
    assert.equal(store.mayRead(person('a', 'institution-admin'), event), false, JSON.stringify(payload))
    assert.equal(store.mayRead(person('x', 'auditor'), event), false, JSON.stringify(payload))
    assert.equal(store.mayRead(person('s-1', 'student'), event), true, JSON.stringify(payload))
  }
  assert.equal(store.mayRead(person('a', 'institution-admin'), evt('enrollment.confirmed', subject, { workUnitId: 'unit-known' })), true)
})

test('an event type named for a protected workspace belongs to it even without a marker', () => {
  const store = fakeStore([])
  const event = evt('student_health.visit_logged', [{ type: 'person', id: 's-1' }])
  assert.equal(store.mayRead(person('a', 'institution-admin'), event), false)
  assert.equal(store.mayRead(person('x', 'auditor'), event), false)
  assert.equal(store.mayRead(person('h', 'health-staff'), event), false, 'not assigned')
})

test('a subject named only in the payload is protected the same way', () => {
  const store = fakeStore([], {}, (staffId, studentId) => ({ ok: staffId === 'adv' && studentId === 's-1' }))
  const event = evt('records.note_filed', [{ type: 'course', id: 'MATH-101' }], { studentId: 's-1', workspaceId: 'records' })
  assert.equal(store.mayRead(person('adv', 'advisor'), event), true)
  assert.equal(store.mayRead(person('other', 'advisor'), event), false)
  assert.equal(store.mayRead(person('s-2', 'student'), event), false)
  assert.equal(store.mayRead(person('s-1', 'student'), event), true)
  assert.equal(store.mayRead(undefined, event), false)
})

test('a malformed subject reference is refused to everyone, not skipped', () => {
  const store = fakeStore([])
  for (const refs of [[{ type: 'student', id: '' }], [{ type: 'person' }], [{ type: 'student', id: 'a b' }]]) {
    const event = evt('enrollment.confirmed', refs)
    for (const actor of [person('a', 'institution-admin'), person('x', 'auditor'), person('', 'student'), undefined]) assert.equal(store.mayRead(actor, event), false)
  }
})

test('a proposal\'s subject decides who reads an event that names only the proposal', () => {
  const events = [evt('proposal.approved', [{ type: 'proposal', id: 'p-1' }])]
  const store = fakeStore(events, { subjectOfProposal: (id) => (id === 'p-1' ? 's-1' : null) })
  assert.equal(store.all({ actor: person('s-1', 'student') }).length, 1)
  assert.equal(store.all({ actor: person('s-2', 'student') }).length, 0)
  assert.equal(store.all({ actor: person('a', 'institution-admin') }).length, 1)
})

test('appending never throws once the event is written, and a failure to decide is a refusal for that listener', () => {
  const events = []
  let failing = false
  const store = fakeStore(events, {})
  const heard = []
  store.subscribe('*', () => { throw new Error('boom') })
  store.subscribe('*', (event) => heard.push(event.type))
  assert.doesNotThrow(() => store.append(evt('term.opened', [])))
  assert.deepEqual(heard, ['term.opened'])
  const broken = createEventReadAccess({
    log: { append: (event) => { events.push(event); return { seq: 9 } }, all: () => events },
    assignments: { covers: () => ({ ok: false }) },
    lookups: () => { if (failing) throw new Error('lookup failed'); return lookupsFor()() },
  })
  const seen = []
  broken.subscribe('*', (event) => seen.push(event.type))
  failing = true
  assert.equal(broken.append(evt('term.opened', [])).seq, 9)
  assert.deepEqual(seen, [])
  const throwing = createEventReadAccess({
    log: { append: () => ({ seq: 1 }), all: () => [] },
    assignments: { covers: () => { throw new Error('assignments down') } },
    lookups: lookupsFor(),
  })
  throwing.subscribe('*', () => seen.push('x'), { getActor: () => person('adv', 'advisor') })
  assert.doesNotThrow(() => throwing.append(evt('enrollment.confirmed', [{ type: 'student', id: 's-1' }])))
  assert.deepEqual(seen, [])
})

test('the withheld count is over the whole log, so a filter cannot be used to count one kind of event', () => {
  const events = [
    evt('enrollment.confirmed', [{ type: 'student', id: 's-1' }]),
    evt('student_health.visit_logged', [{ type: 'person', id: 's-1' }], { workspaceId: 'student-health' }),
    evt('student_health.visit_logged', [{ type: 'person', id: 's-2' }], { workspaceId: 'student-health' }),
    evt('term.opened', []),
  ]
  const store = fakeStore(events)
  const reader = person('a', 'institution-admin')
  const whole = store.read({ actor: reader })
  assert.equal(whole.events.length, 2)
  assert.equal(whole.withheld, 2)
  assert.deepEqual(store.read({ actor: reader, type: 'student_health.visit_logged' }), { events: [], withheld: 2 })
  assert.deepEqual(store.read({ actor: reader, type: 'term.opened' }).withheld, 2)
  assert.equal(store.count({ actor: reader }), 2)
})

test('the twin backbone filters by actor and says so', () => {
  const events = [evt('enrollment.confirmed', [{ type: 'student', id: 's-1' }]), evt('term.opened', [])]
  const store = fakeStore(events)
  const backbone = store.backbone()
  assert.equal(backbone.filtersByActor, true)
  assert.equal(backbone.events({ actor: person('s-1', 'student') }).length, 2)
  assert.equal(backbone.events({ actor: person('s-2', 'student') }).length, 1)
  assert.equal(backbone.events().length, 1)
  const heard = []
  const stop = backbone.subscribe('*', (event) => heard.push(event.type), { getActor: () => person('s-2', 'student') })
  store.append(evt('enrollment.confirmed', [{ type: 'student', id: 's-1' }]))
  store.append(evt('term.opened', []))
  stop()
  assert.deepEqual(heard, ['term.opened'])
})

test('the platform API does not expose the raw event log', async () => {
  const h = createHarness()
  assert.equal('events' in h.api, false)
})

test('reading the feed is recorded as counts only, against the reader', async () => {
  const { h } = await world()
  const before = h.api.audit.entries().length
  await h.call('admin-1', 'GET', '/v1/platform/events', { query: { type: 'enrollment.confirmed' } })
  const entry = h.api.audit.entries().at(-1)
  assert.equal(h.api.audit.entries().length, before + 1)
  assert.equal(entry.event.type, 'access.event_feed_read')
  assert.deepEqual(entry.event.entityRefs, [{ type: 'person', id: 'admin-1' }])
  assert.deepEqual(entry.event.payload, { returnedCount: 2, withheldCount: 2, filtered: true })
})
