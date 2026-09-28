import { matchesDegreeScope, normalizeDegreeAttempts } from './degree-rules.js'
import { validateAcademicPlan } from './program-requirements.js'
import { validateAuditRuleTemplate } from './tiered-audit.js'
import { advanceFlowDesignerSimulation, createFlowDesignerSimulation, createFlowDesignerWorkspace } from '@highered/flow-designer'

export const DEGREE_AUDIT_FLOW_VERSION = '2026-09-14.degree-audit-flow.v1'
export const SCHEDULER_DEGREE_AUDIT_DESIGNER_VERSION = '2026-09-28.scheduler-degree-audit-designer.v1'

const slug = (value = '') => String(value).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const node = (id, type, label, config = {}) => ({ id, type, label, config })
const edge = (source, target, label = 'then') => ({ id: `${source}--${label}--${target}`, source, target, label })
const schedulerExecutionTypeFor = (type) => ({ input: 'mapper', transform: 'mapper', calculation: 'mapper', decision: 'decision', output: 'task' }[type] || 'task')

/**
 * Produce the repository-element and graph payload that Scheduler's
 * WorkflowTaskBuilder expects. It is deliberately a draft-only adapter: the
 * source audit graph remains the policy authority and no Scheduler action may
 * write a transcript, confer a credential, or change student standing.
 */
export const buildDegreeAuditSchedulerDesignerDraft = ({
  flow,
  owner = 'catalog_degree_audit',
  availableFrom = '2026-01-01T00:00:00.000Z',
  availableUntil = '2027-01-01T00:00:00.000Z',
} = {}) => {
  const errors = validateDegreeAuditFlowDesign(flow)
  const from = new Date(availableFrom)
  const until = new Date(availableUntil)
  if (!String(owner).trim()) errors.push('Scheduler owner is required')
  if (Number.isNaN(from.valueOf()) || Number.isNaN(until.valueOf()) || until <= from) errors.push('Scheduler availability window is invalid')
  if (errors.length) return { draft: null, errors }
  const inputPrompts = [
    { name: 'locked_ruleset_id', label: 'Locked Degree Audit ruleset', source: 'Catalog rulesets', required: true },
    { name: 'catalog_release_id', label: 'Published Catalog release', source: 'Catalog releases', required: true },
    { name: 'student_program_context', label: 'Student program and effective date', source: 'Student Records', required: true },
  ]
  const repositoryElements = flow.nodes.map((item) => ({
    logical_id: `catalog.degree-audit.${item.id}`,
    version: 1,
    name: item.label,
    execution_type: schedulerExecutionTypeFor(item.type),
    config_template: {
      degree_audit_node_id: item.id,
      operation: item.type === 'output' ? 'return_projection' : 'read_or_evaluate',
      read_only: 'true',
      locked_ruleset_id: '{{locked_ruleset_id}}',
      catalog_release_id: '{{catalog_release_id}}',
      student_program_context: '{{student_program_context}}',
      policy_json: JSON.stringify(item.config),
    },
  }))
  const steps = flow.nodes.map((item, index) => ({
    id: item.id,
    name: item.label,
    execution_type: schedulerExecutionTypeFor(item.type),
    config: repositoryElements[index].config_template,
    order_index: index,
    position_x: 80 + (index % 4) * 250,
    position_y: 120 + Math.floor(index / 4) * 170,
  }))
  const flowGraph = {
    steps,
    connections: flow.edges.map((item) => ({ id: item.id, source_step_id: item.source, target_step_id: item.target, label: item.label })),
  }
  return {
    draft: {
      schemaVersion: SCHEDULER_DEGREE_AUDIT_DESIGNER_VERSION,
      source: { kind: 'degree_audit', flowId: flow.id, flowVersion: flow.schemaVersion },
      readOnly: true,
      excludedActions: ['write_transcript', 'award_credential', 'change_aid_eligibility', 'activate_scheduler_task'],
      inputPrompts,
      repositoryElements,
      taskCreate: {
        name: flow.title,
        description: 'Read-only Degree Audit projection assembled from Catalog policy elements.',
        owner: String(owner).trim(),
        security_level: 'elevated',
        execution_type: 'mapper',
        status: 'draft',
        available_from: from.toISOString(),
        available_until: until.toISOString(),
        steps: [],
      },
      flowGraph,
    },
    errors: [],
  }
}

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

/**
 * Describe the graph in the same terms used by a Flow Designer canvas.  This
 * remains derived from the immutable audit graph: it is presentation and
 * simulation metadata, not a second audit runtime.
 */
