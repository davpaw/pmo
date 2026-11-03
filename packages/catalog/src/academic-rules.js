import { PITT_CATALOG, schoolOfSubject } from '@highered/synthetic-data'

const clean = (value) => String(value || '').trim()
const completedStatuses = new Set(['completed', 'transfer_completed'])
const passedGrades = new Set(['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'P', 'S'])

export const programLoadRule = (majorName) => {
  const major = PITT_CATALOG.major(majorName)
  const school = major ? schoolOfSubject(major.homeSubject) : ''
  if (school === 'School of Nursing') return Object.freeze({ creditsToGraduate: 128, creditsPerTerm: 16, source: 'published-program-rule' })
  if (school === 'Swanson School of Engineering') return Object.freeze({ creditsToGraduate: 128, creditsPerTerm: 16, source: 'published-program-rule' })
  return Object.freeze({ creditsToGraduate: 120, creditsPerTerm: 15, source: 'published-program-rule' })
}

export const completedCourseIds = ({ attempts = [], transferCredits = [], waivers = [] } = {}) => new Set([
  ...attempts.filter((row) => completedStatuses.has(clean(row.status).toLowerCase()) || passedGrades.has(clean(row.grade).toUpperCase())).map((row) => clean(row.courseId)),
  ...transferCredits.filter((row) => row.status !== 'rejected').map((row) => clean(row.equivalentCourseId || row.courseId)),
  ...waivers.filter((row) => row.status === 'approved').map((row) => clean(row.courseId)),
].filter(Boolean))

export const prerequisiteExplorer = (courseId, catalog = PITT_CATALOG) => {
  const id = clean(courseId).toUpperCase().replace(/[^A-Z0-9]/g, '')
  const course = catalog.course(id)
  if (!course) return null
  const chain = []
  const seen = new Set([id])
  let cursor = catalog.prerequisiteOf(id)
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor)
    const required = catalog.course(cursor)
    chain.push({ id: cursor, code: required?.code || cursor, title: required?.title || cursor, derived: true })
    cursor = catalog.prerequisiteOf(cursor)
  }
  const unlocks = catalog.courses.filter((candidate) => catalog.prerequisiteOf(candidate.id) === id)
    .map((candidate) => ({ id: candidate.id, code: candidate.code, title: candidate.title }))
  return { course: { id: course.id, code: course.code, title: course.title }, direct: chain.slice(0, 1), chain, unlocks, source: 'derived-catalog-rule' }
}

export const evaluatePrerequisites = (courseId, records = {}, catalog = PITT_CATALOG) => {
  const explorer = prerequisiteExplorer(courseId, catalog)
  if (!explorer) return { known: false, eligible: false, missing: [], evidence: [] }
  const completed = completedCourseIds(records)
  const missing = explorer.direct.filter((required) => !completed.has(required.id))
  const evidence = explorer.direct.map((required) => ({ courseId: required.id, satisfied: completed.has(required.id) }))
  return { known: true, eligible: missing.length === 0, missing, evidence, source: explorer.source }
}
