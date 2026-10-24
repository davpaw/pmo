import { defaultDataset } from '@highered/synthetic-data'
import { createComplianceService } from './index.js'
import { createComplianceReadHandlers } from './handlers.js'

/**
 * Published obligations and attestations, read by the compliance service.
 *
 * What a college publishes replaces the demonstration tables for the same entities. A table nothing was published
 * for stays as it was, so a pilot with no loaded data still shows the demonstration data; a deployment that must
 * never show it passes `demonstration: false` and gets an explicit "not loaded" answer instead.
 */
const startOfDay = (date) => `${date}T00:00:00.000Z`

export const obligationsFromPublished = (source) => source.datasetRows('compliance_obligations').map((row) => ({
  id: String(row.obligation_id), name: String(row.name), regulation: row.regulation ? String(row.regulation) : null, cadence: row.cadence ? String(row.cadence) : null,
  ownerId: row.owner_id ? String(row.owner_id) : null, status: String(row.status).toLowerCase(), dueAt: startOfDay(row.due_date),
}))

export const attestationsFromPublished = (source) => source.datasetRows('compliance_attestations').map((row) => ({
  staffId: String(row.staff_id), obligationId: String(row.obligation_id), status: String(row.status).toLowerCase(),
}))

/** The compliance tables from what a customer published; null where neither was. */
export const complianceTablesFromPublished = (source) => {
  const obligations = obligationsFromPublished(source)
  const attestations = attestationsFromPublished(source)
  if (!obligations.length && !attestations.length) return null
  return { obligations, attestations }
}

export const COMPLIANCE_PUBLISHED_ENTITIES = Object.freeze(['compliance_obligations', 'compliance_attestations'])

let baseDataset
const demonstrationDataset = () => (baseDataset ||= defaultDataset())

const NOT_LOADED = Object.freeze({ found: false, notLoaded: true, message: 'Compliance obligations are not loaded yet.' })

/** Read handlers over what was published, over the demonstration data, or "not loaded" when demonstration is off. */
export const createComplianceReadHandlersFromPublished = (source, { demonstration = true, ...options } = {}) => {
  const tables = source ? complianceTablesFromPublished(source) : null
  if (!tables && !demonstration) {
    return Object.freeze(Object.fromEntries(Object.keys(createComplianceReadHandlers()).map((id) => [id, id.endsWith('.policy') ? createComplianceReadHandlers(undefined, options)[id] : () => ({ ...NOT_LOADED })])))
  }
  const base = demonstrationDataset()
  return createComplianceReadHandlers(createComplianceService(tables ? { ...base, tables: { ...base.tables, ...tables } } : base), options)
}
