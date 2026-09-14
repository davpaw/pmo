/**
 * Scheduler-compatible workflow drafts for fixed-schedule assignments.
 *
 * These payloads intentionally match the separate Scheduler project's
 * `ScheduledTaskCreate` and `FlowGraphUpdate` schemas. Catalog stores the
 * handoff/audit record; Scheduler persists the task, its graph, and execution
 * history after the two requests in `storagePlan` are completed.
 */
import { CATALOG_ADMIN_ROLE } from './roles.js'

export const SCHEDULER_WORKFLOW_STORAGE_STATES = Object.freeze([
  'draft_stored', 'task_created', 'flow_stored', 'failed',
])

const toDate = (value) => value ? new Date(value) : null
const validDate = (value) => value instanceof Date && !Number.isNaN(value.valueOf())
const slug = (value = '') => String(value).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const endpoint = (baseUrl = '', path = '') => `${String(baseUrl).replace(/\/$/, '')}${path}` || path

const workflowEndpoints = (higherEdApiBaseUrl = '') => ({
  validate: endpoint(higherEdApiBaseUrl, '/api/registration/fixed-schedules/validate'),
  submit: endpoint(higherEdApiBaseUrl, '/api/registration/fixed-schedules/submit'),
  exception: endpoint(higherEdApiBaseUrl, '/api/registration/fixed-schedules/exception'),
  notify: endpoint(higherEdApiBaseUrl, '/api/notifications/fixed-schedule-status'),
})

export const validateFixedScheduleWorkflowInput = ({ assignment, registrationWindow = {} } = {}) => {
  const errors = []
  if (!assignment?.id) errors.push('assignment.id is required')
  if (assignment?.status !== 'assigned_for_review') errors.push('assignment must be assigned_for_review')
  if (!assignment?.studentId) errors.push('assignment.studentId is required')
  if (!assignment?.templateId || !assignment?.templateVersion) errors.push('assignment template reference is required')
  if (!Array.isArray(assignment?.courseSections) || !assignment.courseSections.length) errors.push('assignment needs fixed course sections')
  const availableFrom = toDate(registrationWindow.availableFrom)
  const availableUntil = toDate(registrationWindow.availableUntil)
  if (!validDate(availableFrom)) errors.push('registrationWindow.availableFrom is required')
  if (!validDate(availableUntil)) errors.push('registrationWindow.availableUntil is required')
  if (validDate(availableFrom) && validDate(availableUntil) && availableUntil <= availableFrom) {
    errors.push('registrationWindow.availableUntil must be after availableFrom')
  }
  return errors
}

