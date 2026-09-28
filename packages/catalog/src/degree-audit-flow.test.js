import test from 'node:test'
import assert from 'node:assert/strict'
import { createAcademicPlan } from './program-requirements.js'
import { createAuditRuleTemplate } from './tiered-audit.js'
import {
  buildDegreeAuditFlowDesign,
  buildDegreeAuditPlaybackPath,
  buildDegreeAuditSchedulerDesignerDraft,
  createDegreeAuditFlowSimulation,
  createDegreeAuditFlowDesignerHost,
  summarizeDegreeAuditFlow,
  traceDegreeAuditTranscript,
  advanceDegreeAuditFlowSimulation,
  validateDegreeAuditFlowDesign,
} from './degree-audit-flow.js'

const academicPlan = createAcademicPlan({
  id: 'core', title: 'Core requirements', type: 'certificate', programId: 'CORE', catalogReleaseId: 'fall-2026',
  counters: [{ id: 'science', label: 'Science', scope: { creditTypes: ['science'] } }, { id: 'liberal_arts', label: 'Liberal Arts', scope: { fulfills: ['liberal_arts'] } }],
  requirements: [{ id: 'science-credit', label: 'Science credit', type: 'rule', rule: { type: 'counter_minimum', counterId: 'science', metric: 'credits', minimum: 3 } }],
})

test('Degree Audit compiles to a Flow Designer graph and validates its paths', () => {
  const result = buildDegreeAuditFlowDesign({
    academicPlan,
    ruleTemplates: [createAuditRuleTemplate({ id: 'overall-gpa', title: 'Overall GPA', tier: 'institution', scope: { kind: 'institution' }, rules: [{ type: 'metric_minimum', metricId: 'gpa', value: 2 }] })],
  })
  assert.deepEqual(result.errors, [])
  assert.deepEqual(validateDegreeAuditFlowDesign(result.flow), [])
  assert.ok(result.flow.nodes.some((item) => item.config?.counterId === 'science'))
  assert.ok(result.flow.nodes.some((item) => item.config?.templateId === 'overall-gpa'))
})

test('Flow preview steps every transcript entry through its counter decisions', () => {
  const flow = buildDegreeAuditFlowDesign({ academicPlan }).flow
  const preview = traceDegreeAuditTranscript({
    flow,
    catalogCourses: [{ id: 'BIO-101', creditType: 'science' }, { id: 'ART-101', fulfills: ['liberal_arts'] }],
    attempts: [{ courseId: 'BIO-101', credits: 3, grade: 'B', status: 'completed' }, { courseId: 'ART-101', credits: 3, grade: 'A', status: 'completed' }],
  })
  assert.equal(preview.traces[0].routes.find((route) => route.counterId === 'science').branch, 'included')
  assert.equal(preview.traces[1].routes.find((route) => route.counterId === 'liberal_arts').branch, 'included')
  const host = createDegreeAuditFlowDesignerHost(flow)
  assert.deepEqual(host.validate(), [])
  assert.deepEqual(host.excludedActions, ['write_transcript', 'award_credential', 'change_aid_eligibility'])
  assert.equal(host.summarize().isReady, true)
})

test('Flow Designer metadata keeps audit playback read-only and graph-derived', () => {
  const flow = buildDegreeAuditFlowDesign({ academicPlan }).flow
  const preview = traceDegreeAuditTranscript({
    flow,
    catalogCourses: [{ id: 'BIO-101', creditType: 'science' }],
    attempts: [{ courseId: 'BIO-101', credits: 3, grade: 'B', status: 'completed' }],
  })
  const summary = summarizeDegreeAuditFlow(flow)
  const playback = buildDegreeAuditPlaybackPath({ flow, trace: preview.traces[0] })
  assert.equal(summary.nodeCount, flow.nodes.length)
  assert.equal(summary.edgeCount, flow.edges.length)
  assert.equal(summary.entryNodes[0].id, 'transcript-entry')
  assert.deepEqual(playback.errors, [])
  assert.deepEqual(playback.nodeIds, preview.traces[0].nodePath)
})

test('graph validation rejects a disconnected evaluation node', () => {
  const flow = buildDegreeAuditFlowDesign({ academicPlan }).flow
  flow.edges = flow.edges.filter((item) => item.target !== 'counter-science')
  assert.ok(validateDegreeAuditFlowDesign(flow).some((error) => error.includes('node is disconnected: counter-science')))
})

test('Degree Audit exports a read-only Scheduler WorkflowTaskBuilder draft with reusable policy elements', () => {
  const flow = buildDegreeAuditFlowDesign({ academicPlan }).flow
  const result = buildDegreeAuditSchedulerDesignerDraft({
    flow,
    owner: 'catalog-dean',
    availableFrom: '2026-09-01T00:00:00Z',
    availableUntil: '2026-12-31T00:00:00Z',
  })
  assert.deepEqual(result.errors, [])
  assert.equal(result.draft.readOnly, true)
  assert.equal(result.draft.repositoryElements.length, flow.nodes.length)
  assert.equal(result.draft.flowGraph.connections.length, flow.edges.length)
  assert.equal(result.draft.taskCreate.status, 'draft')
  assert.ok(result.draft.inputPrompts.some((item) => item.name === 'locked_ruleset_id'))
  assert.ok(result.draft.excludedActions.includes('activate_scheduler_task'))
  assert.deepEqual(result.draft.flowGraph.steps.find((item) => item.id === 'catalog-context').execution_type, 'mapper')
  assert.equal(typeof result.draft.repositoryElements[0].config_template.policy_json, 'string')
})

test('Degree Audit transcript previews use the shared Flow Designer simulation service', () => {
  const flow = buildDegreeAuditFlowDesign({ academicPlan }).flow
  const trace = traceDegreeAuditTranscript({ flow, catalogCourses: [{ id: 'BIO-101', creditType: 'science' }], attempts: [{ courseId: 'BIO-101', credits: 3, grade: 'B', status: 'completed' }] }).traces[0]
  const started = createDegreeAuditFlowSimulation({ flow, trace })
  assert.deepEqual(started.errors, [])
  let simulation = started.simulation
  while (simulation.state !== 'complete') simulation = advanceDegreeAuditFlowSimulation({ workspace: started.workspace, simulation, trace }).simulation
  assert.equal(simulation.outcomes['counter-science'].branch, 'included')
  assert.equal(simulation.visitedNodeIds.at(-1), 'audit-outcome')
})
