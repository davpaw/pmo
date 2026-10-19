import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'

export const WORKSPACE_ID = 'people'

export const createPeopleService = (dataset = defaultDataset()) => {
  const base = createServiceFacade(WORKSPACE_ID, dataset)
  const { roleAssignments, advisorRelationships } = base.tables
  return Object.freeze({
    ...base,
    assignments: ({ role, status, staffId } = {}) => roleAssignments
      .filter((item) => (!role || item.role === role) && (!status || item.status === status) && (!staffId || item.staffId === staffId))
      .map((item) => ({ ...item })),
    pendingApprovals: () => roleAssignments.filter((item) => item.status === 'pending-approval').map((item) => ({ ...item })),
    /** Interim advisor relationships that lapse on or before `before` (an ISO date). */
    expiringAdvisorRelationships: (before) => advisorRelationships.filter((item) => item.status === 'active' && item.expiresAt <= before).map((item) => ({ ...item })),
    /** Role combinations that should not sit with one person; empty means no conflicts. */
    separationConflicts: () => base.answer().data.conflicts,
  })
}

export * from './service.js'
