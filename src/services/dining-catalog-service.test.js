import test from 'node:test'
import assert from 'node:assert/strict'
import { DINING_IMPORT_CONTRACT_VERSION } from '../contracts/dining-imports.js'
import { createDiningCatalogService, handleDiningCatalogRequest } from './dining-catalog-service.js'

const writer = { authenticated: true, subjectId: 'dining-operator-1', scopes: ['highered:workspace:food-plans:write'], stepUpVerified: true }
const reader = { authenticated: true, subjectId: 'student-1', scopes: ['highered:workspace:food-plans:read'] }
const envelope = {
  contract_version: DINING_IMPORT_CONTRACT_VERSION, import_type: 'dining_location', submitted_at: '2026-09-17T15:30:00Z',
  records: [{ location_id: 'river', name: 'Riverside Kitchen', campus_id: 'north', service_type: 'retail', timezone: 'America/New_York', status: 'open', hours: [{ day_of_week: 1, opens_at: '08:00', closes_at: '19:00' }], payment_types: ['campus_card'], last_updated_at: '2026-09-17T15:25:00Z', source: { provider: 'Dining Cloud', source_record_id: 'river-1', received_at: '2026-09-17T15:30:00Z' } }],
}

test('dining API stages a valid feed and publishes only with scoped step-up authorization', () => {
  const service = createDiningCatalogService({ clock: () => Date.parse('2026-09-17T16:00:00Z') })
  assert.equal(service.stageLocationImport(envelope, {}).status, 403)
  const staged = service.stageLocationImport(envelope, writer)
  assert.equal(staged.status, 201)
  const published = service.publish(staged.body.import_id, writer)
  assert.equal(published.status, 200)
  const locations = service.listLocations({ freshness: true }, reader)
  assert.ok(locations.body.locations.some((location) => location.location_id === 'river'))
  assert.equal('source' in locations.body.locations[0], false)
})

test('dining API exposes only the documented versioned routes', () => {
  const service = createDiningCatalogService({ clock: () => Date.parse('2026-09-17T16:00:00Z') })
  const response = handleDiningCatalogRequest({ service, method: 'GET', pathname: '/v1/dining/menus', query: { location_id: 'oak-hall' }, context: reader })
  assert.equal(response.status, 200)
  assert.equal(response.body.menus.length, 1)
  assert.equal(handleDiningCatalogRequest({ service, pathname: '/v1/dining/nope', context: reader }).status, 404)
})
