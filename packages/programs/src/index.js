import { createServiceFacade, defaultDataset, planFor } from '@highered/synthetic-data'
import { DEFAULT_REVIEW_RULES, impactReport } from './review.js'

export * from './review.js'
export * from './review-workspace.js'

export const WORKSPACE_ID = 'programs'
const FAILED_OR_WITHDRAWN = new Set(['F', 'W'])

export const createProgramsService = (dataset = defaultDataset(), { transferCredits = [], waivers = [], majorChanges = [], revisions = null } = {}) => {
  const base = createServiceFacade(WORKSPACE_ID, dataset)
  const { curriculumRevisions: seededRevisions, students, transcripts, catalogReleases } = base.tables
  const curriculumRevisions = revisions || seededRevisions
  const revision = (id) => curriculumRevisions.find((item) => item.id === id) || null
  return Object.freeze({
    ...base,
    revisions: ({ status } = {}) => curriculumRevisions.filter((item) => !status || item.status === status).map((item) => ({ ...item })),
    plan: (majorName) => {
      const { core, electives } = planFor(majorName)
      return { majorName, core: core.map((course) => course.id), electives: electives.length }
    },
    /** Counts the effect of adding, dropping or re-crediting a requirement. Counts only; no student list. */
    impact: (revisionId) => {
      const item = revision(revisionId)
      if (!item) return null
      const changing = new Set(majorChanges.filter((row) => row.toMajor === item.majorName && ['requested', 'approved'].includes(row.status)).map((row) => row.studentId))
      const completed = new Set(transcripts.filter((row) => row.courseId === item.courseId && !FAILED_OR_WITHDRAWN.has(row.grade)).map((row) => row.studentId))
      for (const row of transferCredits) if (row.status !== 'rejected' && (row.equivalentCourseId || row.courseId) === item.courseId) completed.add(row.studentId)
      for (const row of waivers) if (row.status === 'approved' && row.courseId === item.courseId) completed.add(row.studentId)
      const inProgram = students.filter((student) => student.major === item.majorName || changing.has(student.id))
      const alreadyCompleted = inProgram.filter((student) => completed.has(student.id)).length
      const operation = item.operation || 'add'
      return {
        revisionId, majorName: item.majorName, courseId: item.courseId, operation,
        students: inProgram.length, alreadyCompleted, newlyRequired: operation === 'add' ? inProgram.length - alreadyCompleted : 0,
        transferOrWaiver: inProgram.filter((student) => transferCredits.some((row) => row.studentId === student.id && row.status !== 'rejected' && (row.equivalentCourseId || row.courseId) === item.courseId)
          || waivers.some((row) => row.studentId === student.id && row.status === 'approved' && row.courseId === item.courseId)).length,
        changingMajor: inProgram.filter((student) => changing.has(student.id)).length,
        requirementsDropped: operation === 'drop' ? inProgram.length : 0,
        requirementsRecredited: operation === 'recredit' ? alreadyCompleted : 0,
      }
    },
    revision: (id) => (revision(id) ? { ...revision(id) } : null),
    /** The catalog release an impact figure is measured against: the latest published one. */
    catalogRelease: () => catalogReleases.find((item) => item.status === 'published') || null,
    /** One revision's impact for the committee: counts only, banded when small, with the release and assumptions. */
    impactReport(revisionId, rules = DEFAULT_REVIEW_RULES) {
      const item = revision(revisionId)
      if (!item) return null
      return impactReport({ revision: item, impact: this.impact(revisionId), release: this.catalogRelease(), rules })
    },
    /** Every open revision with the body that would review it under these rules. */
    reviewQueue(rules = DEFAULT_REVIEW_RULES) {
      return curriculumRevisions.filter((item) => item.status !== 'approved').map((item) => {
        const report = this.impactReport(item.id, rules)
        return { id: item.id, majorName: item.majorName, change: item.change, status: item.status, newlyRequired: report.shown.newlyRequired, reviewer: report.approval.approverRole }
      })
    },
  })
}

/**
 * Read handlers for the platform. Both units are aggregate: a program's
 * requirements and, when asked, one revision's impact as counts only.
 */
export const createProgramsReadHandlers = (service = createProgramsService()) => Object.freeze({
  'highered.programs.program-details': ({ query = {} }) => {
    const majorName = typeof query.major === 'string' ? query.major : ''
    const plan = majorName ? service.plan(majorName) : null
    if (!plan || plan.core.length === 0) return { found: false, message: 'No program with that name.' }
    return { found: true, majorName, core: plan.core, electives: plan.electives, openRevisions: service.revisions().filter((item) => item.majorName === majorName && item.status !== 'approved').length }
  },
  'highered.programs.curriculum-map': ({ query = {} }) => {
    if (typeof query.revisionId === 'string' && query.revisionId) {
      const report = service.impactReport(query.revisionId)
      return report ? { found: true, ...report } : { found: false, message: 'No curriculum revision with that id.' }
    }
    return { found: true, revisions: service.reviewQueue() }
  },
})

export const programsPackage = Object.freeze({
  name: '@highered/programs',
  scope: 'institution',
  title: 'Programs',
  summary: 'curriculum revisions, degree plans and revision impact on students.',
  policies: ['Read-only over the synthetic dataset; projections omit what a role is not entitled to see.'],
})

export default programsPackage
