import test from 'node:test'
import assert from 'node:assert/strict'
import { beginMapAreaSelection, completeMapAreaSelection, createMapView, queryMapFeaturesInArea, updateMapAreaSelection } from './map-views.js'

const mapView = createMapView({
  id: 'campus', title: 'Campus', layers: [{ id: 'classes' }],
  features: [{ id: 'section-1', layerId: 'classes', bounds: { minX: 10, minY: 20, maxX: 25, maxY: 35 } }],
}).mapView

test('Map Views normalizes a rubber-band selection and returns only visible intersecting features', () => {
  const selection = updateMapAreaSelection({ selection: beginMapAreaSelection({ x: 30, y: 40 }), x: 8, y: 18 })
  const bounds = completeMapAreaSelection(selection)
  assert.deepEqual(bounds, { minX: 8, minY: 18, maxX: 30, maxY: 40 })
  assert.deepEqual(queryMapFeaturesInArea({ mapView, bounds }).features.map((item) => item.id), ['section-1'])
})
