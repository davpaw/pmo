import { STUDENT_LIFECYCLE_STATE_MODEL } from '../../../src/contracts/student-lifecycle.js'

export * from './continuing-education-registration.js'
export * from './service.js'
export * from './published.js'
export * from './campus-time-zone.js'
export * from './registration-calendar.js'

export const studentRegistrationModule = {
  name: '@highered/student-registration',
  scope: 'student',
  title: 'Student registration',
  summary: 'Manages schedule submission, waitlist review, registration holds, and the enrollment-to-registration handoff.',
  lifecycleModel: STUDENT_LIFECYCLE_STATE_MODEL,
  activeWhen: ['prospect', 'applicant', 'enrolled', 'registered'],
  focusAreas: ['schedule_submission', 'fallback_plan', 'hold_resolution', 'waitlist_review', 'continuing_education_registration'],
  workflow: {
    label: 'Registration workflow',
    stages: [
      'readiness_check',
      'schedule_review',
      'waitlist_decision',
      'submit_registration',
      'confirmation'
    ],
    readinessRequirements: [
      'Student has completed matriculation or is otherwise eligible for term registration.',
      'All blocking holds or required account checks have been cleared or formally reviewed.',
      'At least one acceptable plan exists for the preferred term and schedule constraints.'
    ],
    fallbackPaths: [
      'Alternate schedule review when the preferred plan is full or conflicts with constraints.',
      'Waitlist action if the student is eligible and the seat can be requested.',
      'Exception review when a hold, prerequisite, or policy-based blocker requires staff approval.'
    ],
    owner: 'Registrar',
    handoffFrom: 'Enrollment',
    handoffTo: 'Active student',
  },
  policies: [
    'Registration should only begin after the student has moved through the matriculation and readiness checks.',
    'Holds, waitlists, and override decisions must stay visible so the student can understand the next action and owner.',
    'The student-facing flow should present a preferred schedule and a fallback path rather than a single ambiguous submission step.',
    'Continuing-education seat holds and confirmations are inventory transactions owned by Registration; catalog availability is a read model, not the booking authority.'
  ],
}

export default studentRegistrationModule
export * from './actions.js'

export { createRegistrationLifecycleOwner } from './lifecycle.js'
