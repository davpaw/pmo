import { defaultDataset } from '@highered/synthetic-data'
import { DEFAULT_PROGRESS_RULES, createAcademicsReadHandlers, createAcademicsService } from './service.js'

/**
 * Published students, grades, staff and advising relationships, read by the academics service.
 *
 * What a college publishes replaces the demonstration tables, all four together: a college with grades but no staff
 * has no advisors to show, never the demonstration ones. Two things are deliberately not guessed:
 *   - requirements: the demonstration major plans are another institution's, so a published student's requirements
 *     read as "not loaded" until a college loads its own (step 4.7.7);
 *   - the cohort year: the students import carries one term code that may be the entry term or the current term, so a
 *     published student's start year is unknown and nothing is said about whether they are on time.
 */
const courseKey = (code) => String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')

export const transcriptsFromPublished = (source) => source.datasetRows('grades').map((row) => ({
  studentId: String(row.student_id), term: String(row.term_code), courseId: courseKey(row.course_code), credits: Number(row.credits), grade: String(row.grade).trim().toUpperCase(),
}))

export const studentsFromPublished = (source) => {
  const programs = new Map(source.datasetRows('programs').map((program) => [String(program.program_code), program.title]))
  return source.datasetRows('students').map((row) => ({
    id: String(row.student_id), major: programs.get(String(row.program_code)) || String(row.program_code), school: null, cohortYear: null, status: String(row.status).toLowerCase(),
  }))
}

export const staffFromPublished = (source) => source.datasetRows('staff').map((row) => {
  const [first, ...rest] = String(row.name).trim().split(/\s+/)
  return { id: String(row.staff_id), name: { first, last: rest.join(' ') } }
})

export const advisorRelationshipsFromPublished = (source) => source.datasetRows('advising_relationships').map((row) => ({
  id: `AR-${row.student_id}-${row.advisor_id}`, studentId: String(row.student_id), advisorId: String(row.advisor_id), status: String(row.status).toLowerCase(),
}))

/** The academics tables from what a customer published; null where neither students nor grades were. */
export const academicsTablesFromPublished = (source) => {
  const students = studentsFromPublished(source)
  const transcripts = transcriptsFromPublished(source)
  if (!students.length && !transcripts.length) return null
  return { students, transcripts, staff: staffFromPublished(source), advisorRelationships: advisorRelationshipsFromPublished(source) }
}

export const ACADEMICS_PUBLISHED_ENTITIES = Object.freeze(['students', 'grades', 'programs', 'staff', 'advising_relationships'])

let baseDataset
const demonstrationDataset = () => (baseDataset ||= defaultDataset())

const NOT_LOADED = 'Academic records are not loaded yet.'
const notLoadedHandlers = () => Object.freeze({
  'highered.academics.degree-progress': () => ({ found: false, notLoaded: true, message: NOT_LOADED }),
  'highered.academics.course-fit': () => ({ found: false, notLoaded: true, message: NOT_LOADED }),
})

/**
 * Read handlers over what was published. With nothing published they read the demonstration data, or, with
 * `demonstration: false`, say the records are not loaded.
 */
export const createAcademicsReadHandlersFromPublished = (source, { demonstration = true } = {}) => {
  const tables = source ? academicsTablesFromPublished(source) : null
  if (!tables) return demonstration ? createAcademicsReadHandlers(createAcademicsService(demonstrationDataset())) : notLoadedHandlers()
  const base = demonstrationDataset()
  return createAcademicsReadHandlers(createAcademicsService({ ...base, tables: { ...base.tables, ...tables } }, DEFAULT_PROGRESS_RULES, { requirementsFor: () => null }))
}
