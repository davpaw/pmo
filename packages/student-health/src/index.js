import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'

export const WORKSPACE_ID = 'student-health'

// Status only. Intake content, diagnoses and visit reasons are never held here.
const status = (row) => ({ studentId: row.studentId, intakeStatus: row.intakeStatus, immunizationCleared: row.immunizationCleared, routedTo: row.routedTo })

export const createStudentHealthService = (dataset = defaultDataset()) => {
  const base = createServiceFacade(WORKSPACE_ID, dataset)
  const { healthIntakes } = base.tables
  return Object.freeze({
    ...base,
    status: (studentId) => {
      const row = healthIntakes.find((item) => item.studentId === studentId)
      return row ? status(row) : null
    },
    /** Counts by intake status, without names or ids. */
    summary: () => {
      const byStatus = {}
      for (const row of healthIntakes) byStatus[row.intakeStatus] = (byStatus[row.intakeStatus] || 0) + 1
      return { byStatus, immunizationOpen: healthIntakes.filter((row) => !row.immunizationCleared).length }
    },
    /** Student ids whose intake is overdue, for staff outreach that already holds access to the roster. */
    overdue: () => healthIntakes.filter((row) => row.intakeStatus === 'overdue').map(status),
  })
}

export * from './handlers.js'
