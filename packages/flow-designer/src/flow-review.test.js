import test from 'node:test'
import assert from 'node:assert/strict'
import { createFlowDesignerWorkspace } from './flow-designer.js'
import {
  activateFlow, addFlowNode, applyFlowChangeProposal, checkFlowApprovalGates, connectFlowNodes, decideFlowReview, diffFlowDesignerWorkspaces,
  digestFlowWorkspace, disconnectFlowNodes, proposeFlowChangeFromText, removeFlowNode, submitFlowForReview, updateFlowNode,
} from './flow-review.js'

const base = createFlowDesignerWorkspace({
  id: 'late-add', title: 'Late add request',
  nodes: [
    { id: 'request', label: 'Student requests a late add', kind: 'start' },
    { id: 'advisor', label: 'Advisor review', kind: 'approval' },
    { id: 'enroll', label: 'Enroll the student', kind: 'action' },
    { id: 'done', label: 'Done', kind: 'end' },
  ],
  edges: [
    { id: 'e1', source: 'request', target: 'advisor', label: 'then' },
    { id: 'e2', source: 'advisor', target: 'enroll', label: 'approved' },
    { id: 'e3', source: 'enroll', target: 'done', label: 'then' },
  ],
  policies: [{ kind: 'approval-gate', nodeId: 'advisor' }],
}).workspace
const elements = [{ logical_id: 'notify-student', name: 'Notify the student', kind: 'notify' }]

test('a workflow with an approval before every effect passes the gate check', () => {
  assert.deepEqual(checkFlowApprovalGates(base), [])
})

test('a link around the approval, a removed gate or a gate turned into a task is caught', () => {
  const around = connectFlowNodes(base, { source: 'request', target: 'enroll' }).workspace
  assert.deepEqual(checkFlowApprovalGates(around), [{ code: 'GATE_BYPASS', nodeId: 'enroll' }])
  const removed = removeFlowNode(base, 'advisor').workspace
  assert.deepEqual(checkFlowApprovalGates(removed).map((item) => item.code).sort(), ['GATE_BYPASS', 'GATE_REMOVED'])
  const demoted = updateFlowNode(base, 'advisor', { kind: 'task' }).workspace
  assert.deepEqual(checkFlowApprovalGates(demoted).map((item) => item.code).sort(), ['GATE_BYPASS', 'GATE_NOT_APPROVAL'])
})

test('edits never change their input and removing a step reconnects its path', () => {
  const before = JSON.stringify(base)
  const added = addFlowNode(base, { label: 'Check prerequisites', after: 'advisor' })
  assert.equal(JSON.stringify(base), before)
  assert.equal(added.nodeId, 'check-prerequisites')
  assert.ok(added.workspace.graph.edges.some((edge) => edge.source === 'advisor' && edge.target === 'check-prerequisites'))
  assert.ok(added.workspace.graph.edges.some((edge) => edge.source === 'check-prerequisites' && edge.target === 'enroll'))
  const removed = removeFlowNode(added.workspace, 'check-prerequisites').workspace
  assert.ok(removed.graph.edges.some((edge) => edge.source === 'advisor' && edge.target === 'enroll'))
  assert.equal(addFlowNode(base, { label: ' ' }).errors[0].code, 'LABEL_REQUIRED')
  assert.equal(updateFlowNode(base, 'ghost', { label: 'x' }).errors[0].code, 'NODE_UNKNOWN')
  assert.equal(connectFlowNodes(base, { source: 'request', target: 'request' }).errors[0].code, 'SELF_LINK')
  assert.equal(disconnectFlowNodes(base, 'e1').workspace.graph.edges.length, 2)
})

test('the diff names every added, removed and changed step and link', () => {
  const next = updateFlowNode(addFlowNode(base, { label: 'Notify the student', kind: 'notify', after: 'enroll' }).workspace, 'advisor', { label: 'Advisor sign-off' }).workspace
  const types = diffFlowDesignerWorkspaces(base, next).map((change) => `${change.type}:${change.id}${change.field ? `:${change.field}` : ''}`).sort()
  assert.deepEqual(types, ['edge-added:e-enroll-notify-the-student', 'edge-changed:e3:source', 'node-added:notify-the-student', 'node-changed:advisor:label'])
  assert.deepEqual(diffFlowDesignerWorkspaces(base, base), [])
})

