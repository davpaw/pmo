import { FLOW_NODE_KINDS, checkFlowWorkspace, digestFlowWorkspace } from '@highered/flow-designer'

/** The steps in reading order: entry points first, then each step after everything that leads into it. Cycles keep their order. */
export const orderedSteps = (workspace) => {
  const nodes = workspace.graph.nodes
  const edges = workspace.graph.edges
  const depth = new Map(nodes.map((node) => [node.id, 0]))
  // Longest path from an entry point, bounded so a loop cannot run forever.
  for (let round = 0; round < nodes.length; round++) {
    let moved = false
    for (const edge of edges) {
      const next = (depth.get(edge.source) ?? 0) + 1
      if (depth.has(edge.target) && next > depth.get(edge.target) && next < nodes.length) { depth.set(edge.target, next); moved = true }
    }
    if (!moved) break
  }
  return nodes.map((node, index) => ({ node, depth: depth.get(node.id), index })).sort((a, b) => a.depth - b.depth || a.index - b.index)
}

/** Steps grouped by stage for the canvas. */
export const stagesOf = (workspace) => {
  const stages = []
  for (const { node, depth } of orderedSteps(workspace)) (stages[depth] ||= []).push(node)
  return stages.filter(Boolean)
}

export const labelsOf = (workspace) => Object.fromEntries(workspace.graph.nodes.map((node) => [node.id, node.label]))

export const kindOf = (node) => (FLOW_NODE_KINDS.includes(node?.kind) ? node.kind : 'task')

/**
 * Where the draft stands. The decision comes from the review request in the
 * requests domain; an approval covers only the exact content that was sent.
 */
export const reviewStatus = (state) => {
  const workflow = state.workflow
  const digest = digestFlowWorkspace(workflow.draft)
  if (workflow.activation?.digest === digest) return 'active'
  const request = workflow.request
  if (!request) return 'draft'
  const proposal = state.proposals?.find((item) => item.id === request.proposalId)
  if (!proposal || proposal.status === 'pending') return 'in_review'
  if (request.digest !== digest) return 'stale'
  if (proposal.status === 'approved') return 'approved'
  if (proposal.status === 'rejected') return 'rejected'
  return 'draft'
}

export const reviewProposalOf = (state) => state.proposals?.find((item) => item.id === state.workflow.request?.proposalId) || null

export const checksOf = (workspace) => checkFlowWorkspace(workspace)
