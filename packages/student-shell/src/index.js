import {
  STUDENT_LIFECYCLE_CONTRACT,
  STUDENT_LIFECYCLE_STATE_MODEL,
} from '../../../src/contracts/student-lifecycle.js'

export const studentShellModel = {
  name: '@highered/student-shell',
  scope: 'student',
  title: 'Student shell',
  summary: 'Shell-level orchestration for the student experience across admission, enrollment, academics, records, and support.',
  navigation: ['home', 'application', 'admissions', 'aid', 'registration', 'records', 'support'],
  lifecycleContract: STUDENT_LIFECYCLE_CONTRACT,
  lifecycleModel: STUDENT_LIFECYCLE_STATE_MODEL,
  shellStages: ['application', 'admissions', 'aid', 'registration', 'records', 'support'],
  principles: [
    'Keep the UI informational and low-friction while operational work happens in domain modules.',
    'Show only the next required action when there is student attention needed.',
    'Differentiate lifecycle stage, hold status, and exception status so handoff points are clear.',
  ],
}

export default studentShellModel
