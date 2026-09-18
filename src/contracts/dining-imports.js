/**
 * Provider-neutral dining catalog import contracts.
 *
 * These feeds describe services and menu information, never student balances,
 * meal history, accommodation cases, or health information.
 */

export const DINING_IMPORT_CONTRACT_VERSION = '2026-09-17.dining-imports.v1'

export const DINING_SERVICE_TYPES = Object.freeze(['dining_hall', 'retail', 'market', 'cafe', 'food_truck'])
export const DINING_LOCATION_STATUS = Object.freeze(['open', 'closed', 'limited', 'temporarily_closed'])
export const DINING_PAYMENT_TYPES = Object.freeze(['meal_swipe', 'flex_dollars', 'campus_card', 'cash', 'credit_card'])
export const DINING_MEAL_PERIODS = Object.freeze(['breakfast', 'brunch', 'lunch', 'dinner', 'late_night', 'all_day'])
export const DINING_ITEM_STATUS = Object.freeze(['available', 'limited', 'sold_out', 'unavailable'])

const STRING = { type: 'string' }
const NON_EMPTY_STRING = { type: 'string', minLength: 1 }
const ISO_DATE_TIME = { type: 'string', format: 'date-time' }

export const DINING_IMPORT_SOURCE_SCHEMA = Object.freeze({
  type: 'object',
  additionalProperties: false,
  required: ['provider', 'source_record_id', 'received_at'],
  properties: {
    provider: NON_EMPTY_STRING,
    source_record_id: NON_EMPTY_STRING,
    received_at: ISO_DATE_TIME,
    source_url: { type: 'string', format: 'uri' },
    feed_version: STRING,
  },
})

export const DINING_LOCATION_IMPORT_SCHEMA = Object.freeze({
  $id: 'highered.dining.location.v1',
  type: 'object',
  additionalProperties: false,
  required: ['location_id', 'name', 'campus_id', 'service_type', 'timezone', 'status', 'hours', 'payment_types', 'last_updated_at', 'source'],
  properties: {
    location_id: NON_EMPTY_STRING,
    name: NON_EMPTY_STRING,
    campus_id: NON_EMPTY_STRING,
    service_type: { type: 'string', enum: DINING_SERVICE_TYPES },
    timezone: NON_EMPTY_STRING,
    status: { type: 'string', enum: DINING_LOCATION_STATUS },
    hours: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['day_of_week', 'opens_at', 'closes_at'],
        properties: {
          day_of_week: { type: 'integer', minimum: 0, maximum: 6, description: '0=Sunday through 6=Saturday.' },
          opens_at: { type: 'string', pattern: '^([01]\\d|2[0-3]):[0-5]\\d$' },
          closes_at: { type: 'string', pattern: '^([01]\\d|2[0-3]):[0-5]\\d$' },
          effective_date: { type: 'string', format: 'date' },
          note: STRING,
        },
      },
    },
    occupancy: {
      type: 'object',
      additionalProperties: false,
      required: ['percent', 'captured_at'],
      properties: {
        percent: { type: 'integer', minimum: 0, maximum: 100 },
        capacity: { type: 'integer', minimum: 0 },
        captured_at: ISO_DATE_TIME,
      },
    },
    services: {
      type: 'object',
      additionalProperties: false,
      properties: {
        dine_in: { type: 'boolean' },
        mobile_pickup: { type: 'boolean' },
        delivery: { type: 'boolean' },
        delivery_note: STRING,
      },
    },
    payment_types: { type: 'array', minItems: 1, items: { type: 'string', enum: DINING_PAYMENT_TYPES } },
    last_updated_at: ISO_DATE_TIME,
    source: DINING_IMPORT_SOURCE_SCHEMA,
  },
})

export const DINING_MENU_IMPORT_SCHEMA = Object.freeze({
  $id: 'highered.dining.menu.v1',
  type: 'object',
  additionalProperties: false,
  required: ['menu_id', 'location_id', 'service_date', 'meal_period', 'service_start', 'service_end', 'items', 'last_updated_at', 'source'],
  properties: {
    menu_id: NON_EMPTY_STRING,
    location_id: NON_EMPTY_STRING,
    service_date: { type: 'string', format: 'date' },
    meal_period: { type: 'string', enum: DINING_MEAL_PERIODS },
    service_start: ISO_DATE_TIME,
    service_end: ISO_DATE_TIME,
    items: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['item_id', 'name', 'status'],
        properties: {
          item_id: NON_EMPTY_STRING,
          name: NON_EMPTY_STRING,
          description: STRING,
          status: { type: 'string', enum: DINING_ITEM_STATUS },
          price: { type: 'number', minimum: 0 },
          currency: { type: 'string', pattern: '^[A-Z]{3}$' },
          dietary_tags: { type: 'array', items: NON_EMPTY_STRING },
          allergens: { type: 'array', items: NON_EMPTY_STRING, description: 'Provider-declared informational labels; not a safety guarantee.' },
          ingredients_url: { type: 'string', format: 'uri' },
        },
      },
    },
    last_updated_at: ISO_DATE_TIME,
    source: DINING_IMPORT_SOURCE_SCHEMA,
  },
})

export const DINING_IMPORT_ENVELOPE_SCHEMA = Object.freeze({
  $id: 'highered.dining.import-envelope.v1',
  type: 'object',
  additionalProperties: false,
  required: ['contract_version', 'import_type', 'records', 'submitted_at'],
  properties: {
    contract_version: { const: DINING_IMPORT_CONTRACT_VERSION },
    import_type: { type: 'string', enum: ['dining_location', 'dining_menu'] },
    submitted_at: ISO_DATE_TIME,
    records: { type: 'array', minItems: 1 },
  },
})

