import test from 'node:test'
import assert from 'node:assert/strict'
import { validateWorkflowDefinition, workflowPathProblems } from './workflow.js'
const definition = () => ({ schemaVersion: 'v1', id: 'wf-1', title: 'A workflow', graph: { nodes: [{ id: 'start', label: 'Start', kind: 'start' }, { id: 'review', label: 'Approve', kind: 'approval' }, { id: 'end', label: 'End', kind: 'end' }], edges: [{ id: 'a', source: 'start', target: 'review' }, { id: 'b', source: 'review', target: 'end' }] }, policies: [{ kind: 'approval-gate', nodeId: 'review' }], repositoryElements: [], inputPrompts: [] })
test('workflow contract rejects malformed, oversized, cyclic, unknown-unit and executable payloads', () => {
  assert.deepEqual(validateWorkflowDefinition(definition()), [])
  for (const value of [null, [], { ...definition(), execute: 'https://example.test' }, { ...definition(), title: 'x'.repeat(161) }]) assert.ok(validateWorkflowDefinition(value).length)
  const cycle = definition(); cycle.graph.edges.push({ id: 'cycle', source: 'review', target: 'start' }); assert.match(validateWorkflowDefinition(cycle).join(' '), /cycle/)
  const unit = definition(); unit.graph.nodes[1] = { id: 'review', label: 'Action', kind: 'action', elementId: 'unknown' }; assert.match(validateWorkflowDefinition(unit, { workUnitIds: ['known'] }).join(' '), /unknown work unit/)
  const payload = definition(); payload.graph.nodes[0].url = 'https://example.test'; assert.ok(validateWorkflowDefinition(payload).length)
  const huge = definition(); huge.graph.nodes = Array.from({ length: 41 }, (_, n) => ({ id: `n${n}`, label: 'Step', kind: 'task' })); assert.ok(validateWorkflowDefinition(huge).length)
})
test('incomplete draft paths cannot pass the complete-path review check', () => {
  assert.deepEqual(workflowPathProblems(definition()), [])
  const draft = definition(); draft.graph.nodes.push({ id: 'unreachable', label: 'Disconnected', kind: 'task' })
  assert.deepEqual(validateWorkflowDefinition(draft), [])
  assert.ok(workflowPathProblems(draft).length)
})
