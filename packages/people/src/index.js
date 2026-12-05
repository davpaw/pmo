import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'
import { resolveDutyMatrix } from '../../../src/contracts/services-policies.js'

export const WORKSPACE_ID = 'people'

export const createPeopleService = (dataset = defaultDataset(), { dutyMatrix } = {}) => {
  const rules = resolveDutyMatrix(dutyMatrix)
  const base = createServiceFacade(WORKSPACE_ID, dataset)
  const { roleAssignments, advisorRelationships } = base.tables
  return Object.freeze({
    ...base,
    dutyMatrix: rules,
    assignments: ({ role, status, staffId } = {}) => roleAssignments
      .filter((item) => (!role || item.role === role) && (!status || item.status === status) && (!staffId || item.staffId === staffId))
      .map((item) => ({ ...item })),
    pendingApprovals: () => roleAssignments.filter((item) => item.status === 'pending-approval').map((item) => ({ ...item })),
    /** Interim advisor relationships that lapse on or before `before` (an ISO date). */
    expiringAdvisorRelationships: (before) => advisorRelationships.filter((item) => item.status === 'active' && item.expiresAt <= before).map((item) => ({ ...item })),
    /** Role combinations that should not sit with one person; empty means no conflicts. */
    separationConflicts: () => base.tables.staff.filter((member) => rules.some((pair) => pair.every((role) => roleAssignments.some((item) => item.staffId === member.id && item.role === role)))).map((member) => member.id),
  })
}

export * from './service.js'
export * from './published.js'

export const peoplePackage = Object.freeze({
  name: '@highered/people',
  scope: 'institution',
  title: 'People and access',
  summary: 'role assignments, pending approvals and temporary advisor relationships.',
  policies: ['Read-only over the synthetic dataset; projections omit what a role is not entitled to see.'],
})

export default peoplePackage
export * from './events.js'
export * from './decisions.js'

export * from './actions.js'
