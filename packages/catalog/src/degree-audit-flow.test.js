import test from 'node:test'
import assert from 'node:assert/strict'
import { createAcademicPlan } from './program-requirements.js'
import { createAuditRuleTemplate } from './tiered-audit.js'
import {
  buildDegreeAuditFlowDesign,
  createDegreeAuditFlowDesignerHost,
  traceDegreeAuditTranscript,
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
})

test('graph validation rejects a disconnected evaluation node', () => {
  const flow = buildDegreeAuditFlowDesign({ academicPlan }).flow
  flow.edges = flow.edges.filter((item) => item.target !== 'counter-science')
  assert.ok(validateDegreeAuditFlowDesign(flow).some((error) => error.includes('node is disconnected: counter-science')))
})
