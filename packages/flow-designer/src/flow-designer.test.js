import test from 'node:test'
import assert from 'node:assert/strict'
import { advanceFlowDesignerSimulation, assembleFlowElementsFromText, createFlowDesignerSimulation, createFlowDesignerWorkspace } from './flow-designer.js'

const workspace = createFlowDesignerWorkspace({
  id: 'decision-test', title: 'Decision test',
  nodes: [{ id: 'input', label: 'Read input' }, { id: 'decision', label: 'Check policy' }, { id: 'yes', label: 'Pass' }, { id: 'no', label: 'Review' }],
  edges: [
    { id: 'input-decision', source: 'input', target: 'decision', label: 'then' },
    { id: 'decision-yes', source: 'decision', target: 'yes', label: 'YES' },
    { id: 'decision-no', source: 'decision', target: 'no', label: 'NO' },
  ],
  repositoryElements: [{ logical_id: 'policy-check', name: 'Check policy', execution_type: 'decision' }],
}).workspace

test('Flow Designer assembles reusable elements from text and steps a selected decision branch', () => {
  assert.deepEqual(assembleFlowElementsFromText({ description: 'Use the decision check policy', repositoryElements: workspace.repositoryElements }).elementIds, ['policy-check'])
  let simulation = createFlowDesignerSimulation({ workspace, scenario: { expected: 'pass' } }).simulation
  simulation = advanceFlowDesignerSimulation({ workspace, simulation }).simulation
  simulation = advanceFlowDesignerSimulation({ workspace, simulation, evaluateNode: ({ node }) => node.id === 'decision' ? { branch: 'YES', explanation: 'policy is met' } : {} }).simulation
  simulation = advanceFlowDesignerSimulation({ workspace, simulation }).simulation
  assert.deepEqual(simulation.visitedNodeIds, ['input', 'decision', 'yes'])
  assert.equal(simulation.state, 'complete')
})
