import { createHash, randomUUID } from 'node:crypto'
import { canonicalJson } from '@highered/demo-state'
import {
  activateFlow, advanceFlowDesignerSimulation, applyFlowChangeProposal, checkFlowApprovalGates, createFlowDesignerSimulation,
  createFlowDesignerWorkspace, decideFlowReview, diffFlowDesignerWorkspaces, proposeFlowChangeFromText, submitFlowForReview, validateFlowDesignerWorkspace,
} from '@highered/flow-designer'
import { createEvent } from '../../../src/contracts/event.js'
import { WORKFLOW_CONTRACT_VERSION, WORKFLOW_CONTROL_POLICY as POLICY, WORKFLOW_DICTIONARY, WORKFLOW_EVENT_TYPE, WORKFLOW_LIMITS, WORKFLOW_STORE_KEY, validateWorkflowDefinition, workflowPathProblems } from '../../../src/contracts/workflow.js'

export class WorkflowError extends Error {
  constructor(code, message, status = 400, details) { super(message); this.name = 'WorkflowError'; this.code = code; this.status = status; this.details = details }
}
const fail = (code, message, status, details) => { throw new WorkflowError(code, message, status, details) }
const clone = value => JSON.parse(JSON.stringify(value))
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const hash = value => createHash('sha256').update(canonicalJson(value)).digest('hex')
const validId = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,119}$/.test(value)
const person = actor => actor?.id && (!actor.kind || actor.kind === 'person')
export const workflowAuthor = actor => Boolean(person(actor) && POLICY.authorRoles.some(role => actor.roles?.includes(role)))
export const workflowReviewer = actor => Boolean(person(actor) && POLICY.reviewerRoles.some(role => actor.roles?.includes(role)))
const requireAuthor = actor => { if (!workflowAuthor(actor)) fail('WORKFLOW_AUTHOR_REQUIRED', 'A workflow author must perform this action.', 403) }
const requireReviewer = actor => { if (!workflowReviewer(actor)) fail('WORKFLOW_REVIEWER_REQUIRED', 'An independent workflow reviewer must decide.', 403) }
const strict = (body, fields) => { if (!plain(body) || Object.keys(body).some(key => !fields.includes(key))) fail('WORKFLOW_INPUT_INVALID', 'Unsupported workflow request fields.') }
const nonempty = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max
const revision = (record, expected) => { if (!Number.isSafeInteger(expected) || expected !== record.revision) fail('WORKFLOW_CHANGED', 'This version changed. Read the current version before continuing.', 409) }

