/**
 * Framework-neutral Dining Catalog API service used by the demo server and
 * MCP adapter. It holds only provider catalog data; student financial and
 * accommodation information belong to separate authorized services.
 */

import { validateDiningImportEnvelope } from '../contracts/dining-imports.js'

const allowed = (scopes = [], scope) => scopes.includes('highered:*') || scopes.includes(scope)
const hasScope = (context, operation) => context?.authenticated === true && Boolean(String(context.subjectId || '').trim()) && allowed(context?.scopes, `highered:workspace:food-plans:${operation}`)
const nowIso = (clock) => new Date(clock()).toISOString()
const clone = (value) => JSON.parse(JSON.stringify(value))
const importId = (sequence) => `dining-import-${String(sequence).padStart(4, '0')}`

const seededLocations = [
  {
    location_id: 'oak-hall', name: 'Oak Dining Hall', campus_id: 'north', service_type: 'dining_hall', timezone: 'America/New_York', status: 'open',
    hours: [{ day_of_week: 0, opens_at: '07:00', closes_at: '21:00' }, { day_of_week: 1, opens_at: '07:00', closes_at: '21:00' }],
    occupancy: { percent: 62, capacity: 420, captured_at: '2026-09-17T15:00:00Z' }, services: { dine_in: true, mobile_pickup: true, delivery: false },
    payment_types: ['meal_swipe', 'flex_dollars', 'campus_card'], last_updated_at: '2026-09-17T15:00:00Z', source: { provider: 'Campus Dining Cloud', source_record_id: 'seed-oak', received_at: '2026-09-17T15:00:00Z' },
  },
  {
    location_id: 'campus-market', name: 'Campus Market', campus_id: 'north', service_type: 'market', timezone: 'America/New_York', status: 'open',
    hours: [{ day_of_week: 0, opens_at: '08:00', closes_at: '23:00' }, { day_of_week: 1, opens_at: '08:00', closes_at: '23:00' }],
    occupancy: { percent: 28, capacity: 90, captured_at: '2026-09-17T15:00:00Z' }, services: { dine_in: false, mobile_pickup: true, delivery: true, delivery_note: 'Residence delivery available.' },
    payment_types: ['flex_dollars', 'campus_card', 'credit_card'], last_updated_at: '2026-09-17T15:00:00Z', source: { provider: 'Campus Dining Cloud', source_record_id: 'seed-market', received_at: '2026-09-17T15:00:00Z' },
  },
]

const seededMenus = [{
  menu_id: 'oak-2026-09-17-lunch', location_id: 'oak-hall', service_date: '2026-09-17', meal_period: 'lunch', service_start: '2026-09-17T15:00:00Z', service_end: '2026-09-17T18:00:00Z',
  items: [{ item_id: 'seed-bowl', name: 'Vegetable grain bowl', status: 'available', dietary_tags: ['vegetarian'], allergens: ['sesame'] }],
  last_updated_at: '2026-09-17T15:00:00Z', source: { provider: 'Campus Dining Cloud', source_record_id: 'seed-oak-lunch', received_at: '2026-09-17T15:00:00Z' },
}]