test('a plain-English request returns a proposal and a diff, and the draft is unchanged until it is accepted', () => {
  const before = JSON.stringify(base)
  const { proposal, errors } = proposeFlowChangeFromText({ workspace: base, request: 'Add notify the student after enroll the student', repositoryElements: elements })
  assert.deepEqual(errors, [])
  assert.equal(JSON.stringify(base), before, 'the request applied nothing')
  assert.equal(proposal.blocked, false)
  assert.ok(proposal.changes.some((change) => change.type === 'node-added' && change.to.kind === 'notify' && change.to.elementId === 'notify-student'))
  const applied = applyFlowChangeProposal({ workspace: base, proposal })
  assert.deepEqual(applied.errors, [])
  assert.ok(applied.workspace.graph.nodes.some((node) => node.label === 'Notify the student'))
  // Once the draft moved on, the same proposal is stale.
  assert.equal(applyFlowChangeProposal({ workspace: applied.workspace, proposal }).errors[0].code, 'PROPOSAL_STALE')
})

test('a request to skip or remove an approval is refused, and a proposal that would bypass one is blocked', () => {
  assert.equal(proposeFlowChangeFromText({ workspace: base, request: 'Skip the advisor review' }).errors[0].code, 'REQUEST_BYPASSES_APPROVAL')
  assert.equal(proposeFlowChangeFromText({ workspace: base, request: 'Remove advisor review' }).errors[0].code, 'REQUEST_BYPASSES_APPROVAL')
  const around = proposeFlowChangeFromText({ workspace: base, request: 'Connect student requests a late add to enroll the student' })
  assert.equal(around.proposal.blocked, true)
  assert.equal(applyFlowChangeProposal({ workspace: base, proposal: around.proposal }).errors[0].code, 'PROPOSAL_BLOCKED')
  assert.equal(proposeFlowChangeFromText({ workspace: base, request: 'make it nicer' }).errors[0].code, 'REQUEST_NOT_UNDERSTOOD')
  assert.equal(proposeFlowChangeFromText({ workspace: base, request: 'rename the ghost step to x' }).errors[0].code, 'REQUEST_STEP_UNKNOWN')
  const renamed = proposeFlowChangeFromText({ workspace: base, request: 'Rename done to Closed.' }).proposal
  assert.deepEqual(renamed.changes.map((change) => [change.type, change.to]), [['node-changed', 'Closed']])
  const before = proposeFlowChangeFromText({ workspace: base, request: 'Add a review by the dean before enroll the student' }).proposal
  assert.equal(before.blocked, false)
  assert.ok(before.workspace.graph.edges.some((edge) => edge.source === 'advisor' && edge.target === 'review-by-the-dean'))
})

test('activation needs an approved review of the same content by someone other than the author', () => {
  assert.equal(activateFlow({ workspace: base, review: null, actor: 'sam' }).errors[0].code, 'REVIEW_REQUIRED')
  const { review } = submitFlowForReview({ workspace: base, author: 'sam', at: '2026-12-04T10:00:00Z' })
  assert.equal(review.digest, digestFlowWorkspace(base))
  assert.equal(activateFlow({ workspace: base, review, actor: 'sam' }).errors[0].code, 'REVIEW_REQUIRED')
  assert.equal(decideFlowReview({ review, workspace: base, reviewer: 'sam', decision: 'approve', rationale: 'ok' }).errors[0].code, 'SELF_REVIEW')
  assert.equal(decideFlowReview({ review, workspace: base, reviewer: 'marcus', decision: 'approve' }).errors[0].code, 'RATIONALE_REQUIRED')
  const edited = updateFlowNode(base, 'done', { label: 'Closed' }).workspace
  assert.equal(decideFlowReview({ review, workspace: edited, reviewer: 'marcus', decision: 'approve', rationale: 'ok' }).errors[0].code, 'REVIEW_STALE')
  const approved = decideFlowReview({ review, workspace: base, reviewer: 'marcus', decision: 'approve', rationale: 'Gate is in place' }).review
  assert.equal(approved.status, 'approved')
  assert.equal(activateFlow({ workspace: edited, review: approved, actor: 'sam' }).errors[0].code, 'REVIEW_STALE')
  const { activation, errors } = activateFlow({ workspace: base, review: approved, actor: 'sam', at: '2026-12-04T11:00:00Z' })
  assert.deepEqual(errors, [])
  assert.equal(activation.reviewedBy, 'marcus')
})

test('a draft that bypasses an approval cannot be sent for review or activated, even with a forged approval', () => {
  const around = connectFlowNodes(base, { source: 'request', target: 'enroll' }).workspace
  assert.equal(submitFlowForReview({ workspace: around, author: 'sam' }).errors[0].code, 'DRAFT_INVALID')
  const forged = { status: 'approved', digest: digestFlowWorkspace(around), author: 'sam', decisions: [{ reviewer: 'marcus', decision: 'approve' }] }
  assert.ok(activateFlow({ workspace: around, review: forged, actor: 'sam' }).errors.some((error) => error.code === 'DRAFT_INVALID'))
})