/** A definition registry. Activation records reviewed configuration; it never runs graph effects or outbound calls. */
export const createWorkflowRegistry = ({ storage, audit, auditEntryFor = id => audit.entries().find(entry => entry.event.id === id), workUnits, now = () => new Date().toISOString(), recentStepUp = () => false } = {}) => {
  if (!storage || !audit?.append || !Array.isArray(workUnits)) throw new TypeError('Workflow registry needs durable storage, audit and a work-unit registry.')
  const unitIds = workUnits.map(unit => unit.id)
  const definitionProblems = workspace => { const errors = validateWorkflowDefinition(workspace, { workUnitIds: unitIds }); return errors.length ? errors : validateFlowDesignerWorkspace(workspace) }
  const completeProblems = workspace => { const errors = definitionProblems(workspace); return errors.length ? errors : [...workflowPathProblems(workspace), ...checkFlowApprovalGates(workspace).map(item => item.code)] }
  const validDefinition = workspace => { const errors = definitionProblems(workspace); if (errors.length) fail('WORKFLOW_DEFINITION_INVALID', 'The workflow definition needs correction.', 422, { errors }) }
  const checked = workspace => { const errors = completeProblems(workspace); if (errors.length) fail('WORKFLOW_CHECK_FAILED', 'Connect every path and preserve all required approval gates.', 422, { errors }) }
  const load = () => {
    const raw = storage.getItem(WORKFLOW_STORE_KEY)
    if (raw === null || raw === undefined) return { version: 1, drafts: [], reviews: [], active: [] }
    if (Buffer.byteLength(raw, 'utf8') > WORKFLOW_LIMITS.storeBytes) fail('WORKFLOW_STORE_CORRUPT', 'The workflow store exceeds its supported bound.', 500)
    let state
    try { state = JSON.parse(raw) } catch { fail('WORKFLOW_STORE_CORRUPT', 'The workflow store is unreadable. Restore it before continuing.', 500) }
    if (!plain(state) || state.version !== 1 || !['drafts', 'reviews', 'active'].every(key => Array.isArray(state[key])) || state.drafts.length > WORKFLOW_LIMITS.drafts) fail('WORKFLOW_STORE_CORRUPT', 'The workflow store has an invalid shape.', 500)
    const ids = new Set()
    for (const draft of state.drafts) {
      if (!plain(draft) || !validId(draft.id) || ids.has(draft.id) || !nonempty(draft.authorId, 240) || !Number.isSafeInteger(draft.revision) || draft.revision < 1 || draft.workspace?.id !== draft.id || validateWorkflowDefinition(draft.workspace).length || hash(draft.workspace) !== draft.digest || !['draft', 'in_review', 'approved', 'rejected', 'active'].includes(draft.status) || !draft.creationAudit?.id) fail('WORKFLOW_STORE_CORRUPT', 'A stored workflow definition is malformed.', 500)
      ids.add(draft.id)
    }
    const reviewIds = new Set()
    for (const review of state.reviews) {
      if (!plain(review) || !validId(review.id) || reviewIds.has(review.id) || !ids.has(review.draftId) || !nonempty(review.authorId, 240) || review.authorId !== state.drafts.find(d => d.id === review.draftId)?.authorId || review.workspace?.id !== review.draftId || !Number.isSafeInteger(review.revision) || review.revision < 1 || !['in_review', 'approved', 'rejected'].includes(review.status) || validateWorkflowDefinition(review.workspace).length || hash(review.workspace) !== review.digest || !review.submissionAudit?.id) fail('WORKFLOW_STORE_CORRUPT', 'A stored workflow review is malformed.', 500)
      reviewIds.add(review.id)
    }
    for (const active of state.active) if (!plain(active) || !ids.has(active.draftId) || !reviewIds.has(active.reviewId) || !Number.isSafeInteger(active.version) || active.version < 1 || validateWorkflowDefinition(active.workspace).length || active.workspace.id !== active.draftId || hash(active.workspace) !== active.digest || !active.activationAudit?.id) fail('WORKFLOW_STORE_CORRUPT', 'A stored active workflow is malformed.', 500)
    return state
  }
  // Refuse malformed persisted data at startup; absence alone means an empty registry.
  load()
  const proof = (ref, operation, actorId, draftId, digest, reviewId) => {
    const entry = ref?.id && auditEntryFor(ref.id)
    if (!entry || entry.hash !== ref.hash || entry.event.type !== WORKFLOW_EVENT_TYPE || entry.event.actor.id !== actorId || entry.event.payload.operation !== operation || entry.event.payload.workflowId !== draftId || (digest && entry.event.payload.digest !== digest) || (reviewId && entry.event.payload.reviewId !== reviewId)) fail('WORKFLOW_AUDIT_UNAVAILABLE', 'The workflow authority cannot be verified from the durable audit ledger.', 503)
  }
  const draftOf = (state, actor, id) => {
    requireAuthor(actor)
    const draft = state.drafts.find(item => item.id === id && item.authorId === actor.id)
    if (!draft) fail('WORKFLOW_NOT_FOUND', 'No workflow draft is available.', 404)
    proof(draft.creationAudit, 'create', draft.authorId, draft.id)
    return draft
  }
  const editable = draft => { if (draft.status === 'in_review') fail('WORKFLOW_IN_REVIEW', 'The submitted version is locked until its review is decided.', 409) }
  const noPending = draft => { if (draft.pendingChange) fail('WORKFLOW_CHANGE_PENDING', 'Apply or discard the proposed change first.', 409) }
  const touch = draft => { draft.revision += 1; draft.updatedAt = now() }
  const invalidate = draft => { draft.status = 'draft'; draft.reviewId = null; draft.simulation = null; draft.pendingChange = null }
  const publicDraft = (state, draft) => ({
    id: draft.id, authorId: draft.authorId, revision: draft.revision, status: draft.status, digest: draft.digest, workspace: clone(draft.workspace),
    checks: { problems: completeProblems(draft.workspace) }, createdAt: draft.createdAt, updatedAt: draft.updatedAt, simulation: draft.simulation ? clone(draft.simulation) : null,
    pendingChange: draft.pendingChange ? { id: draft.pendingChange.id, request: draft.pendingChange.proposal.request, changes: clone(draft.pendingChange.proposal.changes), blocked: draft.pendingChange.proposal.blocked, checks: clone(draft.pendingChange.proposal.checks) } : null,
    review: draft.reviewId ? publicReview(state.reviews.find(item => item.id === draft.reviewId)) : null,
    activeVersions: state.active.filter(item => item.draftId === draft.id).map(({ version, digest, activatedAt, activatedBy, reviewId }) => ({ version, digest, activatedAt, activatedBy, reviewId })),
  })
  const publicReview = review => review ? ({ id: review.id, draftId: review.draftId, title: review.workspace.title, authorId: review.authorId, revision: review.revision, status: review.status, digest: review.digest, workspace: clone(review.workspace), changes: clone(review.changes), simulation: clone(review.simulation), submittedAt: review.submittedAt, decision: review.decision ? clone(review.decision) : null, contractVersion: WORKFLOW_CONTRACT_VERSION }) : null
  const transact = (operation, actor, update) => {
    const run = () => {
      // The trusted ledger reader validates current durable authority even for the first creation.
      auditEntryFor(null)
      const state = load(), changed = update(state)
      const { draft, review, active } = changed
      if (Buffer.byteLength(JSON.stringify(state), 'utf8') + 2048 > WORKFLOW_LIMITS.storeBytes) fail('WORKFLOW_CAPACITY', 'The workflow registry is full; ask its owner to review retention.', 409)
      const event = createEvent({ type: WORKFLOW_EVENT_TYPE, actor: { kind: 'person', id: actor.id }, at: now(), entityRefs: [{ type: 'workflow', id: draft.id }], policyVersions: [{ id: POLICY.id, version: POLICY.version }],
        // This is an authorized transition attempt. A persisted record binds its successful commit to this entry.
        payload: { operation, workflowId: draft.id, revision: draft.revision, digest: draft.digest, ...(review ? { reviewId: review.id } : {}), ...(active ? { activeVersion: active.version } : {}) } })
      const entry = audit.append({ event }), ref = { id: event.id, hash: entry.hash }
      // Audit append may report a memory entry after a failed save: require its durable proof before any state write.
      proof(ref, operation, actor.id, draft.id, draft.digest, review?.id)
      if (operation === 'create') draft.creationAudit = ref
      if (operation === 'submit') review.submissionAudit = ref
      if (operation === 'approve' || operation === 'reject') review.decisionAudit = ref
      if (active) active.activationAudit = ref
      draft.lastAudit = ref
      storage.setItem(WORKFLOW_STORE_KEY, JSON.stringify(state))
      return changed.output(state)
    }
    return storage.withLock ? storage.withLock(WORKFLOW_STORE_KEY, run) : run()
  }
  const changeDraft = (operation, actor, id, body, fields, edit) => {
    requireAuthor(actor); strict(body, fields)
    return transact(operation, actor, state => {
      const draft = draftOf(state, actor, id); revision(draft, body.baseRevision); editable(draft)
      edit(draft, state); touch(draft)
      return { draft, output: s => ({ draft: publicDraft(s, draft) }) }
    })
  }
  return {
    list(actor) {
      requireAuthor(actor)
      const state = load()
      return { drafts: state.drafts.filter(d => d.authorId === actor.id).map(d => { proof(d.creationAudit, 'create', d.authorId, d.id); return { id: d.id, title: d.workspace.title, revision: d.revision, status: d.status, updatedAt: d.updatedAt } }), dictionary: WORKFLOW_DICTIONARY, policy: POLICY, limits: WORKFLOW_LIMITS }
    },
    get(actor, id) { const state = load(); return { draft: publicDraft(state, draftOf(state, actor, id)), dictionary: WORKFLOW_DICTIONARY } },
    create(actor, body) {
      requireAuthor(actor); strict(body, ['title']); if (!nonempty(body.title, 160)) fail('WORKFLOW_NAME_REQUIRED', 'Enter a workflow name of at most 160 characters.')
      return transact('create', actor, state => {
        if (state.drafts.length >= WORKFLOW_LIMITS.drafts) fail('WORKFLOW_CAPACITY', 'The workflow registry is full.', 409)
        const id = `wf-${randomUUID()}`
        const { workspace } = createFlowDesignerWorkspace({ id, title: body.title.trim(), nodes: [{ id: 'start', label: 'Start', kind: 'start' }, { id: 'prepare', label: 'Prepare request', kind: 'task' }, { id: 'review', label: 'Approve request', kind: 'approval' }, { id: 'end', label: 'Finish', kind: 'end' }], edges: [{ id: 'e1', source: 'start', target: 'prepare', label: 'then' }, { id: 'e2', source: 'prepare', target: 'review', label: 'then' }, { id: 'e3', source: 'review', target: 'end', label: 'then' }], policies: [{ kind: 'approval-gate', nodeId: 'review' }] })
        const draft = { id, authorId: actor.id, workspace, digest: hash(workspace), revision: 1, status: 'draft', simulation: null, pendingChange: null, reviewId: null, createdAt: now(), updatedAt: now() }
        state.drafts.push(draft); return { draft, output: s => ({ draft: publicDraft(s, draft) }) }
      })
    },
    edit(actor, id, body) {
      return changeDraft('edit', actor, id, body, ['baseRevision', 'workspace'], draft => {
        validDefinition(body.workspace)
        if (body.workspace.id !== draft.id || canonicalJson(body.workspace.policies) !== canonicalJson(draft.workspace.policies)) fail('WORKFLOW_POLICY_IMMUTABLE', 'The workflow identity and required gate policies cannot be replaced.')
        draft.workspace = clone(body.workspace); draft.digest = hash(draft.workspace); invalidate(draft)
      })
    },
    propose(actor, id, body) {
      return changeDraft('change-proposed', actor, id, body, ['baseRevision', 'text'], draft => {
        if (!nonempty(body.text, WORKFLOW_LIMITS.requestText)) fail('WORKFLOW_REQUEST_INVALID', 'Describe a change in at most 280 characters.')
        const made = proposeFlowChangeFromText({ workspace: draft.workspace, request: body.text })
        if (made.errors.length) fail('WORKFLOW_CHANGE_UNSUPPORTED', 'The change could not be proposed safely.', 422, { errors: made.errors })
        const errors = definitionProblems(made.proposal.workspace)
        if (errors.length) fail('WORKFLOW_CHANGE_INVALID', 'The proposed definition is invalid.', 422, { errors })
        draft.pendingChange = { id: `wfc-${randomUUID()}`, baseRevision: draft.revision + 1, digest: draft.digest, proposal: clone(made.proposal) }
      })
    },
    apply(actor, id, changeId, body) {
      return changeDraft('change-applied', actor, id, body, ['baseRevision'], draft => {
        const candidate = draft.pendingChange
        if (!candidate || candidate.id !== changeId || candidate.baseRevision !== draft.revision || candidate.digest !== draft.digest) fail('WORKFLOW_CHANGE_STALE', 'This change proposal is no longer current.', 409)
        const result = applyFlowChangeProposal({ workspace: draft.workspace, proposal: candidate.proposal })
        if (result.errors.length) fail('WORKFLOW_CHANGE_BLOCKED', 'This proposal cannot be applied.', 422, { errors: result.errors })
        validDefinition(result.workspace); checked(result.workspace)
        draft.workspace = clone(result.workspace); draft.digest = hash(draft.workspace); invalidate(draft)
      })
    },
    discard(actor, id, changeId, body) {
      return changeDraft('change-discarded', actor, id, body, ['baseRevision'], draft => {
        if (draft.pendingChange?.id !== changeId) fail('WORKFLOW_CHANGE_STALE', 'This proposal is no longer current.', 409)
        draft.pendingChange = null
      })
    },
    simulate(actor, id, body) {
      return changeDraft('simulate', actor, id, body, ['baseRevision', 'scenario'], draft => {
        noPending(draft); checked(draft.workspace)
        if (!['approve', 'decline'].includes(body.scenario)) fail('WORKFLOW_SCENARIO_INVALID', 'Choose an approved or declined simulation outcome.')
        let run = createFlowDesignerSimulation({ workspace: draft.workspace }).simulation
        const trace = []
        while (run.state !== 'complete') {
          if (trace.length >= WORKFLOW_LIMITS.nodes) fail('WORKFLOW_SIMULATION_BOUNDED', 'The simulation exceeded its step bound.', 422)
          const node = draft.workspace.graph.nodes.find(item => item.id === run.pendingNodeIds[0])
          if (node.kind === 'approval' && body.scenario === 'decline') { trace.push({ nodeId: node.id, label: node.label, outcome: 'declined' }); break }
          const next = advanceFlowDesignerSimulation({ workspace: draft.workspace, simulation: run, evaluateNode: ({ node }) => ({ simulated: true, outcome: node.kind === 'approval' ? 'approved' : 'observed', ...(node.elementId ? { workUnitId: node.elementId } : {}) }) })
          if (next.errors.length) fail('WORKFLOW_SIMULATION_INVALID', 'The simulation could not continue.', 422)
          trace.push({ nodeId: node.id, label: node.label, outcome: node.kind === 'approval' ? 'approved' : 'simulated' }); run = next.simulation
        }
        invalidate(draft)
        draft.simulation = { digest: draft.digest, at: now(), scenario: body.scenario, outcome: body.scenario === 'decline' && trace.some(item => item.outcome === 'declined') ? 'declined' : 'complete', trace, effectsExecuted: 0 }
      })
    },
    submit(actor, id, body) {
      requireAuthor(actor); strict(body, ['baseRevision'])
      return transact('submit', actor, state => {
        const draft = draftOf(state, actor, id); revision(draft, body.baseRevision); editable(draft); noPending(draft); checked(draft.workspace)
        if (!draft.simulation || draft.simulation.digest !== draft.digest) fail('WORKFLOW_SIMULATION_REQUIRED', 'Simulate the current definition before submitting it.', 409)
        const local = submitFlowForReview({ workspace: draft.workspace, author: actor.id, at: now() })
        if (local.errors.length) fail('WORKFLOW_CHECK_FAILED', 'The definition cannot be reviewed.', 422)
        const prior = state.active.filter(item => item.draftId === id).at(-1)?.workspace || { graph: { nodes: [], edges: [] } }
        draft.status = 'in_review'; touch(draft)
        const review = { id: `wfr-${randomUUID()}`, draftId: id, authorId: actor.id, revision: 1, draftRevision: draft.revision, digest: draft.digest, workspace: clone(draft.workspace), simulation: clone(draft.simulation), changes: diffFlowDesignerWorkspaces(prior, draft.workspace), localReview: local.review, policyVersion: POLICY.version, status: 'in_review', submittedAt: now(), decision: null }
        draft.reviewId = review.id; state.reviews.push(review)
        return { draft, review, output: s => ({ draft: publicDraft(s, draft), review: publicReview(review) }) }
      })
    },
    review(actor, id) {
      if (!workflowReviewer(actor) && !workflowAuthor(actor)) fail('WORKFLOW_REVIEWER_REQUIRED', 'A workflow participant must read this review.', 403)
      const state = load(), review = state.reviews.find(item => item.id === id)
      if (!review || (!workflowReviewer(actor) && review.authorId !== actor.id)) fail('WORKFLOW_NOT_FOUND', 'No workflow review is available.', 404)
      proof(review.submissionAudit, 'submit', review.authorId, review.draftId, review.digest, review.id)
      return { review: publicReview(review), dictionary: WORKFLOW_DICTIONARY }
    },
    inbox(actor) {
      if (!workflowReviewer(actor)) return { queue: [], recent: [] }
      const state = load(), reviews = state.reviews.filter(item => item.authorId !== actor.id)
      for (const review of reviews) proof(review.submissionAudit, 'submit', review.authorId, review.draftId, review.digest, review.id)
      return { queue: reviews.filter(item => item.status === 'in_review').map(publicReview), recent: reviews.filter(item => item.status !== 'in_review').slice(-5).reverse().map(publicReview), dictionary: WORKFLOW_DICTIONARY }
    },
    decide(actor, id, decision, body) {
      requireReviewer(actor); strict(body, ['baseRevision', 'digest', 'rationale'])
      if (!['approve', 'reject'].includes(decision) || !nonempty(body.rationale, 500)) fail('WORKFLOW_DECISION_INVALID', 'Choose a decision and give a reason of at most 500 characters.')
      return transact(decision, actor, state => {
        const review = state.reviews.find(item => item.id === id)
        if (!review) fail('WORKFLOW_NOT_FOUND', 'No workflow review is available.', 404)
        if (review.authorId === actor.id) fail('WORKFLOW_SELF_REVIEW', 'An author cannot decide their own version.', 403)
        proof(review.submissionAudit, 'submit', review.authorId, review.draftId, review.digest, review.id)
        revision(review, body.baseRevision)
        const draft = state.drafts.find(item => item.id === review.draftId)
        if (review.status !== 'in_review' || draft.reviewId !== id || draft.status !== 'in_review' || draft.revision !== review.draftRevision || body.digest !== review.digest || draft.digest !== review.digest) fail('WORKFLOW_REVIEW_STALE', 'This is not the current submitted version.', 409)
        checked(review.workspace)
        const next = decideFlowReview({ review: review.localReview, workspace: review.workspace, reviewer: actor.id, decision, rationale: body.rationale, at: now() })
        if (next.errors.length) fail('WORKFLOW_REVIEW_STALE', 'This review cannot be decided.', 409)
        review.localReview = next.review; review.status = next.review.status; review.revision += 1; review.decision = { by: actor.id, at: now(), rationale: body.rationale.trim() }
        draft.status = review.status; touch(draft)
        return { draft, review, output: s => ({ draft: publicDraft(s, draft), review: publicReview(review) }) }
      })
    },
    activate(actor, id, body) {
      requireAuthor(actor); strict(body, ['baseRevision', 'digest'])
      if (!recentStepUp(actor)) fail('STEP_UP_REQUIRED', 'A recent verified second factor is required to activate a workflow.', 403)
      return transact('activate', actor, state => {
        const draft = draftOf(state, actor, id); revision(draft, body.baseRevision); noPending(draft); checked(draft.workspace)
        const review = state.reviews.find(item => item.id === draft.reviewId)
        if (draft.status !== 'approved' || !review || review.status !== 'approved' || review.digest !== draft.digest || body.digest !== draft.digest || review.policyVersion !== POLICY.version || review.decision?.by === actor.id || !review.decision?.by) fail('WORKFLOW_REVIEW_REQUIRED', 'Activation needs independent approval of this exact version.', 409)
        proof(review.decisionAudit, 'approve', review.decision.by, id, draft.digest, review.id)
        const approved = activateFlow({ workspace: draft.workspace, review: review.localReview, actor: actor.id, at: now() })
        if (approved.errors.length) fail('WORKFLOW_REVIEW_STALE', 'The approved version is no longer current.', 409)
        const versions = state.active.filter(item => item.draftId === id)
        if (versions.length >= WORKFLOW_LIMITS.versions) fail('WORKFLOW_CAPACITY', 'The retained version limit is reached; ask the workflow owner to review retention.', 409)
        const active = { id: `wfv-${randomUUID()}`, draftId: id, version: versions.length + 1, digest: draft.digest, workspace: clone(draft.workspace), reviewId: review.id, reviewedBy: review.decision.by, activatedBy: actor.id, activatedAt: now() }
        state.active.push(active); draft.status = 'active'; touch(draft)
        return { draft, review, active, output: s => ({ draft: publicDraft(s, draft), active: clone(active), notice: 'The reviewed definition is active. No workflow steps or college record changes were executed.' }) }
      })
    },
  }
}
