import test from 'node:test'
import assert from 'node:assert/strict'
import { createHarness } from './test-harness.js'
import { createRequestTypesStore } from './request-types-store.js'

// Step 8.10.20: the platform keeps the published request types and serves students only the active ones.
const PATH = '/v1/platform/request-types'
const words = (title, example) => ({ 'en-US': { title, ...(example ? { example } : {}) }, 'es-US': { title: `${title} (es)`, ...(example ? { example: `${example} (es)` } : {}) } })
const DINNER = { id: 'dinner', kind: 'ask', source: 'dining.menu', words: words("What's for dinner", 'What is for dinner?') }
const ROOM = { id: 'room-issue', kind: 'ticket', office: 'residence-life', words: words('Room issue') }
const HOUSING = { id: 'housing', kind: 'change', source: 'highered.housing.housing-preference', words: words('Housing') }
const RETIRED = { id: 'it-help', kind: 'ticket', office: 'it', status: 'retired', retiredAt: '2026-12-20', words: words('IT help desk') }
const publish = (h, types, who = 'admin-1') => h.call(who, 'PUT', PATH, { body: { types } })

test('before anything is published a student reads an empty list, and nothing is made up', async () => {
  const h = createHarness()
  const read = await h.call('student-1', 'GET', PATH)
  assert.equal(read.status, 200); assert.deepEqual(read.body, { types: [] })
})

test('only an institution administrator publishes; a student, a registrar and an unsigned caller cannot', async () => {
  const h = createHarness()
  assert.equal((await publish(h, [DINNER], 'student-1')).status, 403)
  assert.equal((await publish(h, [DINNER], 'registrar-1')).status, 403)
  assert.equal((await h.call(null, 'PUT', PATH, { body: { types: [DINNER] } })).status, 401)
  const done = await publish(h, [DINNER, ROOM, HOUSING, RETIRED])
  assert.equal(done.status, 200); assert.equal(done.body.version, 1); assert.equal(done.body.total, 4)
})

test('a student reads only the active, valid types in the college\'s order; the administrator reads the whole list', async () => {
  const h = createHarness()
  await publish(h, [DINNER, RETIRED, ROOM, HOUSING])
  assert.deepEqual((await h.call('student-1', 'GET', PATH)).body.types.map((type) => type.id), ['dinner', 'room-issue', 'housing'])
  const whole = await h.call('admin-1', 'GET', PATH)
  assert.deepEqual(whole.body.types.map((type) => type.id), ['dinner', 'it-help', 'room-issue', 'housing']); assert.equal(whole.body.version, 1)
  assert.equal((await h.call('advisor-1', 'GET', PATH)).status, 403, 'only a student or the administrator reads')
})

test('a list that fails the contract is refused with the reason and the one in force is kept', async () => {
  const h = createHarness()
  await publish(h, [DINNER])
  const bad = await publish(h, [{ ...ROOM, office: undefined }])
  assert.equal(bad.status, 400); assert.equal(bad.body.error.code, 'REQUEST_TYPES_INVALID'); assert.match(bad.body.error.message, /names the office/)
  assert.equal((await publish(h, [{ ...DINNER, token: 'x' }])).status, 400)
  assert.equal((await h.call('admin-1', 'PUT', PATH, { body: { types: [DINNER], extra: 1 } })).status, 400)
  assert.deepEqual((await h.call('student-1', 'GET', PATH)).body.types.map((type) => type.id), ['dinner'])
})

test('a type is never deleted, never changes kind, and a retired type stays as it was', async () => {
  const h = createHarness()
  await publish(h, [DINNER, RETIRED])
  assert.match((await publish(h, [DINNER])).body.error.message, /it-help: a type is retired, never deleted/)
  assert.match((await publish(h, [DINNER, { ...RETIRED, status: 'active', retiredAt: undefined }])).body.error.message, /stays as it was/)
  assert.match((await publish(h, [{ ...DINNER, kind: 'ticket', office: 'it', source: undefined }, RETIRED])).body.error.message, /keeps its kind/)
  assert.match((await publish(h, [DINNER, RETIRED, { ...ROOM, id: 'it-help' }])).body.error.message, /an id is used once/)
  assert.equal((await publish(h, [{ ...DINNER, status: 'retired', retiredAt: '2026-12-21' }, RETIRED, ROOM])).status, 200, 'retiring and adding are allowed')
  assert.deepEqual((await h.call('student-1', 'GET', PATH)).body.types.map((type) => type.id), ['room-issue'])
})

test('the audit records that a list was published and how many types, never their words', async () => {
  const h = createHarness()
  await publish(h, [DINNER, ROOM, RETIRED])
  const events = h.api.audit.query({ type: 'request_types.published' })
  assert.equal(events.length, 1)
  assert.deepEqual(events[0].payload ?? events[0].event?.payload, { version: 1, total: 3, active: 2 })
  assert.doesNotMatch(JSON.stringify(events), /Room issue|dinner/)
})

test('the list survives a restart and a corrupt store is refused rather than read as empty', () => {
  const data = new Map()
  const storage = { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) }
  createRequestTypesStore({ storage }).publish([DINNER], 'admin-1')
  assert.deepEqual(createRequestTypesStore({ storage }).active().map((type) => type.id), ['dinner'])
  data.set('request-types-v1', 'not json')
  assert.throws(() => createRequestTypesStore({ storage }), { code: 'REQUEST_TYPES_STORE_CORRUPT' })
})
