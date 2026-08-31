import { STUDENT_LIFECYCLE_STATE_MODEL } from '../../../src/contracts/student-lifecycle.js'

export const studentRegistrationModule = {
  name: '@highered/student-registration',
  scope: 'student',
  title: 'Student registration',
  summary: 'Manages schedule submission, waitlist review, registration holds, and the enrollment-to-registration handoff.',
  lifecycleModel: STUDENT_LIFECYCLE_STATE_MODEL,
  activeWhen: ['enrolled', 'registered'],
  focusAreas: ['schedule_submission', 'fallback_plan', 'hold_resolution', 'waitlist_review'],
}

export default studentRegistrationModule
