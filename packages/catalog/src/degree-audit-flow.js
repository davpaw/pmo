import { matchesDegreeScope, normalizeDegreeAttempts } from './degree-rules.js'
import { validateAcademicPlan } from './program-requirements.js'
import { validateAuditRuleTemplate } from './tiered-audit.js'

export const DEGREE_AUDIT_FLOW_VERSION = '2026-09-14.degree-audit-flow.v1'

const slug = (value = '') => String(value).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const node = (id, type, label, config = {}) => ({ id, type, label, config })
const edge = (source, target, label = 'then') => ({ id: `${source}--${label}--${target}`, source, target, label })

/**
 * Compile a Catalog academic plan and tiered policy templates into a generic
 * Flow Designer graph. No executable code is embedded: a host can render,
 * validate, and replay the declarative nodes with its own UI/runtime.
 */
export const buildDegreeAuditFlowDesign = ({ academicPlan, ruleTemplates = [] } = {}) => {
  const errors = validateAcademicPlan(academicPlan)
  errors.push(...ruleTemplates.flatMap((template) => validateAuditRuleTemplate(template).map((error) => `${template.id || 'template'}: ${error}`)))
  if (errors.length) return { flow: null, errors }
  const nodes = [
    node('transcript-entry', 'input', 'Transcript entry', { recordType: 'academic_attempt' }),
    node('catalog-context', 'transform', 'Resolve Catalog course facts', { source: 'published_catalog_release' }),
  ]
  const edges = [edge('transcript-entry', 'catalog-context')]
  const counterNodes = []
  for (const counter of academicPlan.counters || []) {
    const id = `counter-${slug(counter.id)}`
    counterNodes.push(id)
    nodes.push(node(id, 'decision', `Count toward ${counter.label || counter.id}`, { counterId: counter.id, scope: counter.scope || {} }))
    edges.push(edge('catalog-context', id, 'evaluate'))
  }
  const tierNodes = []
  for (const template of ruleTemplates) {
    const metricId = `metrics-${slug(template.id)}`
    tierNodes.push(metricId)
    nodes.push(node(metricId, 'calculation', `Calculate ${template.title} metrics`, { templateId: template.id, tier: template.tier, scope: template.scope, creditFormulas: template.creditFormulas || [] }))
    edges.push(edge('catalog-context', metricId, 'aggregate'))
    for (const requirement of template.rules) {
      const ruleId = `rule-${slug(template.id)}-${slug(requirement.metricId || requirement.counterId || requirement.type)}`
      nodes.push(node(ruleId, 'decision', `Compare ${template.title}: ${requirement.metricId || requirement.counterId || requirement.type}`, { templateId: template.id, rule: requirement }))
      edges.push(edge(metricId, ruleId, 'compare'))
      edges.push(edge(ruleId, 'audit-outcome', 'summarize'))
    }
  }
  for (const requirement of academicPlan.requirements || []) {
    const id = `requirement-${slug(requirement.id)}`
    nodes.push(node(id, 'decision', requirement.label, { requirementId: requirement.id, rule: requirement.rule || requirement }))
    for (const counterId of counterNodes) edges.push(edge(counterId, id, 'evidence'))
  }
  nodes.push(node('audit-outcome', 'output', 'Degree audit result', { owner: '@highered/student-academics', action: 'degree_audit_projection' }))
  for (const candidate of [...tierNodes, ...nodes.filter((item) => item.id.startsWith('requirement-')).map((item) => item.id)]) edges.push(edge(candidate, 'audit-outcome', 'summarize'))
  return {
    flow: {
      id: `degree-audit-${slug(academicPlan.id)}`,
      schemaVersion: DEGREE_AUDIT_FLOW_VERSION,
      title: `Degree audit · ${academicPlan.title}`,
      academicPlanId: academicPlan.id,
      nodes,
      edges,
      policies: ['Flow preview is read-only; transcript records and credential conferral remain external authorities.'],
    },
    errors: [],
  }
}

/** Confirm a hosted graph preserves the required entry, evaluation, and output paths. */
export const validateDegreeAuditFlowDesign = (flow = {}) => {
  const errors = []
  if (flow.schemaVersion !== DEGREE_AUDIT_FLOW_VERSION) errors.push('unsupported Degree Audit flow version')
  if (!Array.isArray(flow.nodes) || !Array.isArray(flow.edges)) errors.push('flow nodes and edges are required')
  const nodeIds = new Set((flow.nodes || []).map((item) => item.id))
  for (const candidate of flow.edges || []) {
    if (!nodeIds.has(candidate.source) || !nodeIds.has(candidate.target)) errors.push(`edge references an unknown node: ${candidate.id || 'unnamed'}`)
  }
  const inbound = (id) => (flow.edges || []).some((candidate) => candidate.target === id)
  const outbound = (id) => (flow.edges || []).some((candidate) => candidate.source === id)
  if (!nodeIds.has('transcript-entry')) errors.push('flow requires transcript-entry input')
  if (!nodeIds.has('catalog-context')) errors.push('flow requires catalog-context transform')
  if (!nodeIds.has('audit-outcome')) errors.push('flow requires audit-outcome output')
  if (nodeIds.has('catalog-context') && !inbound('catalog-context')) errors.push('catalog-context must receive transcript entries')
  if (nodeIds.has('audit-outcome') && !inbound('audit-outcome')) errors.push('audit-outcome must receive evaluations')
  for (const candidate of flow.nodes || []) {
    if (candidate.type !== 'input' && candidate.id !== 'audit-outcome' && !inbound(candidate.id)) errors.push(`node is disconnected: ${candidate.id}`)
    if (candidate.type !== 'output' && !outbound(candidate.id)) errors.push(`node has no outgoing path: ${candidate.id}`)
  }
  return errors
}

/**
 * Preview each transcript entry in the graph. This makes category membership
 * and routing visible to a Flow Designer before a school adopts a ruleset.
 */
export const traceDegreeAuditTranscript = ({ flow, attempts = [], catalogCourses = [] } = {}) => {
  const errors = validateDegreeAuditFlowDesign(flow)
  if (errors.length) return { traces: [], errors }
  const decisions = flow.nodes.filter((item) => item.type === 'decision' && item.config?.counterId)
  const traces = normalizeDegreeAttempts(attempts, catalogCourses).map((attempt) => {
    const routes = decisions.map((decision) => ({
      nodeId: decision.id,
      counterId: decision.config.counterId,
      branch: matchesDegreeScope(attempt, decision.config.scope) ? 'included' : 'skipped',
    }))
    return {
      courseId: attempt.courseId,
      grade: attempt.grade,
      nodePath: ['transcript-entry', 'catalog-context', ...routes.map((route) => route.nodeId), 'audit-outcome'],
      routes,
    }
  })
  return { traces, errors: [] }
}

/** Adapter a flow-design surface can use without taking ownership of the audit runtime. */
export const createDegreeAuditFlowDesignerHost = (flow) => ({
  kind: 'degree_audit',
  graph: flow,
  validate: () => validateDegreeAuditFlowDesign(flow),
  previewTranscript: (input) => traceDegreeAuditTranscript({ flow, ...input }),
  excludedActions: ['write_transcript', 'award_credential', 'change_aid_eligibility'],
})
