import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildFixedScheduleWorkflowDraft,
  recordSchedulerFlowStored,
  recordSchedulerTaskCreated,
} from './scheduler-workflows.js'

const assignment = {
  id: 'fixed-assignment-student-1-template-1-2026-fall-1',
  studentId: 'student-1',
  templateId: 'template-1',
  templateVersion: 1,
  termId: '2026-fall',
  status: 'assigned_for_review',
  courseSections: [{ courseId: 'NUR-301', sectionId: 'NUR-301-12', credits: 3 }],
}
const registrationWindow = { availableFrom: '2026-08-01T00:00:00Z', availableUntil: '2026-08-31T23:59:59Z' }

test('creates an exact Scheduler task-plus-flow draft for a fixed schedule assignment', () => {
  const draft = buildFixedScheduleWorkflowDraft({ assignment, registrationWindow, higherEdApiBaseUrl: 'https://highered.example' })
  assert.deepEqual(draft.errors, [])
  assert.equal(draft.taskCreate.status, 'draft')
  assert.equal(draft.taskCreate.execution_type, 'api')
  assert.equal(draft.taskCreate.security_level, 'elevated')
  assert.deepEqual(draft.storagePlan.map((request) => `${request.method} ${request.path}`), ['POST /api/tasks', 'PUT /api/tasks/{scheduler_task_id}/flow'])
  assert.deepEqual(draft.flowGraph.steps.map((step) => step.execution_type), ['api', 'decision', 'api', 'api', 'api'])
  assert.equal(draft.workflowRecord.state, 'draft_stored')
  assert.equal(draft.workflowRecord.scheduler.taskId, null)
})

test('stores Scheduler IDs in the Catalog audit record only after each confirmed write', () => {
  const draft = buildFixedScheduleWorkflowDraft({ assignment, registrationWindow })
  const taskCreated = recordSchedulerTaskCreated(draft.workflowRecord, { id: 'scheduler-task-14', status: 'draft' }, '2026-08-01T01:00:00Z')
  const flowStored = recordSchedulerFlowStored(taskCreated.workflowRecord, '2026-08-01T01:01:00Z')
  assert.equal(taskCreated.workflowRecord.state, 'task_created')
  assert.equal(flowStored.workflowRecord.state, 'flow_stored')
  assert.equal(flowStored.workflowRecord.scheduler.taskId, 'scheduler-task-14')
})

test('refuses an incomplete assignment or invalid Scheduler window before any storage payload exists', () => {
  const draft = buildFixedScheduleWorkflowDraft({ assignment: { ...assignment, status: 'registration_validated' }, registrationWindow: { availableFrom: '2026-09-01T00:00:00Z', availableUntil: '2026-08-01T00:00:00Z' } })
  assert.equal(draft.workflowRecord, null)
  assert.deepEqual(draft.storagePlan, [])
  assert.ok(draft.errors.includes('assignment must be assigned_for_review'))
  assert.ok(draft.errors.includes('registrationWindow.availableUntil must be after availableFrom'))
})
