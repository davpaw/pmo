import { defaultDataset } from '@highered/synthetic-data'
import { createStudentIdService } from './index.js'
import { createIdReadHandlers } from './service.js'

/**
 * Published ID credentials, read by the student ID service.
 *
 * The load carries the status of the card and never the card number, so nothing here stores or returns one. A
 * published credential has the card status, the photo status and when the card was issued and last synchronised; the
 * access systems are not part of it, so they are marked not loaded instead of being shown as working or as failing.
 * What a college publishes replaces the demonstration credentials; with nothing published the demonstration data
 * stays, or, with `demonstration: false`, the answer is "not loaded".
 */
const startOfDay = (date) => `${date}T00:00:00.000Z`
const slug = (value) => String(value).trim().toLowerCase().replace(/[\s_]+/g, '-')

export const credentialsFromPublished = (source) => source.datasetRows('id_credentials').map((row) => ({
  studentId: String(row.student_id),
  status: slug(row.card_status),
  photoStatus: row.photo_status ? slug(row.photo_status) : 'unknown',
  issuedAt: row.issued_date ? startOfDay(row.issued_date) : null,
  lastSyncedAt: row.last_sync_date ? startOfDay(row.last_sync_date) : null,
  accessSystems: null,
}))

/** The credential tables from what a customer published; null where none were. */
export const idTablesFromPublished = (source) => {
  const credentials = credentialsFromPublished(source)
  return credentials.length ? { credentials } : null
}

export const ID_PUBLISHED_ENTITIES = Object.freeze(['id_credentials', 'students'])

let baseDataset
const demonstrationDataset = () => (baseDataset ||= defaultDataset())

const NOT_LOADED = Object.freeze({ found: false, notLoaded: true, message: 'Student ID records are not loaded yet.' })

/** Read handlers over what was published, over the demonstration data, or "not loaded" when demonstration is off. */
export const createIdReadHandlersFromPublished = (source, { demonstration = true } = {}) => {
  const tables = source ? idTablesFromPublished(source) : null
  if (!tables && !demonstration) return Object.freeze(Object.fromEntries(Object.keys(createIdReadHandlers()).map((id) => [id, () => ({ ...NOT_LOADED })])))
  const base = demonstrationDataset()
  return createIdReadHandlers(createStudentIdService(tables ? { ...base, tables: { ...base.tables, ...tables } } : base))
}
