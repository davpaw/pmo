import test from 'node:test'
import assert from 'node:assert/strict'
import { buildRoleDecisionWorkflow, canCompleteDecisionStep, normalizeDecisionWorkflowState } from './decision-workflow.js'

test('decision workflow is sequential, reviewable, and bounded to the role steps', () => {
  const roleId = 'student-success'
  const tampered = normalizeDecisionWorkflowState(roleId, { openIndex: 9, completedIds: ['student-success:step-2', 'unknown'] })
  assert.deepEqual(tampered, { openIndex: 2, completedIds: [] })
  assert.equal(canCompleteDecisionStep(roleId, tampered, 0), true)
  assert.equal(canCompleteDecisionStep(roleId, tampered, 1), false)

  const workflow = buildRoleDecisionWorkflow(roleId, { completedIds: ['student-success:step-1'], openIndex: 1 })
  assert.equal(workflow.completeCount, 1)
  assert.equal(workflow.steps[0].status, 'Complete')
  assert.equal(workflow.steps[1].status, 'Ready for review')
  assert.equal(workflow.steps[2].status, 'Waiting on prior decision')
  assert.match(workflow.activeStep.service, /^highered\./)
})

test('null, arrays, scalars and malformed role fields reset to a safe workflow', () => {
  for (const state of [null, [], true, 7, 'state', { completedIds: null, openIndex: {} }, { completedIds: {}, openIndex: [] }, { openIndex: { toString: null } }]) {
    assert.deepEqual(normalizeDecisionWorkflowState('student-success', state), { openIndex: 0, completedIds: [] })
    assert.equal(buildRoleDecisionWorkflow('student-success', state).activeStep.index, 0)
  }
})
