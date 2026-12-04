/**
 * Editing, change requests and review for a Flow Designer workspace.
 *
 * Everything here is pure: each function takes a workspace and returns a new
 * value or a list of problems. Nothing is applied, saved or activated on its
 * own. A plain-English change request returns a proposal with its diff; only
 * an explicit `applyFlowChangeProposal` by the person editing changes the
 * draft, and only a review recorded by someone other than the author lets a
 * draft activate. Problems are returned as codes with parameters so a screen
 * can word them in the reader's language.
 */
import { validateFlowDesignerWorkspace } from './flow-designer.js'
import { WORKFLOW_NODE_KINDS, WORKFLOW_EFFECT_KINDS } from '../../../src/contracts/workflow.js'

const clone = (value) => JSON.parse(JSON.stringify(value))
const text = (value = '') => String(value ?? '').trim()

/** The node kinds a workflow step can have. `effectKinds` change a record or tell someone outside the workflow. */
export const FLOW_NODE_KINDS = WORKFLOW_NODE_KINDS
export const FLOW_EFFECT_KINDS = WORKFLOW_EFFECT_KINDS
export const FLOW_REVIEW_STATUSES = Object.freeze(['draft', 'in_review', 'approved', 'rejected', 'active'])

const kindOf = (node) => (FLOW_NODE_KINDS.includes(node?.kind) ? node.kind : 'task')
const nodesOf = (workspace) => workspace?.graph?.nodes || []
const edgesOf = (workspace) => workspace?.graph?.edges || []

/** Gates the workflow's policies name: `{ kind: 'approval-gate', nodeId }`. Removing one is never allowed. */
export const requiredFlowGates = (workspace) => (workspace?.policies || [])
  .filter((policy) => policy?.kind === 'approval-gate' && text(policy.nodeId))
  .map((policy) => policy.nodeId)

/**
 * Every effect step must sit behind an approval on every path that reaches it,
 * and every gate a policy requires must still be an approval step. Returns
 * `[{ code, nodeId }]`; empty when the graph cannot bypass an approval.
 */
export const checkFlowApprovalGates = (workspace) => {
  const problems = []
  const nodes = nodesOf(workspace)
  const byId = new Map(nodes.map((node) => [node.id, node]))
  for (const nodeId of requiredFlowGates(workspace)) {
    if (!byId.has(nodeId)) problems.push({ code: 'GATE_REMOVED', nodeId })
    else if (kindOf(byId.get(nodeId)) !== 'approval') problems.push({ code: 'GATE_NOT_APPROVAL', nodeId })
  }
  const targets = new Set(edgesOf(workspace).map((edge) => edge.target))
  const queue = nodes.filter((node) => !targets.has(node.id)).map((node) => node.id)
  const reached = new Set()
  // Walk from every entry point without passing through an approval. Any effect reached that way bypasses review.
  while (queue.length) {
    const id = queue.shift()
    if (reached.has(id)) continue
    reached.add(id)
    const node = byId.get(id)
    if (!node || kindOf(node) === 'approval') continue
    for (const edge of edgesOf(workspace)) if (edge.source === id) queue.push(edge.target)
  }
  for (const node of nodes) {
    if (FLOW_EFFECT_KINDS.includes(kindOf(node)) && reached.has(node.id)) problems.push({ code: 'GATE_BYPASS', nodeId: node.id })
  }
  return problems
}

/** Structure problems (from validateFlowDesignerWorkspace) and approval problems, together. */
export const checkFlowWorkspace = (workspace) => ({
  structure: validateFlowDesignerWorkspace(workspace),
  gates: checkFlowApprovalGates(workspace),
})

const sameValue = (left, right) => JSON.stringify(left ?? null) === JSON.stringify(right ?? null)
const NODE_FIELDS = ['label', 'kind', 'owner', 'description', 'elementId']
const EDGE_FIELDS = ['source', 'target', 'label']

/**
 * What changed between two versions, as records a reviewer reads:
 * `{ type, id, field?, from?, to?, label }`. Types: title-changed, node-added,
 * node-removed, node-changed, edge-added, edge-removed, edge-changed.
 */