/** Build the exact two Scheduler writes: create task, then replace graph. */
export const buildFixedScheduleWorkflowDraft = ({
  assignment,
  registrationWindow,
  createdBy = CATALOG_ADMIN_ROLE,
  createdAt = new Date().toISOString(),
  higherEdApiBaseUrl = '',
} = {}) => {
  const errors = validateFixedScheduleWorkflowInput({ assignment, registrationWindow })
  if (errors.length) return { workflowRecord: null, taskCreate: null, flowGraph: null, storagePlan: [], errors }

  const links = workflowEndpoints(higherEdApiBaseUrl)
  const taskReference = `fixed-schedule-${slug(assignment.id)}`
  const baseBody = {
    assignment_id: assignment.id,
    student_id: assignment.studentId,
    template_id: assignment.templateId,
    template_version: assignment.templateVersion,
    term_id: assignment.termId,
    course_sections: assignment.courseSections,
  }
  const steps = [
    {
      id: 'validate-assignment', name: 'Validate fixed schedule assignment', execution_type: 'api', order_index: 0, position_x: 80, position_y: 180,
      config: { url: links.validate, method: 'POST', body: baseBody },
    },
    {
      id: 'registration-decision', name: 'Registration decision', execution_type: 'decision', order_index: 1, position_x: 340, position_y: 180,
      config: { decision_mode: 'or', decision_conditions: ['registration_valid == true', 'registration_status == "validated"'] },
    },
    {
      id: 'submit-registration', name: 'Submit validated schedule', execution_type: 'api', order_index: 2, position_x: 620, position_y: 80,
      config: { url: links.submit, method: 'POST', body: { ...baseBody, registration_source: 'fixed_schedule_workflow' } },
    },
    {
      id: 'route-exception', name: 'Route registrar exception', execution_type: 'api', order_index: 3, position_x: 620, position_y: 280,
      config: { url: links.exception, method: 'POST', body: { ...baseBody, reason: 'fixed_schedule_validation_failed' } },
    },
    {
      id: 'notify-status', name: 'Notify student of outcome', execution_type: 'api', order_index: 4, position_x: 900, position_y: 180,
      config: { url: links.notify, method: 'POST', body: { assignment_id: assignment.id, student_id: assignment.studentId, channel_preference: 'student_default' } },
    },
  ]
  const flowGraph = {
    steps,
    connections: [
      { id: 'validate-to-decision', source_step_id: 'validate-assignment', target_step_id: 'registration-decision', label: 'then' },
      { id: 'decision-to-submit', source_step_id: 'registration-decision', target_step_id: 'submit-registration', label: 'YES' },
      { id: 'decision-to-exception', source_step_id: 'registration-decision', target_step_id: 'route-exception', label: 'NO' },
      { id: 'submit-to-notify', source_step_id: 'submit-registration', target_step_id: 'notify-status', label: 'then' },
      { id: 'exception-to-notify', source_step_id: 'route-exception', target_step_id: 'notify-status', label: 'then' },
    ],
  }
  const taskCreate = {
    name: `Fixed schedule review · ${assignment.termId}`,
    description: `Validate, submit, or route the fixed schedule assigned from template ${assignment.templateId}.`,
    owner: createdBy,
    security_level: 'elevated',
    status: 'draft',
    execution_type: 'api',
    available_from: new Date(registrationWindow.availableFrom).toISOString(),
    available_until: new Date(registrationWindow.availableUntil).toISOString(),
    steps: [],
  }
  const idempotencyKey = `${assignment.id}:v${assignment.templateVersion}:scheduler-workflow`
  const workflowRecord = {
    id: `workflow-${taskReference}`,
    schemaVersion: '2026-09-13.fixed-schedule-workflow.v1',
    assignmentId: assignment.id,
    studentId: assignment.studentId,
    termId: assignment.termId,
    idempotencyKey,
    state: 'draft_stored',
    createdBy,
    createdAt,
    scheduler: { taskId: null, taskStatus: 'draft', flowStoredAt: null },
    taskCreate,
    flowGraph,
  }
  const storagePlan = [
    { operation: 'create_task', method: 'POST', path: '/api/tasks', body: taskCreate },
    { operation: 'replace_flow', method: 'PUT', path: '/api/tasks/{scheduler_task_id}/flow', body: flowGraph },
  ]
  return { workflowRecord, taskCreate, flowGraph, storagePlan, errors: [] }
}

/** Update Catalog's handoff record only after Scheduler confirms task creation. */
export const recordSchedulerTaskCreated = (workflowRecord = {}, schedulerTask = {}, recordedAt = new Date().toISOString()) => {
  if (!workflowRecord.id || !schedulerTask.id) {
    return { workflowRecord: null, errors: ['workflowRecord.id and schedulerTask.id are required'] }
  }
  return {
    workflowRecord: {
      ...workflowRecord,
      state: 'task_created',
      scheduler: { ...workflowRecord.scheduler, taskId: schedulerTask.id, taskStatus: schedulerTask.status || 'draft', taskCreatedAt: recordedAt },
    },
    errors: [],
  }
}

/** Mark the handoff complete after Scheduler accepts `PUT /api/tasks/{id}/flow`. */
export const recordSchedulerFlowStored = (workflowRecord = {}, recordedAt = new Date().toISOString()) => {
  if (!workflowRecord.id || !workflowRecord.scheduler?.taskId) {
    return { workflowRecord: null, errors: ['a Scheduler task must exist before its flow can be stored'] }
  }
  return {
    workflowRecord: {
      ...workflowRecord,
      state: 'flow_stored',
      scheduler: { ...workflowRecord.scheduler, flowStoredAt: recordedAt },
    },
    errors: [],
  }
}
