import { STUDENT_LIFECYCLE_STATE_MODEL } from '../../../src/contracts/student-lifecycle.js'

export * from './housing.js'
export * from './spatialmap.js'

export const dormsModule = {
  name: '@highered/dorms',
  scope: 'institution',
  title: 'Dorms and housing',
  summary: 'Published residence inventory, guided housing choices, and reviewable assignment handoffs.',
  lifecycleModel: STUDENT_LIFECYCLE_STATE_MODEL,
  activeWhen: ['admitted', 'enrolled', 'registered', 'active_student'],
  focusAreas: ['residence_inventory', 'housing_eligibility', 'guided_room_selection', 'housing_preferences', 'assignment_review', 'resident_support', 'spatial_plan_metadata'],
  policies: [
    'Housing options reveal only published availability and fit rationale; they do not disclose other residents or sensitive accommodation details.',
    'A student preference is a ranked request, not a reservation, assignment, charge, key issuance, or access entitlement.',
    'Every assignment proposal rechecks current availability and eligibility through the inventory owner before it becomes an institutional assignment.',
    'SpatialMap may render and edit reviewed room geometry and non-student room metadata, but Dorms remains authoritative for room identity, availability, eligibility, and assignment state.',
    'Housing rates, aid, billing, meal plans, access credentials, safety incidents, health records, and facilities work orders remain owned by their respective services.',
    'The student view asks one narrowing question before showing a minimal set of relevant residence choices.'
  ],
}

export default dormsModule
export * from './service.js'
export * from './actions.js'
export * from './events.js'
export * from './decisions.js'
