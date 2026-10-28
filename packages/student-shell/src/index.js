import {
  STUDENT_LIFECYCLE_CONTRACT,
  STUDENT_LIFECYCLE_STATE_MODEL,
} from '../../../src/contracts/student-lifecycle.js'

export const studentShellModule = {
  name: '@highered/student-shell',
  scope: 'student',
  title: 'Student shell',
  summary: 'Shell-level orchestration for the student experience across admission, enrollment, academics, records, and support.',
  // 'home' plus the six domain stages; shellStages used to restate the tail of
  // this list, which meant two places to update.
  navigation: ['home', 'application', 'admissions', 'aid', 'registration', 'records', 'support'],
  lifecycleContract: STUDENT_LIFECYCLE_CONTRACT,
  lifecycleModel: STUDENT_LIFECYCLE_STATE_MODEL,
  policies: [
    'Keep the UI informational and low-friction while operational work happens in domain modules.',
    'Show only the next required action when there is student attention needed.',
    'Differentiate lifecycle stage, hold status, and exception status so handoff points are clear.',
  ],
}

/** The domain stages, i.e. navigation without the home route. */
export const shellStages = studentShellModule.navigation.filter((entry) => entry !== 'home')

/** @deprecated use studentShellModule */
export const studentShellModel = studentShellModule

export default studentShellModule

export { createStudentWorkspaceVisitObserver } from './workspace-visits.js'
