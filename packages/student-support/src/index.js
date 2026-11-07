import { STUDENT_LIFECYCLE_STATE_MODEL } from '../../../src/contracts/student-lifecycle.js'

export const studentSupportModule = {
  name: '@highered/student-support',
  scope: 'student',
  title: 'Student support',
  summary: 'Advising, care, health, and case management workflows that operate as support handoffs from the lifecycle state model.',
  lifecycleModel: STUDENT_LIFECYCLE_STATE_MODEL,
  activeWhen: ['applicant', 'more_info_needed', 'admitted', 'waitlisted', 'enrolled', 'registered', 'active_student'],
  focusAreas: ['advising', 'care_referral', 'health_support', 'exception_review'],
  policies: [
    'Support actions should be conversational, calm, and explicit about what is happening next.',
    'Every handoff should preserve the original lifecycle stage, hold status, and any approved override or exception.',
  ],
}

export default studentSupportModule

export * from './service.js'
export * from './actions.js'
export * from './events.js'
export * from './decisions.js'
