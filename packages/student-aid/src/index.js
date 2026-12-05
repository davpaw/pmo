import { STUDENT_LIFECYCLE_STATE_MODEL } from '../../../src/contracts/student-lifecycle.js'

export const studentAidModule = {
  name: '@highered/student-aid',
  scope: 'student',
  title: 'Student aid',
  summary: 'Financial aid and support status surfaced from an external aid integration, without mixing the student shell with finance operations logic.',
  lifecycleModel: STUDENT_LIFECYCLE_STATE_MODEL,
  activeWhen: ['applicant', 'admitted', 'enrolled', 'registered', 'active_student'],
  focusAreas: ['aid_status', 'document_requirement', 'award_review', 'hold_resolution'],
  integration: {
    source: 'aid-eligibility',
    contract: 'student_aid_status',
    sync: 'status_view_only',
  },
  policies: [
    'Aid status should come from the integration contract and not be duplicated as local business logic.',
    'A pending or blocked aid state can affect next-step guidance without changing the core student lifecycle stage.',
  ],
}

export default studentAidModule

export * from './service.js'

export { AID_PUBLISHED_ENTITIES, aidMoneyExceptions, aidTablesFromPublished, aidVerificationsFromPublished, aidYearOf, awardKindOf, createStudentAidReadHandlersFromPublished } from './published.js'
export * from './actions.js'
export * from './events.js'

export { createAidLifecycleOwner } from './lifecycle.js'
