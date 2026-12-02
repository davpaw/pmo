import test from 'node:test'
import assert from 'node:assert/strict'
import { PITT_OAKLAND } from '@highered/map-views'
import { LOCATION_CONSENT, createCampusMapService, createSimulatedCampusMapSource, parseNear } from './campus-map.js'
import { createHarness } from './test-harness.js'

const BASE = '/v1/platform/campus-maps'
const CATHEDRAL = '40.4443,-79.9532'
const get = (h, who, path, query) => h.call(who, 'GET', `${BASE}${path}`, { query })
const audited = (h, type) => h.api.audit.query({ type })

test('a signed-in caller lists campuses; each says it is simulated and names unverified integrations', async () => {
  const h = createHarness()
  const done = await get(h, 'student-1', '')
  assert.equal(done.status, 200)
  assert.deepEqual(done.body.campuses.map((c) => c.id), ['pitt-oakland'])
  assert.equal(done.body.campuses[0].simulated, true)
  assert.match(done.body.campuses[0].notice, /Simulated/)
  assert.ok(done.body.integrations.every((i) => i.verified === false))
  assert.equal((await get(h, null, '')).status, 401)
})

test('the campus lists only the layers the role may see, and counts the rest', async () => {
  const h = createHarness()
  const student = await get(h, 'student-1', '/pitt-oakland')
  assert.equal(student.status, 200)
  assert.ok(!student.body.layers.some((l) => l.id === 'facilities'))
  assert.equal(student.body.withheldLayers, 1)
  const safety = await get(h, 'safety-1', '/pitt-oakland')
  assert.ok(safety.body.layers.some((l) => l.id === 'facilities'))
  assert.equal((await get(h, 'student-1', '/nowhere')).status, 404)
})

test('a layer returns only features the role may see; a restricted layer answers like an unknown one; reads are audited', async () => {
  const h = createHarness()
  const rooms = await get(h, 'student-1', '/pitt-oakland/layers/rooms')
  assert.equal(rooms.status, 200)
  assert.equal(rooms.body.type, 'FeatureCollection')
  assert.equal(rooms.body.simulated, true)
  assert.ok(!rooms.body.features.some((f) => f.properties.use === 'laboratory'))
  assert.equal(rooms.body.withheldFeatures, 3)

  const hidden = await get(h, 'student-1', '/pitt-oakland/layers/facilities')
  const unknown = await get(h, 'student-1', '/pitt-oakland/layers/helipads')
  assert.equal(hidden.status, 404)
  assert.deepEqual(hidden.body.error.code, unknown.body.error.code)

  const [read] = audited(h, 'platform.campus_map_read')
  assert.deepEqual(read.event.payload, { campus: 'pitt-oakland', layer: 'rooms', featureCount: rooms.body.features.length, withheldFeatures: 3, near: false })
  assert.equal(audited(h, 'platform.campus_map_refused').length, 2)

  const facilities = await get(h, 'safety-1', '/pitt-oakland/layers/facilities')
  assert.equal(facilities.status, 200)
  assert.equal(facilities.body.features.length, 3)
})

test('searching near a point needs location consent; the audit never holds the coordinates', async () => {
  const h = createHarness()
  const refused = await get(h, 'student-1', '/pitt-oakland/layers/transit-stops', { near: CATHEDRAL, radius: '250' })
  assert.equal(refused.status, 403)
  assert.equal(refused.body.error.code, 'CONSENT_REQUIRED')
  assert.deepEqual(refused.body.error.details, { consentScope: LOCATION_CONSENT })
  assert.equal((await h.call('student-1', 'PUT', '/v1/platform/consent', { body: { scopes: [LOCATION_CONSENT] } })).status, 200)

  const done = await get(h, 'student-1', '/pitt-oakland/layers/transit-stops', { near: CATHEDRAL, radius: '250' })
  assert.equal(done.status, 200)
  assert.ok(done.body.features.length >= 1)
  assert.ok(done.body.features.every((f) => f.properties.distanceMeters <= 250))
  assert.deepEqual(done.body.near, { radius: 250 })

  const log = JSON.stringify([...audited(h, 'platform.campus_map_read'), ...audited(h, 'platform.campus_map_refused')])
  assert.doesNotMatch(log, /40\.4443|79\.9532/)
  assert.equal(audited(h, 'platform.campus_map_refused')[0].event.payload.reason, 'consent_required')
})

test('bad search parameters are refused before consent is consulted', async () => {
  const h = createHarness()
  assert.equal((await get(h, 'student-1', '/pitt-oakland/layers/rooms', { near: 'cathedral' })).body.error.code, 'NEAR_INVALID')
  assert.equal((await get(h, 'student-1', '/pitt-oakland/layers/rooms', { near: CATHEDRAL, radius: '5000' })).body.error.code, 'RADIUS_INVALID')
  assert.deepEqual(parseNear({}), null)
  assert.deepEqual(parseNear({ near: '40.4443, -79.9532' }), { point: [-79.9532, 40.4443], radius: 300 })
  assert.equal(parseNear({ near: '91,0' }).problem, 'NEAR_INVALID')
})

test('an invalid campus stops the source from being built, and another source can replace the simulated one', async () => {
  const broken = structuredClone(PITT_OAKLAND)
  broken.layers[0].features[0].properties.name = ''
  assert.throws(() => createSimulatedCampusMapSource({ campuses: [broken] }), /pitt-oakland is invalid/)

  const verified = { ...structuredClone(PITT_OAKLAND), id: 'test-campus', simulated: false, notice: undefined }
  const service = createCampusMapService({ source: { kind: 'test', list: async () => [verified], get: async (id) => (id === 'test-campus' ? verified : null) } })
  const h = createHarness({ apiOptions: { campusMaps: service } })
  const listed = await get(h, 'student-1', '')
  assert.deepEqual(listed.body.campuses.map((c) => [c.id, c.simulated, c.notice]), [['test-campus', false, null]])
})
