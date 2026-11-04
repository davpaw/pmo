import { STUDENT_LIFECYCLE_STATE_MODEL } from '../../../src/contracts/student-lifecycle.js'

export * from './service.js'
export * from './published.js'
export * from './actions.js'

export const studentAcademicsModule = {
  name: '@highered/student-academics',
  scope: 'student',
  title: 'Student academics',
  summary: 'Tracks course progress, degree planning, advising, and academic readiness during active enrollment.',
  lifecycleModel: STUDENT_LIFECYCLE_STATE_MODEL,
  activeWhen: ['enrolled', 'registered', 'active_student'],
  focusAreas: ['degree_path', 'course_plan', 'advisor_check_in', 'completion_readiness'],
}

export default studentAcademicsModule