export const summarizeDegreeAuditFlow = (flow = {}) => {
  const nodes = Array.isArray(flow.nodes) ? flow.nodes : []
  const edges = Array.isArray(flow.edges) ? flow.edges : []
  const inbound = new Map(nodes.map((item) => [item.id, 0]))
  const outbound = new Map(nodes.map((item) => [item.id, 0]))
  for (const item of edges) {
    if (inbound.has(item.target)) inbound.set(item.target, (inbound.get(item.target) || 0) + 1)
    if (outbound.has(item.source)) outbound.set(item.source, (outbound.get(item.source) || 0) + 1)
  }
  const entryNodes = nodes.filter((item) => (inbound.get(item.id) || 0) === 0)
  const terminalNodes = nodes.filter((item) => (outbound.get(item.id) || 0) === 0)
  const isolatedNodes = nodes.filter((item) => (inbound.get(item.id) || 0) === 0 && (outbound.get(item.id) || 0) === 0)
  const decisionNodes = nodes.filter((item) => item.type === 'decision')
  return {
    entryNodes,
    terminalNodes,
    isolatedNodes,
    decisionNodes,
    nodeCount: nodes.length,
    edgeCount: edges.length,
    isReady: validateDegreeAuditFlowDesign(flow).length === 0 && isolatedNodes.length === 0,
  }
}

/**
 * Produce a safe, read-only walkthrough for a single transcript entry.  A
 * degree audit fans out to several evaluations, so this intentionally lists
 * the reviewed stages instead of pretending the graph is a mutating workflow.
 */
export const buildDegreeAuditPlaybackPath = ({ flow, trace } = {}) => {
  const errors = validateDegreeAuditFlowDesign(flow)
  if (errors.length || !trace) return { nodeIds: [], errors }
  const knownNodeIds = new Set((flow.nodes || []).map((item) => item.id))
  const nodeIds = [...new Set((trace.nodePath || []).filter((id) => knownNodeIds.has(id)))]
  return { nodeIds, errors: [] }
}

/** Build a linear, visual simulation path for one transcript outcome. */
export const createDegreeAuditFlowSimulation = ({ flow, trace, scenario = {} } = {}) => {
  const playback = buildDegreeAuditPlaybackPath({ flow, trace })
  if (playback.errors.length || !playback.nodeIds.length) return { workspace: null, simulation: null, errors: playback.errors.length ? playback.errors : ['a transcript trace is required'] }
  const nodeById = new Map((flow.nodes || []).map((item) => [item.id, item]))
  const workspaceResult = createFlowDesignerWorkspace({
    id: `${flow.id}:transcript:${trace.courseId}`,
    title: `${flow.title} · ${trace.courseId} simulation`,
    nodes: playback.nodeIds.map((id) => nodeById.get(id)),
    edges: playback.nodeIds.slice(0, -1).map((source, index) => ({ id: `playback-${index}`, source, target: playback.nodeIds[index + 1], label: 'then' })),
    policies: ['Simulation is a visual test. It does not write transcript records or confer credentials.'],
  })
  if (workspaceResult.errors.length) return { workspace: null, simulation: null, errors: workspaceResult.errors }
  const simulationResult = createFlowDesignerSimulation({ workspace: workspaceResult.workspace, scenario: { courseId: trace.courseId, ...scenario } })
  return { workspace: workspaceResult.workspace, simulation: simulationResult.simulation, errors: simulationResult.errors }
}

/** Advance one visual audit stage and carry the evaluated inclusion outcome. */
export const advanceDegreeAuditFlowSimulation = ({ workspace, simulation, trace } = {}) =>
  advanceFlowDesignerSimulation({
    workspace,
    simulation,
    evaluateNode: ({ node }) => {
      const route = (trace?.routes || []).find((item) => item.nodeId === node.id)
      return route ? { branch: route.branch, explanation: `${route.counterId}: ${route.branch}` } : { explanation: auditSimulationExplanation(node) }
    },
  })

const auditSimulationExplanation = (node = {}) => node.id === 'audit-outcome'
  ? 'Return an explainable projection only.'
  : node.id === 'catalog-context'
    ? 'Read the locked Catalog context.'
    : 'Read-only audit stage.'

/** Adapter a flow-design surface can use without taking ownership of the audit runtime. */
export const createDegreeAuditFlowDesignerHost = (flow) => ({
  kind: 'degree_audit',
  graph: flow,
  validate: () => validateDegreeAuditFlowDesign(flow),
  previewTranscript: (input) => traceDegreeAuditTranscript({ flow, ...input }),
  summarize: () => summarizeDegreeAuditFlow(flow),
  buildPlaybackPath: (trace) => buildDegreeAuditPlaybackPath({ flow, trace }),
  createSimulation: ({ trace, scenario } = {}) => createDegreeAuditFlowSimulation({ flow, trace, scenario }),
  advanceSimulation: ({ workspace, simulation, trace } = {}) => advanceDegreeAuditFlowSimulation({ workspace, simulation, trace }),
  buildSchedulerDesignerDraft: (input) => buildDegreeAuditSchedulerDesignerDraft({ flow, ...input }),
  excludedActions: ['write_transcript', 'award_credential', 'change_aid_eligibility'],
})
