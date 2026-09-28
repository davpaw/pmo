/**
 * Workspace-neutral Flow Designer service.
 *
 * The contract deliberately mirrors Scheduler's repository + graph model,
 * while simulations are local and read-only. A consumer decides whether any
 * later Scheduler handoff is appropriate.
 */
export const FLOW_DESIGNER_VERSION = '2026-09-28.flow-designer.v1'

const clone = (value) => JSON.parse(JSON.stringify(value))
const text = (value = '') => String(value).trim()
const unique = (values = []) => [...new Set(values)]

export const validateFlowDesignerWorkspace = (workspace = {}) => {
  const errors = []
  if (workspace.schemaVersion !== FLOW_DESIGNER_VERSION) errors.push('unsupported Flow Designer workspace version')
  if (!text(workspace.id)) errors.push('workspace.id is required')
  if (!text(workspace.title)) errors.push('workspace.title is required')
  const nodes = workspace.graph?.nodes
  const edges = workspace.graph?.edges
  if (!Array.isArray(nodes) || !nodes.length) errors.push('workspace.graph.nodes must contain at least one node')
  if (!Array.isArray(edges)) errors.push('workspace.graph.edges must be an array')
  const nodeIds = new Set()
  for (const node of nodes || []) {
    if (!text(node.id)) errors.push('flow node id is required')
    if (nodeIds.has(node.id)) errors.push(`duplicate flow node id: ${node.id}`)
    nodeIds.add(node.id)
    if (!text(node.label)) errors.push(`${node.id || 'flow node'}: label is required`)
  }
  const edgeIds = new Set()
  for (const edge of edges || []) {
    if (!text(edge.id)) errors.push('flow edge id is required')
    if (edgeIds.has(edge.id)) errors.push(`duplicate flow edge id: ${edge.id}`)
    edgeIds.add(edge.id)
    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) errors.push(`flow edge ${edge.id || 'unnamed'} references an unknown node`)
  }
  return unique(errors)
}

export const createFlowDesignerWorkspace = ({ id, title, nodes = [], edges = [], repositoryElements = [], inputPrompts = [], policies = [] } = {}) => {
  const workspace = {
    schemaVersion: FLOW_DESIGNER_VERSION,
    id: text(id),
    title: text(title),
    graph: { nodes: clone(nodes), edges: clone(edges) },
    repositoryElements: clone(repositoryElements),
    inputPrompts: clone(inputPrompts),
    policies: clone(policies),
  }
  const errors = validateFlowDesignerWorkspace(workspace)
  return { workspace: errors.length ? null : workspace, errors }
}

/** Map a Scheduler-style natural language description to reusable elements. */
export const assembleFlowElementsFromText = ({ description = '', repositoryElements = [] } = {}) => {
  const lower = text(description).toLowerCase()
  const matches = (repositoryElements || []).map((element) => {
    const name = text(element.name).toLowerCase()
    const tokens = name.split(/\s+/).filter(Boolean)
    const score = tokens.reduce((total, token) => total + (lower.includes(token) ? 1 : 0), 0)
      + (lower.includes(text(element.execution_type).toLowerCase()) ? 2 : 0)
    return { logicalId: element.logical_id || element.id, score, firstHit: name ? lower.indexOf(name) : -1 }
  }).filter((item) => item.score > 0).sort((left, right) => {
    const leftHit = left.firstHit < 0 ? Number.MAX_SAFE_INTEGER : left.firstHit
    const rightHit = right.firstHit < 0 ? Number.MAX_SAFE_INTEGER : right.firstHit
    return leftHit - rightHit || right.score - left.score || left.logicalId.localeCompare(right.logicalId)
  })
  return { elementIds: unique(matches.map((item) => item.logicalId)), errors: matches.length ? [] : ['description did not identify a reusable flow element'] }
}

const rootsFor = (workspace) => {
  const targets = new Set(workspace.graph.edges.map((edge) => edge.target))
  return workspace.graph.nodes.filter((node) => !targets.has(node.id)).map((node) => node.id)
}

/** Start a non-mutating, one-node-at-a-time visual simulation. */
export const createFlowDesignerSimulation = ({ workspace, scenario = {} } = {}) => {
  const errors = validateFlowDesignerWorkspace(workspace)
  if (errors.length) return { simulation: null, errors }
  const pendingNodeIds = rootsFor(workspace)
  return {
    simulation: {
      workspaceId: workspace.id,
      state: pendingNodeIds.length ? 'ready' : 'complete',
      scenario: clone(scenario),
      pendingNodeIds,
      visitedNodeIds: [],
      outcomes: {},
    },
    errors: [],
  }
}

/**
 * Advance exactly one node. The caller provides its domain decision; returning
 * `branch` selects a matching labelled edge (YES/NO, included/skipped, etc.).
 * Unlabelled or nonmatching edges stay available, which supports fan-out.
 */
export const advanceFlowDesignerSimulation = ({ workspace, simulation, evaluateNode = () => ({}) } = {}) => {
  const errors = validateFlowDesignerWorkspace(workspace)
  if (!simulation || simulation.workspaceId !== workspace?.id) errors.push('a simulation for this workspace is required')
  if (errors.length) return { simulation: null, event: null, errors: unique(errors) }
  if (simulation.state === 'complete') return { simulation: clone(simulation), event: null, errors: [] }
  const currentId = simulation.pendingNodeIds[0]
  const node = workspace.graph.nodes.find((item) => item.id === currentId)
  if (!node) return { simulation: null, event: null, errors: [`pending flow node is unknown: ${currentId}`] }
  const result = evaluateNode({ node: clone(node), scenario: clone(simulation.scenario), outcomes: clone(simulation.outcomes) }) || {}
  const outgoing = workspace.graph.edges.filter((edge) => edge.source === node.id)
  const branch = text(result.branch)
  const matching = branch ? outgoing.filter((edge) => text(edge.label).toLowerCase() === branch.toLowerCase()) : []
  const selected = matching.length ? matching : outgoing
  const visited = [...simulation.visitedNodeIds, currentId]
  const remaining = simulation.pendingNodeIds.slice(1)
  const pending = [...remaining]
  for (const edge of selected) {
    const inbound = workspace.graph.edges.filter((candidate) => candidate.target === edge.target)
    if (inbound.every((candidate) => visited.includes(candidate.source)) && !visited.includes(edge.target) && !pending.includes(edge.target)) pending.push(edge.target)
  }
  const next = {
    ...clone(simulation),
    state: pending.length ? 'in_progress' : 'complete',
    pendingNodeIds: pending,
    visitedNodeIds: visited,
    outcomes: { ...simulation.outcomes, [currentId]: clone(result) },
  }
  return { simulation: next, event: { nodeId: currentId, node: clone(node), result: clone(result), selectedEdgeIds: selected.map((edge) => edge.id) }, errors: [] }
}

export const flowDesignerService = {
  version: FLOW_DESIGNER_VERSION,
  createWorkspace: createFlowDesignerWorkspace,
  validateWorkspace: validateFlowDesignerWorkspace,
  assembleFromText: assembleFlowElementsFromText,
  createSimulation: createFlowDesignerSimulation,
  advanceSimulation: advanceFlowDesignerSimulation,
}