export const diffFlowDesignerWorkspaces = (before, after) => {
  const changes = []
  if (text(before?.title) !== text(after?.title)) changes.push({ type: 'title-changed', id: after?.id || before?.id, from: before?.title, to: after?.title })
  const beforeNodes = new Map(nodesOf(before).map((node) => [node.id, node]))
  const afterNodes = new Map(nodesOf(after).map((node) => [node.id, node]))
  for (const [id, node] of afterNodes) {
    const old = beforeNodes.get(id)
    if (!old) { changes.push({ type: 'node-added', id, label: node.label, to: clone(node) }); continue }
    for (const field of NODE_FIELDS) if (!sameValue(old[field], node[field])) changes.push({ type: 'node-changed', id, label: node.label, field, from: old[field] ?? null, to: node[field] ?? null })
  }
  for (const [id, node] of beforeNodes) if (!afterNodes.has(id)) changes.push({ type: 'node-removed', id, label: node.label, from: clone(node) })
  const label = (nodes, id) => nodes.get(id)?.label || id
  const beforeEdges = new Map(edgesOf(before).map((edge) => [edge.id, edge]))
  const afterEdges = new Map(edgesOf(after).map((edge) => [edge.id, edge]))
  for (const [id, edge] of afterEdges) {
    const old = beforeEdges.get(id)
    const named = { sourceLabel: label(afterNodes, edge.source), targetLabel: label(afterNodes, edge.target) }
    if (!old) { changes.push({ type: 'edge-added', id, ...named, to: clone(edge) }); continue }
    for (const field of EDGE_FIELDS) if (!sameValue(old[field], edge[field])) changes.push({ type: 'edge-changed', id, ...named, field, from: old[field] ?? null, to: edge[field] ?? null })
  }
  for (const [id, edge] of beforeEdges) if (!afterEdges.has(id)) changes.push({ type: 'edge-removed', id, sourceLabel: label(beforeNodes, edge.source), targetLabel: label(beforeNodes, edge.target), from: clone(edge) })
  return changes
}

