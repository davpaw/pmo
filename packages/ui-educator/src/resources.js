import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'

// What the composed Educator reads from the server (steps 8.81.7 to 8.81.11). The class list and each class's grades come
// from records reads that answer only for the signed-in instructor's own classes.
const unit = (key) => GW_MCP_WORK_UNIT_REGISTRY.find((item) => item.id === `highered.records.${key}`)
export const classes = { id: 'educator-classes', label: unit('class-roster').label, path: unit('class-roster').api.path }
export const grades = { id: 'educator-grades', label: unit('class-grades').label, path: unit('class-grades').api.path }
export const requests = { id: 'educator-requests', label: 'Grade requests', path: '/v1/platform/proposals' }
export const quiet = (resource) => ({ ...resource, quiet: true })
export const FINALIZE = unit('grade-finalization').api.path
export const UNLOCK = unit('grade-unlock').api.path
export const GRADE_UNITS = Object.freeze([unit('grade-finalization').id, unit('grade-unlock').id])
export const CLASS_ID = /^[a-z0-9-]{1,40}$/
export const ASSIGNMENT_ID = /^[a-z0-9-]{1,40}$/
export const COURSE = 'course'
const base = '/v1/platform/educator'
export const gradesPath = (classId, assignmentId) => `${grades.path}?classId=${classId}${assignmentId && assignmentId !== COURSE ? `&assignmentId=${assignmentId}` : ''}`
export const WRITE_PATHS = Object.freeze({
  grades: (classId) => `${base}/grades/${classId}`,
  assignments: (classId) => `${base}/grades/${classId}/assignments`,
  export: (classId) => `${base}/grades/${classId}/export`,
  lmsFile: (classId) => `${base}/lms/${classId}/file`,
  lmsApi: (classId) => `${base}/lms/${classId}/api`,
  lmsConfirm: (classId) => `${base}/lms/${classId}/confirm`,
})
export const WRITE_PATTERN = /^\/v1\/platform\/educator\/(?:grades\/[a-z0-9-]{1,40}(?:\/assignments|\/export)?|lms\/[a-z0-9-]{1,40}\/(?:file|api|confirm))$/
export const GRADES_READ_PATTERN = /^\/v1\/records\/class-grades\?classId=[a-z0-9-]{1,40}(?:&assignmentId=[a-z0-9-]{1,40})?$/
