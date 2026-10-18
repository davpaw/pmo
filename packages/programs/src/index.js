import { createServiceFacade, defaultDataset, planFor } from '@highered/synthetic-data'

export const WORKSPACE_ID = 'programs'
const FAILED_OR_WITHDRAWN = new Set(['F', 'W'])

export const createProgramsService = (dataset = defaultDataset()) => {
  const base = createServiceFacade(WORKSPACE_ID, dataset)
  const { curriculumRevisions, students, transcripts } = base.tables
  const revision = (id) => curriculumRevisions.find((item) => item.id === id) || null
  return Object.freeze({
    ...base,
    revisions: ({ status } = {}) => curriculumRevisions.filter((item) => !status || item.status === status).map((item) => ({ ...item })),
    plan: (majorName) => {
      const { core, electives } = planFor(majorName)
      return { majorName, core: core.map((course) => course.id), electives: electives.length }
    },
    /** Counts how many enrolled students in the major would newly need the revision's course. Counts only; no student list. */
    impact: (revisionId) => {
      const item = revision(revisionId)
      if (!item) return null
      const completed = new Set(transcripts.filter((row) => row.courseId === item.courseId && !FAILED_OR_WITHDRAWN.has(row.grade)).map((row) => row.studentId))
      const inProgram = students.filter((student) => student.major === item.majorName)
      const alreadyCompleted = inProgram.filter((student) => completed.has(student.id)).length
      return { revisionId, majorName: item.majorName, courseId: item.courseId, students: inProgram.length, alreadyCompleted, newlyRequired: inProgram.length - alreadyCompleted }
    },
  })
}