export const createDiningCatalogService = ({ clock = () => Date.now(), locations = seededLocations, menus = seededMenus } = {}) => {
  const imports = new Map()
  const publishedLocations = new Map(locations.map((location) => [location.location_id, clone(location)]))
  const publishedMenus = new Map(menus.map((menu) => [menu.menu_id, clone(menu)]))
  let sequence = 0
  let catalogVersion = 1

  const response = (status, body) => ({ status, body })
  const readDenied = () => response(403, { code: 'DINING_READ_DENIED', message: 'This identity cannot read the dining catalog.' })
  const writeDenied = () => response(403, { code: 'DINING_IMPORT_DENIED', message: 'This identity cannot stage a dining catalog import.' })
  const publishDenied = () => response(403, { code: 'DINING_PUBLISH_DENIED', message: 'This identity cannot publish a dining catalog change.' })

  const freshness = (record) => {
    const updatedAt = Date.parse(record.last_updated_at)
    const ageMinutes = Math.max(0, Math.round((clock() - updatedAt) / 60000))
    return { updated_at: record.last_updated_at, age_minutes: ageMinutes, fresh: ageMinutes <= 360 }
  }

  const publicLocation = (location, includeFreshness) => ({
    location_id: location.location_id, name: location.name, campus_id: location.campus_id, service_type: location.service_type, timezone: location.timezone,
    status: location.status, hours: location.hours, occupancy: location.occupancy, services: location.services, payment_types: location.payment_types,
    ...(includeFreshness ? { freshness: freshness(location) } : {}),
  })
  const publicMenu = (menu) => ({
    menu_id: menu.menu_id, location_id: menu.location_id, service_date: menu.service_date, meal_period: menu.meal_period, service_start: menu.service_start,
    service_end: menu.service_end, items: menu.items, freshness: freshness(menu),
  })

  const stage = (type, envelope, context = {}) => {
    if (!hasScope(context, 'write')) return writeDenied()
    if (!envelope || envelope.import_type !== type) return response(400, { code: 'IMPORT_TYPE_MISMATCH', message: `Expected a ${type} import envelope.` })
    const validation = validateDiningImportEnvelope(envelope)
    if (!validation.valid) return response(422, { code: 'DINING_IMPORT_INVALID', errors: validation.errors })
    const staleRecords = envelope.records.filter((record) => !freshness(record).fresh)
    sequence += 1
    const id = importId(sequence)
    const importRecord = { id, type, envelope: clone(envelope), status: staleRecords.length ? 'rejected_stale' : 'staged', created_at: nowIso(clock), stale_records: staleRecords.length, validation: { valid: true, errors: [] } }
    imports.set(id, importRecord)
    return response(201, { import_id: id, status: importRecord.status, validation: importRecord.validation, stale_records: importRecord.stale_records, next_action: importRecord.status === 'staged' ? 'Review the staged diff, then publish with an authorized step-up session.' : 'Refresh the provider feed and submit a new import.' })
  }

  const publish = (id, context = {}) => {
    if (!hasScope(context, 'write') || context.stepUpVerified !== true) return publishDenied()
    const staged = imports.get(id)
    if (!staged) return response(404, { code: 'DINING_IMPORT_NOT_FOUND', message: 'No dining import exists for this identifier.' })
    if (staged.status !== 'staged') return response(409, { code: 'DINING_IMPORT_NOT_PUBLISHABLE', message: 'Only a fresh, validated staged import can be published.' })
    if (staged.type === 'dining_location') staged.envelope.records.forEach((record) => publishedLocations.set(record.location_id, clone(record)))
    if (staged.type === 'dining_menu') staged.envelope.records.forEach((record) => publishedMenus.set(record.menu_id, clone(record)))
    catalogVersion += 1
    staged.status = 'published'
    staged.published_at = nowIso(clock)
    staged.catalog_version = `dining-catalog-v${catalogVersion}`
    return response(200, { import_id: id, status: staged.status, catalog_version: staged.catalog_version, audit_receipt: `audit:${id}:${staged.catalog_version}`, published_at: staged.published_at })
  }

  return {
    stageLocationImport: (envelope, context) => stage('dining_location', envelope, context),
    stageMenuImport: (envelope, context) => stage('dining_menu', envelope, context),
    publish,
    listLocations: ({ freshness: includeFreshness = false } = {}, context = {}) => {
      if (!hasScope(context, 'read')) return readDenied()
      return response(200, { catalog_version: `dining-catalog-v${catalogVersion}`, locations: [...publishedLocations.values()].map((location) => publicLocation(location, includeFreshness)) })
    },
    listMenus: ({ location_id: locationId = '', service_date: serviceDate = '' } = {}, context = {}) => {
      if (!hasScope(context, 'read')) return readDenied()
      const menus = [...publishedMenus.values()]
        .filter((menu) => !locationId || menu.location_id === locationId)
        .filter((menu) => !serviceDate || menu.service_date === serviceDate)
        .map(publicMenu)
      return response(200, { catalog_version: `dining-catalog-v${catalogVersion}`, menus })
    },
    listImportExceptions: (context = {}) => {
      if (!hasScope(context, 'write')) return writeDenied()
      const exceptions = [...imports.values()].filter((entry) => entry.status !== 'published').map((entry) => ({ import_id: entry.id, type: entry.type, status: entry.status, stale_records: entry.stale_records, created_at: entry.created_at }))
      return response(200, { exceptions })
    },
  }
}

/**
 * Maps the versioned HTTP surface without coupling the service to Node's HTTP
 * request/response types. The server owns JSON parsing and identity creation.
 */
export const handleDiningCatalogRequest = ({ service, method = 'GET', pathname = '', query = {}, body, context = {} } = {}) => {
  if (!service) return { status: 500, body: { code: 'DINING_SERVICE_UNAVAILABLE', message: 'Dining catalog service is not configured.' } }
  if (method === 'POST' && pathname === '/v1/dining/imports/locations') return service.stageLocationImport(body, context)
  if (method === 'POST' && pathname === '/v1/dining/imports/menus') return service.stageMenuImport(body, context)
  const publishMatch = pathname.match(/^\/v1\/dining\/imports\/([^/]+)\/publish$/)
  if (method === 'POST' && publishMatch) return service.publish(decodeURIComponent(publishMatch[1]), context)
  if (method === 'GET' && pathname === '/v1/dining/locations') return service.listLocations({ freshness: query.freshness === 'true' }, context)
  if (method === 'GET' && pathname === '/v1/dining/menus') return service.listMenus({ location_id: query.location_id, service_date: query.service_date }, context)
  if (method === 'GET' && pathname === '/v1/dining/import-exceptions') return service.listImportExceptions(context)
  return { status: 404, body: { code: 'DINING_ROUTE_NOT_FOUND', message: 'No versioned dining operation matches this request.' } }
}
