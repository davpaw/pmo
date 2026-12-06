import { defaultDataset } from '@highered/synthetic-data'
import { aidTablesFromPublished as defaultAidTables, transcriptsFromPublished as defaultTranscripts } from './published-readers.js'
import { createEligibilityReadHandlers, createEligibilityService } from './service.js'

/**
 * Published grades and awards, read by the aid eligibility service, so it agrees with the aid and records
 * reads. Standing comes from the published grades; a renewable award is one of the published awards; a review is
 * one the college published (`sap_reviews`), and a student with none has none. Once either grades or awards are published, the
 * demonstration data stops being used for the other too: a student with no published grades has no
 * coursework, not demonstration coursework.
 */
export const sapReviewsFromPublished = (source) => source.datasetRows('sap_reviews').map((row) => ({
  studentId: String(row.student_id), term: String(row.term_code), status: String(row.status).trim().toLowerCase(),
  gpa: row.gpa === undefined || row.gpa === null || row.gpa === '' ? null : Number(row.gpa),
  pace: row.pace === undefined || row.pace === null || row.pace === '' ? null : Number(row.pace),
}))

/**
 * `readers` lets the host supply the transcript and aid readers (`{ transcriptsFromPublished, aidTablesFromPublished }`);
 * by default the package's own readers are used, so no import leaves the package (G-018: an institution module does not
 * depend on student modules).
 */
export const eligibilityTablesFromPublished = (source, readers = {}) => {
  const transcripts = (readers.transcriptsFromPublished || defaultTranscripts)(source)
  const aid = (readers.aidTablesFromPublished || defaultAidTables)(source)
  const sapReviews = sapReviewsFromPublished(source)
  if (!transcripts.length && !aid && !sapReviews.length) return null
  const students = source.datasetRows('students').map((row) => ({ id: String(row.student_id), status: String(row.status).toLowerCase() }))
  return { transcripts, students, sapReviews, aidAwards: aid?.aidAwards || [] }
}

export const ELIGIBILITY_PUBLISHED_ENTITIES = Object.freeze(['grades', 'aid_awards', 'sap_reviews', 'students', 'terms'])

let baseDataset
const demonstrationDataset = () => (baseDataset ||= defaultDataset())

const NOT_LOADED = Object.freeze({ found: false, notLoaded: true, message: 'Aid eligibility records are not loaded yet.' })

/** Read handlers over what was published, over the demonstration data, or "not loaded" when demonstration is off. */
export const createEligibilityReadHandlersFromPublished = (source, { demonstration = true, rule, readers } = {}) => {
  const tables = source ? eligibilityTablesFromPublished(source, readers) : null
  if (!tables && !demonstration) return Object.freeze(Object.fromEntries(Object.keys(createEligibilityReadHandlers()).map((id) => [id, () => ({ ...NOT_LOADED })])))
  const base = demonstrationDataset()
  return createEligibilityReadHandlers(createEligibilityService(tables ? { ...base, tables: { ...base.tables, ...tables } } : base, { rule }))
}
