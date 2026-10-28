import { recordModuleWorkspaceOpened } from '@highered/demo-state'

const STUDENT_WORKSPACES = Object.freeze({
  admissions: ['admissions', 'status.check'],
  enrollment: ['enrollment', 'status.check'],
  registration: ['student-registration', 'status.check'],
  academics: ['student-academics', 'question.answer'],
  records: ['student-records', 'status.check'],
  finances: ['finance-operations', 'status.check'],
  support: ['student-support', 'question.answer'],
  dorms: ['dorms', 'status.check'],
  'food-plans': ['food-plans', 'status.check'],
  'student-id': ['student-id', 'status.check'],
  parking: ['parking', 'status.check'],
  'student-health': ['student-health', 'status.check'],
})

/** Observe rendered, accessible student workspaces, rather than redraws or child tabs. */
export const createStudentWorkspaceVisitObserver = ({ record = recordModuleWorkspaceOpened } = {}) => {
  let previous = null
  return ({ route, actorId = '', accessible = true }) => {
    const [section, item] = String(route ?? '').replace(/^#\/?/, '').split('/')
    const workspace = section === 'student' && Object.hasOwn(STUDENT_WORKSPACES, item) ? STUDENT_WORKSPACES[item] : null
    if (!accessible || !workspace) { previous = null; return }
    const [moduleId, task] = workspace
    const identity = JSON.stringify([actorId, moduleId])
    if (identity === previous) return
    previous = identity
    try { record({ moduleId, task, actorId }) } catch { /* Metrics must not block the workspace. */ }
  }
}