/** A stable fingerprint of a workspace's content, so a review is bound to exactly what was reviewed. */
export const digestFlowWorkspace = (workspace) => {
  const canonical = (value) => {
    if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
    if (value && typeof value === 'object') return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`
    return JSON.stringify(value ?? null)
  }
  // FNV-1a, 32 bits twice with different offsets: a content check for review binding, not a security signature.
  const source = canonical({ title: workspace?.title, graph: workspace?.graph, policies: workspace?.policies })
  let left = 0x811c9dc5
  let right = 0x01000193 ^ source.length
  for (let index = 0; index < source.length; index++) {
    const code = source.charCodeAt(index)
    left = Math.imul(left ^ code, 0x01000193) >>> 0
    right = Math.imul(right ^ code, 0x5bd1e995) >>> 0
  }
  return `fd-${left.toString(16).padStart(8, '0')}${right.toString(16).padStart(8, '0')}`
}

const slug = (value) => text(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'step'
const uniqueId = (workspace, base, prefix = '') => {
  const taken = new Set([...nodesOf(workspace), ...edgesOf(workspace)].map((item) => item.id))
  let id = `${prefix}${base}`
  for (let count = 2; taken.has(id); count++) id = `${prefix}${base}-${count}`
  return id
}

/** Edits a person makes in the designer. Each returns `{ workspace, errors }` and never changes its input. */
export const addFlowNode = (workspace, { label, kind = 'task', owner = '', elementId, after } = {}) => {
  const name = text(label)
  if (!name) return { workspace, errors: [{ code: 'LABEL_REQUIRED' }] }
  if (!FLOW_NODE_KINDS.includes(kind)) return { workspace, errors: [{ code: 'KIND_UNKNOWN', kind }] }
  if (after && !nodesOf(workspace).some((node) => node.id === after)) return { workspace, errors: [{ code: 'NODE_UNKNOWN', nodeId: after }] }
  const next = clone(workspace)
  const id = uniqueId(next, slug(name))
  next.graph.nodes.push({ id, label: name, kind, ...(text(owner) ? { owner: text(owner) } : {}), ...(elementId ? { elementId } : {}) })
  if (after) {
    // Insert between `after` and what followed it, so the new step sits in the same path.
    const outgoing = next.graph.edges.filter((edge) => edge.source === after)
    for (const edge of outgoing) edge.source = id
    next.graph.edges.push({ id: uniqueId(next, `${after}-${id}`, 'e-'), source: after, target: id, label: 'then' })
  }
  return { workspace: next, errors: [], nodeId: id }
}

export const updateFlowNode = (workspace, nodeId, patch = {}) => {
  const node = nodesOf(workspace).find((item) => item.id === nodeId)
  if (!node) return { workspace, errors: [{ code: 'NODE_UNKNOWN', nodeId }] }
  if (patch.label !== undefined && !text(patch.label)) return { workspace, errors: [{ code: 'LABEL_REQUIRED' }] }
  if (patch.kind !== undefined && !FLOW_NODE_KINDS.includes(patch.kind)) return { workspace, errors: [{ code: 'KIND_UNKNOWN', kind: patch.kind }] }
  const next = clone(workspace)
  const target = next.graph.nodes.find((item) => item.id === nodeId)
  for (const field of ['label', 'kind', 'owner', 'description']) {
    if (patch[field] === undefined) continue
    const value = text(patch[field])
    if (value) target[field] = value
    else delete target[field]
  }
  return { workspace: next, errors: [] }
}

/** Removing a step reconnects what came before it to what came after it, so a path is never silently cut. */
export const removeFlowNode = (workspace, nodeId) => {
  if (!nodesOf(workspace).some((node) => node.id === nodeId)) return { workspace, errors: [{ code: 'NODE_UNKNOWN', nodeId }] }
  if (nodesOf(workspace).length === 1) return { workspace, errors: [{ code: 'LAST_NODE' }] }
  const next = clone(workspace)
  const incoming = next.graph.edges.filter((edge) => edge.target === nodeId)
  const outgoing = next.graph.edges.filter((edge) => edge.source === nodeId)
  next.graph.nodes = next.graph.nodes.filter((node) => node.id !== nodeId)
  next.graph.edges = next.graph.edges.filter((edge) => edge.source !== nodeId && edge.target !== nodeId)
  for (const into of incoming) {
    for (const out of outgoing) {
      if (next.graph.edges.some((edge) => edge.source === into.source && edge.target === out.target)) continue
      next.graph.edges.push({ id: uniqueId(next, `${into.source}-${out.target}`, 'e-'), source: into.source, target: out.target, label: into.label || out.label || 'then' })
    }
  }
  return { workspace: next, errors: [] }
}

export const connectFlowNodes = (workspace, { source, target, label = 'then' } = {}) => {
  const ids = new Set(nodesOf(workspace).map((node) => node.id))
  if (!ids.has(source) || !ids.has(target)) return { workspace, errors: [{ code: 'NODE_UNKNOWN', nodeId: ids.has(source) ? target : source }] }
  if (source === target) return { workspace, errors: [{ code: 'SELF_LINK' }] }
  if (edgesOf(workspace).some((edge) => edge.source === source && edge.target === target)) return { workspace, errors: [{ code: 'LINK_EXISTS' }] }
  const next = clone(workspace)
  next.graph.edges.push({ id: uniqueId(next, `${source}-${target}`, 'e-'), source, target, label: text(label) || 'then' })
  return { workspace: next, errors: [] }
}

export const disconnectFlowNodes = (workspace, edgeId) => {
  if (!edgesOf(workspace).some((edge) => edge.id === edgeId)) return { workspace, errors: [{ code: 'LINK_UNKNOWN', edgeId }] }
  const next = clone(workspace)
  next.graph.edges = next.graph.edges.filter((edge) => edge.id !== edgeId)
  return { workspace: next, errors: [] }
}

/** Find the step a request names: the longest label (or id) that appears in the text. */
const findNode = (workspace, phrase) => {
  const lower = ` ${text(phrase).toLowerCase()} `
  return [...nodesOf(workspace)]
    .map((node) => ({ node, hit: [text(node.label).toLowerCase(), text(node.id).toLowerCase()].filter((name) => name && lower.includes(name)).sort((a, b) => b.length - a.length)[0] }))
    .filter((item) => item.hit)
    .sort((left, right) => right.hit.length - left.hit.length)[0]?.node || null
}

const elementFor = (phrase, repositoryElements = []) => {
  const lower = text(phrase).toLowerCase()
  return repositoryElements.find((element) => lower.includes(text(element.name).toLowerCase())) || null
}

const REQUEST_PATTERNS = [
  { op: 'bypass', match: /^(?:skip|bypass|remove the approval|go around|auto[- ]?approve)\b(.*)$/i },
  { op: 'add', match: /^(?:add|insert|put)\s+(?:an?\s+|the\s+)?(.+?)\s+(after|before)\s+(.+)$/i },
  { op: 'remove', match: /^(?:remove|delete|drop)\s+(?:the\s+)?(.+)$/i },
  { op: 'rename', match: /^(?:rename|call)\s+(?:the\s+)?(.+?)\s+(?:to|as)\s+(.+)$/i },
  { op: 'connect', match: /^(?:connect|link)\s+(?:the\s+)?(.+?)\s+(?:to|with)\s+(?:the\s+)?(.+)$/i },
]

/**
 * Turn a plain-English change request into a proposal: the workspace it would
 * produce and the diff from the current draft. The draft is never changed here.
 * A request that would remove or route around an approval is refused, and a
 * proposal whose result fails the structure or gate checks is marked blocked.
 */
export const proposeFlowChangeFromText = ({ workspace, request = '', repositoryElements = [] } = {}) => {
  const said = text(request).replace(/[.!]+$/, '').slice(0, 280)
  if (!said) return { proposal: null, errors: [{ code: 'REQUEST_EMPTY' }] }
  const pattern = REQUEST_PATTERNS.find((item) => item.match.test(said))
  if (!pattern) return { proposal: null, errors: [{ code: 'REQUEST_NOT_UNDERSTOOD' }] }
  const parts = said.match(pattern.match).slice(1)
  let result
  if (pattern.op === 'bypass') return { proposal: null, errors: [{ code: 'REQUEST_BYPASSES_APPROVAL' }] }
  if (pattern.op === 'add') {
    const [what, where, anchorPhrase] = parts
    const anchor = findNode(workspace, anchorPhrase)
    if (!anchor) return { proposal: null, errors: [{ code: 'REQUEST_STEP_UNKNOWN', phrase: anchorPhrase }] }
    const element = elementFor(what, repositoryElements)
    const label = element?.name || what.replace(/\s+step$/i, '')
    const kind = element?.kind && FLOW_NODE_KINDS.includes(element.kind) ? element.kind : /approv|review|sign[- ]?off/i.test(label) ? 'approval' : /notif|email|tell|message/i.test(label) ? 'notify' : 'task'
    if (where.toLowerCase() === 'after') result = addFlowNode(workspace, { label, kind, elementId: element?.logical_id || element?.id, after: anchor.id })
    else {
      // Before: insert after each step that leads into the anchor; an entry point gains a new entry before it.
      const before = edgesOf(workspace).filter((edge) => edge.target === anchor.id)
      if (!before.length) {
        result = addFlowNode(workspace, { label, kind, elementId: element?.logical_id || element?.id })
        if (!result.errors.length) result = { ...connectFlowNodes(result.workspace, { source: result.nodeId, target: anchor.id }), nodeId: result.nodeId }
      } else {
        const added = addFlowNode(workspace, { label, kind, elementId: element?.logical_id || element?.id })
        if (added.errors.length) result = added
        else {
          const next = clone(added.workspace)
          for (const edge of next.graph.edges) if (edge.target === anchor.id && edge.source !== added.nodeId) edge.target = added.nodeId
          next.graph.edges.push({ id: uniqueId(next, `${added.nodeId}-${anchor.id}`, 'e-'), source: added.nodeId, target: anchor.id, label: 'then' })
          result = { workspace: next, errors: [], nodeId: added.nodeId }
        }
      }
    }
  } else if (pattern.op === 'remove') {
    const node = findNode(workspace, parts[0])
    if (!node) return { proposal: null, errors: [{ code: 'REQUEST_STEP_UNKNOWN', phrase: parts[0] }] }
    if (kindOf(node) === 'approval') return { proposal: null, errors: [{ code: 'REQUEST_BYPASSES_APPROVAL', nodeId: node.id }] }
    result = removeFlowNode(workspace, node.id)
  } else if (pattern.op === 'rename') {
    const node = findNode(workspace, parts[0])
    if (!node) return { proposal: null, errors: [{ code: 'REQUEST_STEP_UNKNOWN', phrase: parts[0] }] }
    result = updateFlowNode(workspace, node.id, { label: parts[1] })
  } else {
    const source = findNode(workspace, parts[0])
    const target = findNode(workspace, parts[1])
    if (!source || !target) return { proposal: null, errors: [{ code: 'REQUEST_STEP_UNKNOWN', phrase: source ? parts[1] : parts[0] }] }
    result = connectFlowNodes(workspace, { source: source.id, target: target.id })
  }
  if (result.errors.length) return { proposal: null, errors: result.errors }
  const checks = checkFlowWorkspace(result.workspace)
  return {
    proposal: {
      request: said,
      baseDigest: digestFlowWorkspace(workspace),
      workspace: result.workspace,
      changes: diffFlowDesignerWorkspaces(workspace, result.workspace),
      checks,
      blocked: checks.structure.length > 0 || checks.gates.length > 0,
    },
    errors: [],
  }
}

/** The person explicitly accepts a reviewed proposal into their draft. A stale or blocked proposal is refused. */
export const applyFlowChangeProposal = ({ workspace, proposal } = {}) => {
  if (!proposal?.workspace) return { workspace, errors: [{ code: 'PROPOSAL_MISSING' }] }
  if (proposal.baseDigest !== digestFlowWorkspace(workspace)) return { workspace, errors: [{ code: 'PROPOSAL_STALE' }] }
  if (proposal.blocked) return { workspace, errors: [{ code: 'PROPOSAL_BLOCKED' }] }
  return { workspace: clone(proposal.workspace), errors: [] }
}

/** Send a draft for review. A draft with structure or approval problems cannot be sent. */
export const submitFlowForReview = ({ workspace, author, at } = {}) => {
  if (!text(author)) return { review: null, errors: [{ code: 'AUTHOR_REQUIRED' }] }
  const checks = checkFlowWorkspace(workspace)
  if (checks.structure.length || checks.gates.length) return { review: null, errors: [{ code: 'DRAFT_INVALID', checks }] }
  return { review: { status: 'in_review', digest: digestFlowWorkspace(workspace), author: text(author), submittedAt: at || null, decisions: [] }, errors: [] }
}

/** A reviewer other than the author approves or rejects the exact version that was sent, with a reason. */
export const decideFlowReview = ({ review, workspace, reviewer, decision, rationale = '', at } = {}) => {
  if (review?.status !== 'in_review') return { review, errors: [{ code: 'NOT_IN_REVIEW' }] }
  if (!['approve', 'reject'].includes(decision)) return { review, errors: [{ code: 'DECISION_UNKNOWN' }] }
  if (!text(reviewer)) return { review, errors: [{ code: 'REVIEWER_REQUIRED' }] }
  if (text(reviewer) === review.author) return { review, errors: [{ code: 'SELF_REVIEW' }] }
  if (!text(rationale)) return { review, errors: [{ code: 'RATIONALE_REQUIRED' }] }
  if (digestFlowWorkspace(workspace) !== review.digest) return { review, errors: [{ code: 'REVIEW_STALE' }] }
  const next = clone(review)
  next.status = decision === 'approve' ? 'approved' : 'rejected'
  next.decisions.push({ reviewer: text(reviewer), decision, rationale: text(rationale).slice(0, 500), at: at || null })
  return { review: next, errors: [] }
}

/**
 * Activation needs an approved review of exactly this content, an approval on
 * every path to an effect, and an actor. There is no other way to activate.
 */
export const activateFlow = ({ workspace, review, actor, at } = {}) => {
  const errors = []
  if (!text(actor)) errors.push({ code: 'ACTOR_REQUIRED' })
  if (review?.status !== 'approved') errors.push({ code: 'REVIEW_REQUIRED' })
  else if (review.digest !== digestFlowWorkspace(workspace)) errors.push({ code: 'REVIEW_STALE' })
  const checks = checkFlowWorkspace(workspace)
  if (checks.structure.length || checks.gates.length) errors.push({ code: 'DRAFT_INVALID', checks })
  if (errors.length) return { activation: null, errors }
  return { activation: { status: 'active', digest: review.digest, activatedBy: text(actor), activatedAt: at || null, reviewedBy: review.decisions.at(-1)?.reviewer || null }, errors: [] }
}
