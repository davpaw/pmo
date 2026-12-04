/** Workflow configuration, not execution authority. Browser-safe shared vocabulary and bounded input contract. */
export const WORKFLOW_CONTRACT_VERSION = '2026-12-04.workflow-control.v1'
export const WORKFLOW_STORE_KEY = 'workflow-definitions-v1'
export const WORKFLOW_EVENT_TYPE = 'workflow.configuration_authorized'
export const WORKFLOW_NODE_KINDS = Object.freeze(['start', 'task', 'decision', 'approval', 'notify', 'action', 'end'])
export const WORKFLOW_EFFECT_KINDS = Object.freeze(['action', 'notify'])
export const WORKFLOW_STATES = Object.freeze(['draft', 'in_review', 'approved', 'rejected', 'active'])
export const WORKFLOW_CONTROL_POLICY = Object.freeze({
  id: 'workflow.configuration-review', version: 1,
  authorRoles: Object.freeze(['institution-admin', 'policy-author']),
  reviewerRoles: Object.freeze(['registrar', 'policy-reviewer']),
  independentReview: true, recentStepUpForActivation: true,
})
export const WORKFLOW_LIMITS = Object.freeze({ nodes: 40, edges: 100, definitionBytes: 32_768, drafts: 100, versions: 20, storeBytes: 8_388_608, requestText: 280 })
export const WORKFLOW_DICTIONARY = Object.freeze({
  version: WORKFLOW_CONTRACT_VERSION,
  fields: Object.freeze({ title: 'Workflow name', label: 'Step name', kind: 'Step kind', owner: 'Owning office', description: 'Description', elementId: 'Registered work unit', source: 'From step', target: 'To step', rationale: 'Reason', request: 'Describe a change', scenario: 'Approval scenario' }),
  kinds: WORKFLOW_NODE_KINDS, states: WORKFLOW_STATES, scenarios: Object.freeze(['approve', 'decline']),
  classification: 'restricted', owner: 'institutional workflow owner',
  supply: 'service-authored configuration; no student records or executable destinations',
})
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const id = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,119}$/.test(value)
const text = (value, max, required = false) => typeof value === 'string' && value.length <= max && (!required || value.trim().length > 0)
const only = (object, allowed) => Object.keys(object).every(key => allowed.includes(key))

/** Structural validation permits incomplete paths in a draft, but never malformed/cyclic graphs or hidden payloads. */
export const validateWorkflowDefinition = (value, { workUnitIds } = {}) => {
  const errors = []
  if (!plain(value)) return ['A workflow definition must be an object.']
  let encoded
  try { encoded = JSON.stringify(value) } catch { return ['A workflow definition must be JSON data.'] }
  if (new TextEncoder().encode(encoded).length > WORKFLOW_LIMITS.definitionBytes) return ['The workflow definition is too large.']
  if (!only(value, ['schemaVersion', 'id', 'title', 'graph', 'policies', 'repositoryElements', 'inputPrompts'])) errors.push('Unknown workflow fields are not accepted.')
  if (!id(value.id) || !text(value.title, 160, true) || !text(value.schemaVersion, 80, true)) errors.push('A workflow needs a valid id, name and schema version.')
  if (!plain(value.graph) || !only(value.graph, ['nodes', 'edges'])) return [...errors, 'A graph contains only nodes and edges.']
  const { nodes, edges } = value.graph
  if (!Array.isArray(nodes) || !nodes.length || nodes.length > WORKFLOW_LIMITS.nodes || !Array.isArray(edges) || edges.length > WORKFLOW_LIMITS.edges) return [...errors, 'The graph has an invalid number of steps or links.']
  const ids = new Set(), links = new Set(), pairs = new Set()
  const known = workUnitIds === undefined ? null : new Set(workUnitIds)
  for (const node of nodes) {
    if (!plain(node) || !only(node, ['id', 'label', 'kind', 'owner', 'description', 'elementId'])) { errors.push('A step contains unsupported fields.'); continue }
    if (!id(node.id) || ids.has(node.id) || !text(node.label, 120, true) || !WORKFLOW_NODE_KINDS.includes(node.kind)) errors.push('A step has an invalid id, name or kind.')
    ids.add(node.id)
    if ((node.owner !== undefined && !text(node.owner, 120)) || (node.description !== undefined && !text(node.description, 1000))) errors.push('Step text is invalid or too long.')
    if (node.elementId !== undefined && (!id(node.elementId) || (known && !known.has(node.elementId)))) errors.push('A step names an unknown work unit.')
    if (WORKFLOW_EFFECT_KINDS.includes(node.kind) && !node.elementId) errors.push('An action or notification must name a registered work unit.')
  }
  for (const edge of edges) {
    if (!plain(edge) || !only(edge, ['id', 'source', 'target', 'label'])) { errors.push('A link contains unsupported fields.'); continue }
    const pair = JSON.stringify([edge.source, edge.target])
    if (!id(edge.id) || links.has(edge.id) || pairs.has(pair) || !ids.has(edge.source) || !ids.has(edge.target) || edge.source === edge.target || (edge.label !== undefined && !text(edge.label, 120))) errors.push('A link is invalid, duplicated or names an unknown step.')
    links.add(edge.id); pairs.add(pair)
  }
  for (const field of ['repositoryElements', 'inputPrompts']) if (value[field] !== undefined && (!Array.isArray(value[field]) || value[field].length)) errors.push('This definition version uses the server work-unit palette and has no embedded prompts or repositories.')
  if (!Array.isArray(value.policies) || value.policies.length > 8 || value.policies.some(p => !plain(p) || !only(p, ['kind', 'nodeId']) || p.kind !== 'approval-gate' || !ids.has(p.nodeId))) errors.push('Approval policies must name existing gate steps.')
  if (errors.length) return [...new Set(errors)]
  const outgoing = new Map(nodes.map(n => [n.id, []]))
  for (const edge of edges) outgoing.get(edge.source).push(edge.target)
  const grey = new Set(), black = new Set()
  const visit = current => {
    if (grey.has(current)) return false
    if (black.has(current)) return true
    grey.add(current)
    for (const next of outgoing.get(current)) if (!visit(next)) return false
    grey.delete(current); black.add(current); return true
  }
  if (nodes.some(n => !visit(n.id))) errors.push('Workflow links must not contain a cycle.')
  return errors
}

/** Review/activation require a connected graph with one start and explicit end steps. */
export const workflowPathProblems = (workspace) => {
  const structural = validateWorkflowDefinition(workspace)
  if (structural.length) return structural
  const { nodes, edges } = workspace.graph
  const starts = nodes.filter(n => n.kind === 'start'), ends = nodes.filter(n => n.kind === 'end')
  const errors = []
  if (starts.length !== 1 || !ends.length) return ['A workflow needs one start and at least one end.']
  const seen = new Set(), queue = [starts[0].id]
  while (queue.length) { const current = queue.shift(); if (seen.has(current)) continue; seen.add(current); queue.push(...edges.filter(e => e.source === current).map(e => e.target)) }
  if (seen.size !== nodes.length) errors.push('Every step must be reachable from the start.')
  if (edges.some(e => e.target === starts[0].id)) errors.push('A start step cannot have incoming links.')
  for (const node of nodes) {
    const count = edges.filter(e => e.source === node.id).length
    if ((node.kind === 'end' && count) || (node.kind !== 'end' && !count)) errors.push('Only end steps may finish a path.')
  }
  return errors
}
