import test from 'node:test'
import assert from 'node:assert/strict'
import {
  MAP_INTEGRATIONS, PITT_OAKLAND, SIGNED_IN, distanceMeters, featuresNear, layerForRoles, layersForRoles, projectToView,
  toCampusMapView, validateBusMapRecord, validateCampusMap,
} from './index.js'

const copy = () => structuredClone(PITT_OAKLAND)
const layer = (campus, id) => campus.layers.find((l) => l.id === id)

test('the simulated Pitt Oakland campus is valid, says it is simulated, and covers every layer kind', () => {
  assert.deepEqual(validateCampusMap(PITT_OAKLAND), [])
  assert.equal(PITT_OAKLAND.simulated, true)
  assert.match(PITT_OAKLAND.notice, /Simulated/)
  assert.deepEqual(PITT_OAKLAND.layers.map((l) => l.kind).sort(), ['accessible-entrances', 'buildings', 'facilities', 'parking', 'rooms', 'transit-routes', 'transit-stops'])
  assert.ok(PITT_OAKLAND.layers.every((l) => l.source.kind === 'simulated' && l.source.verified === false))
  assert.ok(layer(PITT_OAKLAND, 'buildings').features.some((f) => f.properties.name === 'Cathedral of Learning'))
})

test('invalid campus data is rejected with named problems', () => {
  const broken = copy()
  layer(broken, 'buildings').features[0].geometry.coordinates[0].pop()
  layer(broken, 'rooms').features[0].properties.buildingId = 'nowhere'
  layer(broken, 'parking').features[0].geometry = { type: 'Polygon', coordinates: [[[-80.5, 40], [-80.4, 40], [-80.4, 40.1], [-80.5, 40]]] }
  layer(broken, 'transit-stops').source = { kind: 'simulated', verified: true }
  layer(broken, 'transit-routes').audience = []
  broken.layers.push({ ...layer(broken, 'facilities'), kind: 'helipads' })
  broken.notice = ''
  const problems = validateCampusMap(broken)
  for (const needle of ['polygon ring must close', 'buildingId must name a building', 'outside the campus bounds', 'simulated data cannot be verified', 'audience must list', 'unknown kind "helipads"', 'duplicate layer id', 'needs a notice']) {
    assert.ok(problems.some((p) => p.includes(needle)), needle)
  }
})

test('roles decide which layers and rooms are shown; the rest are withheld and counted', () => {
  const student = layersForRoles(PITT_OAKLAND, ['student'])
  assert.ok(!student.layers.some((l) => l.id === 'facilities'))
  assert.equal(student.withheldLayers, 1)
  assert.ok(student.layers.every((l) => !('features' in l)))
  const rooms = layerForRoles(PITT_OAKLAND, 'rooms', ['student'])
  assert.ok(rooms.features.every((f) => !['laboratory', 'server-room'].includes(f.properties.use)))
  assert.equal(rooms.withheldFeatures, 3)
  assert.ok(rooms.features.every((f) => !('audience' in f.properties)), 'audience rules are not sent to the browser')
  assert.equal(layerForRoles(PITT_OAKLAND, 'facilities', ['student']), null)

  const safety = layerForRoles(PITT_OAKLAND, 'rooms', ['safety-responder'])
  assert.equal(safety.withheldFeatures, 0)
  assert.equal(layerForRoles(PITT_OAKLAND, 'facilities', ['safety-responder']).features.length, 3)
  assert.equal(layersForRoles(PITT_OAKLAND, ['safety-responder']).withheldLayers, 0)
})

test('distance search returns the nearest features first, within the radius', () => {
  const cathedral = [-79.9532, 40.4443]
  assert.ok(Math.abs(distanceMeters(cathedral, [-79.9532, 40.4453]) - 111) < 2)
  const stops = layerForRoles(PITT_OAKLAND, 'transit-stops', ['student'])
  const near = featuresNear(stops, cathedral, 250)
  assert.ok(near.length >= 1)
  assert.ok(near.every((f, i) => f.properties.distanceMeters <= 250 && (i === 0 || near[i - 1].properties.distanceMeters <= f.properties.distanceMeters)))
  assert.equal(featuresNear(stops, cathedral, 1).length, 0)
})

test('a campus projects into the provider-neutral map view for the caller', () => {
  const corner = projectToView([PITT_OAKLAND.bounds.west, PITT_OAKLAND.bounds.north], PITT_OAKLAND.bounds)
  assert.deepEqual(corner, { x: 0, y: 0 })
  const { mapView, errors } = toCampusMapView(PITT_OAKLAND, ['student'])
  assert.deepEqual(errors, [])
  assert.ok(!mapView.layers.some((l) => l.id === 'facilities'))
  assert.ok(mapView.features.every((f) => f.bounds.minX >= 0 && f.bounds.maxX <= 100 && f.bounds.minY >= 0 && f.bounds.maxY <= 100))
  assert.ok(!mapView.features.some((f) => f.id === 'beh-1201'))
})

test('BusMap and spatial map are described and stated as not verified', () => {
  assert.deepEqual(Object.keys(MAP_INTEGRATIONS).sort(), ['busmap', 'spatial-map'])
  for (const spec of Object.values(MAP_INTEGRATIONS)) {
    assert.equal(spec.verified, false)
    assert.match(spec.status, /^Not verified/)
  }
  assert.equal(validateBusMapRecord({ id: 'fifth-bigelow', name: 'Fifth at Bigelow', lon: -79.95, lat: 40.44, routes: [] }), true)
  assert.equal(validateBusMapRecord({ id: 'x', name: 'X', operator: 'PRT', path: [[-79.95, 40.44]] }, 'route'), false)
  assert.equal(validateBusMapRecord({ id: 'Bad Id', name: 'x', lon: 0, lat: 0, routes: [] }), false)
  assert.equal(SIGNED_IN, 'signed-in')
})

// Step 8.27.55: finding the building a link or a room name points at.
import { findBuilding } from './campus-map.js'
import { PITT_OAKLAND as CAMPUS } from './pitt-oakland.js'
test('findBuilding matches a building by name, short name, code or a room name that starts with them, and never guesses', () => {
  for (const query of ['Posvar Hall', 'posvar hall', 'Wesley W. Posvar Hall', 'WWPH', 'Posvar Hall 1500', 'WWPH 1500']) assert.equal(findBuilding(CAMPUS, query, ['student'])?.id, 'posvar-hall', query)
  assert.equal(findBuilding(CAMPUS, 'Hillman', ['student'])?.id, 'hillman-library')
  assert.deepEqual(findBuilding(CAMPUS, 'Hillman Library', ['student']), { id: 'hillman-library', name: 'Hillman Library', code: 'HL' })
  for (const query of ['Frick Fine Arts', '', null, undefined, '   ', 'Hall', 'xyz']) assert.equal(findBuilding(CAMPUS, query, ['student']), null, String(query))
})
