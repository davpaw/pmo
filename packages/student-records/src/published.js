import { defaultDataset } from '@highered/synthetic-data'
import { createRecordsReadHandlers, createRecordsService } from './service.js'

/**
 * Published grades, read by the records service.
 *
 * A student's transcript is what the customer published. Quality points come from the file when it has
 * them; when it does not, the standard 4.0 letter scale is applied, and a grade that scale does not cover
 * (an incomplete, a pass) is shown but has no points, so it never changes an average. Transcript requests and
 * record-release consents are the college's own when it published them, and none when it did not.
 */
export const STANDARD_GRADE_POINTS = Object.freeze({ A: 4, 'A-': 3.7, 'B+': 3.3, B: 3, 'B-': 2.7, 'C+': 2.3, C: 2, 'C-': 1.7, 'D+': 1.3, D: 1, 'D-': 0.7, F: 0 })

const pointsOf = (row, grade) => {
  if (row.points !== undefined && row.points !== null && row.points !== '') return Number(row.points)
  return grade === 'W' ? null : STANDARD_GRADE_POINTS[grade] ?? null
}

/** Transcript rows from published grades; empty when none were published. */
export const transcriptsFromPublished = (source) => source.datasetRows('grades').map((row) => {
  const grade = String(row.grade).trim().toUpperCase()
  return { studentId: String(row.student_id), term: String(row.term_code), courseId: String(row.course_code), credits: Number(row.credits), grade, points: pointsOf(row, grade) }
})

const startOfDay = (date) => `${date}T00:00:00.000Z`

/** Transcript requests from what a customer published, with the status as the college wrote it, in lower case. */
export const transcriptRequestsFromPublished = (source) => source.datasetRows('transcript_requests').map((row) => ({
  id: String(row.request_id), studentId: String(row.student_id), recipient: String(row.recipient),
  purpose: row.purpose ? String(row.purpose) : null, status: String(row.status).toLowerCase(), requestedAt: startOfDay(row.requested_date),
}))

/** Record-release consents from what a customer published; each ends on its expiry date. */
export const releaseConsentsFromPublished = (source) => source.datasetRows('release_consents').map((row) => ({
  id: String(row.consent_id), studentId: String(row.student_id), recipient: String(row.recipient), scope: String(row.scope), expiresAt: startOfDay(row.expires_date),
}))

/** The records tables from what a customer published; null where no grades were. */
export const recordsTablesFromPublished = (source) => {
  const transcripts = transcriptsFromPublished(source)
  if (!transcripts.length) return null
  const programs = new Map(source.datasetRows('programs').map((program) => [String(program.program_code), program.title]))
  const students = source.datasetRows('students').map((row) => ({
    id: String(row.student_id), name: { first: row.first_name, last: row.last_name, ...(row.preferred_name ? { preferred: String(row.preferred_name) } : {}) },
    email: row.email, major: programs.get(String(row.program_code)) || String(row.program_code), status: String(row.status).toLowerCase(),
    directoryOptOut: row.directory_opt_out === true || row.directory_opt_out === 'true' || row.directoryOptOut === true || row.directoryOptOut === 'true',
  }))
  return { transcripts, students, transcriptRequests: transcriptRequestsFromPublished(source), releaseConsents: releaseConsentsFromPublished(source) }
}

export const RECORDS_PUBLISHED_ENTITIES = Object.freeze(['grades', 'students', 'programs', 'transcript_requests', 'release_consents'])

let baseDataset
const demonstrationDataset = () => (baseDataset ||= defaultDataset())

/**
 * Read handlers over what was published, or over the demonstration data when nothing was. A college's own data is read
 * as of now (`now` is for tests); the demonstration data keeps its own as-of date.
 */
export const createRecordsReadHandlersFromPublished = (source, { now = () => new Date().toISOString() } = {}) => {
  const base = demonstrationDataset()
  const tables = source ? recordsTablesFromPublished(source) : null
  return createRecordsReadHandlers(createRecordsService(tables ? { ...base, meta: { ...base.meta, asOf: now() }, tables: { ...base.tables, ...tables } } : base))
}
