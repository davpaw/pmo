import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DINING_IMPORT_CONTRACT_VERSION,
  DINING_LOCATION_IMPORT_SCHEMA,
  DINING_MENU_IMPORT_SCHEMA,
  validateDiningImportEnvelope,
} from './dining-imports.js'

const source = { provider: 'Campus Dining', source_record_id: 'feed-42', received_at: '2026-09-17T14:00:00Z' }

test('dining contracts require source lineage and freshness for location and menu imports', () => {
  assert.equal(DINING_LOCATION_IMPORT_SCHEMA.$id, 'highered.dining.location.v1')
  assert.equal(DINING_MENU_IMPORT_SCHEMA.$id, 'highered.dining.menu.v1')
  const result = validateDiningImportEnvelope({
    contract_version: DINING_IMPORT_CONTRACT_VERSION,
    import_type: 'dining_location',
    submitted_at: '2026-09-17T14:01:00Z',
    records: [{
      location_id: 'oak-hall', name: 'Oak Dining Hall', campus_id: 'north', service_type: 'dining_hall', timezone: 'America/New_York', status: 'open',
      hours: [{ day_of_week: 1, opens_at: '07:00', closes_at: '21:00' }], payment_types: ['meal_swipe', 'flex_dollars'], last_updated_at: '2026-09-17T14:00:00Z', source,
    }],
  })
  assert.equal(result.valid, true)
})

test('menu imports reject unknown fields and missing menu item state', () => {
  const result = validateDiningImportEnvelope({
    contract_version: DINING_IMPORT_CONTRACT_VERSION,
    import_type: 'dining_menu',
    submitted_at: '2026-09-17T14:01:00Z',
    records: [{ menu_id: 'menu-1', location_id: 'oak-hall', service_date: '2026-09-17', meal_period: 'lunch', service_start: '2026-09-17T11:00:00Z', service_end: '2026-09-17T14:00:00Z', items: [{ item_id: 'item-1', name: 'Soup' }], last_updated_at: '2026-09-17T14:00:00Z', source, student_id: 'not-allowed' }],
  })
  assert.equal(result.valid, false)
  assert.match(result.errors.join(' '), /unsupported fields/)
})