const isNonEmptyString = (value) => typeof value === 'string' && value.trim().length > 0
const isIsoDateTime = (value) => typeof value === 'string' && !Number.isNaN(Date.parse(value))
const isIsoDate = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
const isTime = (value) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
const hasOnly = (object, allowed) => Object.keys(object || {}).every((key) => allowed.includes(key))

const validateSource = (source, path, errors) => {
  if (!source || typeof source !== 'object') return errors.push(`${path} is required.`)
  if (!hasOnly(source, ['provider', 'source_record_id', 'received_at', 'source_url', 'feed_version'])) errors.push(`${path} has unsupported fields.`)
  if (!isNonEmptyString(source.provider)) errors.push(`${path}.provider is required.`)
  if (!isNonEmptyString(source.source_record_id)) errors.push(`${path}.source_record_id is required.`)
  if (!isIsoDateTime(source.received_at)) errors.push(`${path}.received_at must be ISO date-time.`)
}

export const validateDiningLocationImport = (record = {}) => {
  const errors = []
  const required = ['location_id', 'name', 'campus_id', 'service_type', 'timezone', 'status', 'hours', 'payment_types', 'last_updated_at', 'source']
  if (!record || typeof record !== 'object' || Array.isArray(record)) return { valid: false, errors: ['record must be an object.'] }
  if (!hasOnly(record, Object.keys(DINING_LOCATION_IMPORT_SCHEMA.properties))) errors.push('record has unsupported fields.')
  required.forEach((field) => { if (record[field] === undefined || record[field] === null) errors.push(`${field} is required.`) })
  ;['location_id', 'name', 'campus_id', 'timezone'].forEach((field) => { if (record[field] !== undefined && !isNonEmptyString(record[field])) errors.push(`${field} must be a non-empty string.`) })
  if (record.service_type !== undefined && !DINING_SERVICE_TYPES.includes(record.service_type)) errors.push('service_type is invalid.')
  if (record.status !== undefined && !DINING_LOCATION_STATUS.includes(record.status)) errors.push('status is invalid.')
  if (!Array.isArray(record.hours) || !record.hours.length) errors.push('hours must contain at least one service window.')
  else record.hours.forEach((window, index) => {
    if (!window || !hasOnly(window, ['day_of_week', 'opens_at', 'closes_at', 'effective_date', 'note']) || !Number.isInteger(window.day_of_week) || window.day_of_week < 0 || window.day_of_week > 6 || !isTime(window.opens_at) || !isTime(window.closes_at)) errors.push(`hours[${index}] is invalid.`)
  })
  if (!Array.isArray(record.payment_types) || !record.payment_types.length || record.payment_types.some((type) => !DINING_PAYMENT_TYPES.includes(type))) errors.push('payment_types must contain supported payment types.')
  if (!isIsoDateTime(record.last_updated_at)) errors.push('last_updated_at must be ISO date-time.')
  validateSource(record.source, 'source', errors)
  return { valid: errors.length === 0, errors }
}

export const validateDiningMenuImport = (record = {}) => {
  const errors = []
  const required = ['menu_id', 'location_id', 'service_date', 'meal_period', 'service_start', 'service_end', 'items', 'last_updated_at', 'source']
  if (!record || typeof record !== 'object' || Array.isArray(record)) return { valid: false, errors: ['record must be an object.'] }
  if (!hasOnly(record, Object.keys(DINING_MENU_IMPORT_SCHEMA.properties))) errors.push('record has unsupported fields.')
  required.forEach((field) => { if (record[field] === undefined || record[field] === null) errors.push(`${field} is required.`) })
  ;['menu_id', 'location_id'].forEach((field) => { if (record[field] !== undefined && !isNonEmptyString(record[field])) errors.push(`${field} must be a non-empty string.`) })
  if (!isIsoDate(record.service_date)) errors.push('service_date must be ISO date.')
  if (!DINING_MEAL_PERIODS.includes(record.meal_period)) errors.push('meal_period is invalid.')
  if (!isIsoDateTime(record.service_start) || !isIsoDateTime(record.service_end)) errors.push('service_start and service_end must be ISO date-time.')
  if (!Array.isArray(record.items) || !record.items.length) errors.push('items must contain at least one menu item.')
  else record.items.forEach((item, index) => {
    if (!item || !hasOnly(item, ['item_id', 'name', 'description', 'status', 'price', 'currency', 'dietary_tags', 'allergens', 'ingredients_url']) || !isNonEmptyString(item.item_id) || !isNonEmptyString(item.name) || !DINING_ITEM_STATUS.includes(item.status)) errors.push(`items[${index}] is invalid.`)
  })
  if (!isIsoDateTime(record.last_updated_at)) errors.push('last_updated_at must be ISO date-time.')
  validateSource(record.source, 'source', errors)
  return { valid: errors.length === 0, errors }
}

export const validateDiningImportEnvelope = (envelope = {}) => {
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) return { valid: false, errors: ['envelope must be an object.'] }
  const errors = []
  if (envelope.contract_version !== DINING_IMPORT_CONTRACT_VERSION) errors.push('contract_version is unsupported.')
  if (!['dining_location', 'dining_menu'].includes(envelope.import_type)) errors.push('import_type is invalid.')
  if (!isIsoDateTime(envelope.submitted_at)) errors.push('submitted_at must be ISO date-time.')
  if (!Array.isArray(envelope.records) || !envelope.records.length) errors.push('records must contain at least one record.')
  const validateRecord = envelope.import_type === 'dining_location' ? validateDiningLocationImport : validateDiningMenuImport
  const recordResults = Array.isArray(envelope.records) ? envelope.records.map(validateRecord) : []
  recordResults.forEach((result, index) => result.errors.forEach((error) => errors.push(`records[${index}]: ${error}`)))
  return { valid: errors.length === 0, errors }
}
