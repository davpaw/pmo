import { evaluatePolicies, explainDecision } from '@highered/policy-engine'
import { canonicalJson, getAuditLog, sha256Hex } from '@highered/demo-state'
import { getAgent, getAgentForWorkUnit } from '../../../src/contracts/agent.js'
import { createEvent } from '../../../src/contracts/event.js'
import { validateIntent } from '../../../src/contracts/intent.js'
import { authorizeGatewayMcpRequest } from '../../../src/contracts/gw-mcp.js'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { canTransitionProposal, createProposal, validateProposal } from '../../../src/contracts/proposal.js'
import { REDACTED } from './free-text.js'

/**
 * Proposal lifecycle and execution gate.
 *
 *   drafted -> policy_checked -> [simulated] -> awaiting_approval -> approved
 *           -> executed -> observed            (rejected | expired | rolled_back)
 *
 * This service is the only path from a proposal to a record change:
 * - agents draft and submit; only a person (or system) can approve or execute;
 * - policy is evaluated by @highered/policy-engine, and re-evaluated at the
 *   moment of execution so a policy change after approval still blocks it;
 * - execution also passes the GW MCP gateway with a grant derived from the
 *   approved proposal, so authentication, scope, and step-up apply too;
 * - a person can revise an awaiting proposal in place: the id stays, the version
 *   advances, policy is re-evaluated, approvals reset, and each version records
 *   who wrote it;
 * - every move is appended to the hash-chained audit log.
 * It stores nothing outside the injected audit log; `snapshot()` and
 * `restore()` let a host persist proposals wherever it likes.
 */

export class ProposalError extends Error {
  constructor(code, message, details = {}) {
    super(message)
    this.name = 'ProposalError'
    this.code = code
    this.details = details
  }
}

const HOUR = 3_600_000
const EXPIRABLE = Object.freeze(['drafted', 'policy_checked', 'simulated', 'awaiting_approval', 'approved'])
const clone = (value) => JSON.parse(JSON.stringify(value))
const text = (value) => String(value ?? '').trim()
const plus = (iso, ms) => new Date(Date.parse(iso) + ms).toISOString()
const fail = (code, message, details) => { throw new ProposalError(code, message, details) }

/** Agents reachable from `agentId` by following registered hand-offs. */
const reachableAgents = (agentId) => {
  const seen = new Set()
  const queue = [agentId]
  while (queue.length) {
    for (const next of getAgent(queue.shift())?.handoffs || []) {
      if (!seen.has(next)) { seen.add(next); queue.push(next) }
    }
  }
  return seen
}

const summarizeDecision = (decision) => ({
  outcome: decision.outcome,
  executable: decision.executable,
  requiredApprovals: decision.requiredApprovals.map(({ role, satisfiedBy }) => ({ role, satisfiedBy })),
  requiredConsents: decision.requiredConsents,
  denials: decision.denials.map(({ code, reason }) => ({ code, reason })),
  explanation: explainDecision(decision),
})

/**
 * @param {object} options
 * @param {object[]} options.policies active shared policies; may be a function returning them so changes take effect immediately
 * @param {{ append: Function }} [options.audit] audit log; defaults to the shared log
 * @param {() => string} [options.now] clock returning an ISO timestamp
 * @param {number} [options.proposalTtlMs] how long an unapproved proposal stays open
 * @param {number} [options.executeWindowMs] how long an approval stays executable
 * @param {number} [options.approvalDueMs] how long an approver has before the task is overdue
 * @param {Record<string, string>} [options.escalationRoles] role to escalate to, by approver role
 * @param {string} [options.escalationFallbackRole]
 * @param {ReturnType<import('./free-text.js').createFreeTextStore>} [options.freeText] where rationales, error messages and
 *   outcomes are kept. With a store, the ledger holds only a reference and a hash for each (step 3.5.4) and the text can be
 *   redacted without breaking the chain. Without one the text stays in the ledger entry, as in the local-only demo, whose
 *   ledger lives in the person's own browser and is never served to anyone else.
 */
export const createProposalService = ({
  policies = [],
  audit = null,
  factsProvider = null,
  now = () => new Date().toISOString(),
  workUnits = GW_MCP_WORK_UNIT_REGISTRY,
  proposalTtlMs = 168 * HOUR,
  executeWindowMs = 24 * HOUR,
  approvalDueMs = 48 * HOUR,
  escalationRoles = {},
  escalationFallbackRole = 'institution-admin',
  freeText = null,
} = {}) => {
  const log = audit || getAuditLog()
  const records = new Map()

  /**
   * The ledger fields for a piece of free text, and its reference. With a store the text is kept there and the fields are
   * `<name>Ref` and `<name>Hash`; without one they are the text itself under `<name>`.
   */
  const keepText = (name, value, kind, record, inline = value) => {
    if (!freeText) return { fields: { [name]: inline }, ref: null }
    const kept = freeText.keep(value, { kind, owner: { type: 'proposal', id: record.id } })
    return { fields: freeText.fields(name, kept), ref: kept.ref }
  }
  const activePolicies = () => (typeof policies === 'function' ? policies() : policies)

  const entityRefs = (record) => [
    { type: 'proposal', id: record.id },
    ...(record.intent.subject.id ? [{ type: 'person', id: record.intent.subject.id }] : []),
    ...record.intent.targetEntities.map(({ type, id }) => ({ type, id })),
  ]

  const emit = (record, type, actor, { decision = null, payload = {} } = {}) => log.append({
    event: createEvent({
      type,
      entityRefs: entityRefs(record),
      actor,
      at: now(),
      causedBy: { intentId: record.intentId, proposalId: record.id },
      policyVersions: record.decision?.policyVersions || [],
      payload: { status: record.status, ...payload },
    }),
    decision: decision ? summarizeDecision(decision) : null,
  })

  const move = (record, status, actor, { detail = '', decision = null, payload = {}, rationale = null } = {}) => {
    if (!canTransitionProposal(record.status, status)) {
      fail('INVALID_TRANSITION', `A proposal cannot move from ${record.status} to ${status}.`, { from: record.status, to: status })
    }
    const note = rationale === null ? null : keepText('rationale', rationale, 'rationale', record)
    record.status = status
    record.history.push({ status, at: now(), actor, ...(detail ? { detail } : {}), ...(note?.ref ? { textRef: note.ref } : {}) })
    emit(record, `proposal.${status}`, actor, { decision, payload: { ...payload, ...(note?.fields || {}) } })
  }

  const sweep = (record) => {
    if (EXPIRABLE.includes(record.status) && Date.parse(now()) >= Date.parse(record.expiresAt)) {
      move(record, 'expired', { kind: 'system', id: 'proposal-service' }, { detail: 'Passed its expiry time.' })
    }
    return record
  }

  const lookup = (id) => {
    const record = records.get(id)
    if (!record) fail('PROPOSAL_NOT_FOUND', `No proposal ${id}.`)
    return sweep(record)
  }

  const evaluate = (record, approvals = record.approvals) => evaluatePolicies({
    policies: activePolicies(),
    proposal: record,
    now: now(),
    workUnits,
    context: {
      // Caller facts first, so they can never override who the subject is, what was
      // consented to, or which approvals exist.
      ...record.facts,
      subject: record.intent.subject,
      actor: { id: record.agentId, roles: [] },
      consent: { scopes: record.intent.consentScopes },
      approvals,
    },
  })

  const syncTasks = (record) => {
    record.approvalTasks.forEach((task, index) => {
      const required = record.decision.requiredApprovals[index]
      task.status = required?.satisfiedBy ? 'satisfied' : 'open'
      task.satisfiedBy = required?.satisfiedBy ?? null
    })
  }

  const requirePerson = (actor, what) => {
    if (!text(actor?.id) || (actor.kind !== undefined && actor.kind !== 'person' && !(what === 'reject a proposal' && actor.kind === 'system'))) fail('HUMAN_REQUIRED', `Only a person can ${what}; agents may only propose.`)
  }

  const requireRationale = (rationale, what) => {
    if (!text(rationale)) fail('RATIONALE_REQUIRED', `Record a rationale to ${what}.`)
  }

  const view = (record) => clone(record)

  const openTasks = (record, decision) => {
    const created = now()
    return decision.requiredApprovals.map((required, index) => {
      const amount = Number(record.steps[required.stepIndex].payload?.amount)
      return {
        id: `${record.id}:task-${index + 1}`,
        proposalId: record.id,
        stepIndex: required.stepIndex,
        workUnitId: record.steps[required.stepIndex].workUnitId,
        policyId: required.policyId,
        role: required.role,
        requiredLimit: Number.isFinite(amount) ? amount : null,
        createdAt: created,
        dueAt: plus(created, approvalDueMs),
        escalatedTo: null,
        status: 'open',
        satisfiedBy: null,
      }
    })
  }

  const service = {
    /** Trusted host only: changed measurements or policy requirements invalidate approvals, never client-supplied facts. */
    refreshFacts(id, facts = {}) {
      const record = lookup(id)
      if (!['policy_checked', 'simulated', 'awaiting_approval', 'approved'].includes(record.status)) return view(record)
      const before = canonicalJson({ server: record.facts.server || {}, serverByStep: record.facts.serverByStep || null, versions: record.decision?.policyVersions })
      record.facts = { ...record.facts, server: clone(facts.server || {}), serverByStep: clone(facts.serverByStep || null) }
      let decision = evaluate(record)
      const changed = before !== canonicalJson({ server: record.facts.server || {}, serverByStep: record.facts.serverByStep || null, versions: decision.policyVersions })
      if (changed) record.evidenceVersion = (record.evidenceVersion || 0) + 1
      if (changed && record.approvals.length) { record.approvals = []; decision = evaluate(record) }
      record.decision = decision
      if (decision.denials.length || (record.status === 'approved' && !decision.executable)) {
        move(record, 'rejected', { kind: 'system', id: 'policy-engine' }, { decision, detail: 'Current policy or authoritative evidence requires a new review.' })
      } else if (record.status === 'awaiting_approval') {
        if (changed) record.approvalTasks = openTasks(record, decision)
        syncTasks(record)
      }
      if (changed) emit(record, 'proposal.evidence_refreshed', { kind: 'system', id: 'policy-engine' }, { decision })
      return view(record)
    },
    /**
     * An agent turns an Intent into a draft proposal. Nothing is changed.
     *
     * `handoffs` (`{ agentId, workUnitIds }[]`) declares steps that other agents
     * prepared. Each must be owned by that agent, who must be reachable from the
     * proposing agent through registered hand-offs; the grant covers this
     * proposal only.
     */
    draft({ intent, agentId, steps, rationale, citations = [], facts = {}, handoffs = [] } = {}) {
      const intentErrors = validateIntent(intent)
      if (intentErrors.length) fail('INTENT_INVALID', intentErrors.join('; '), { errors: intentErrors })
      const registered = getAgent(agentId)
      if (!registered) fail('AGENT_UNKNOWN', `${agentId} is not a registered agent.`)
      const reachable = reachableAgents(agentId)
      for (const handoff of handoffs) {
        if (!reachable.has(handoff.agentId)) fail('HANDOFF_NOT_ALLOWED', `${agentId} has no registered hand-off to ${handoff.agentId}.`, { agentId: handoff.agentId })
        for (const workUnitId of handoff.workUnitIds || []) {
          if (getAgentForWorkUnit(workUnitId)?.id !== handoff.agentId) fail('HANDOFF_NOT_OWNED', `${handoff.agentId} does not own ${workUnitId}.`, { workUnitId })
        }
      }
      const agent = { ...registered, handoffWorkUnits: [...new Set(handoffs.flatMap((handoff) => handoff.workUnitIds || []))] }
      const createdAt = now()
      const proposal = createProposal({ intentId: intent.id, agentId, steps, rationale, citations, createdAt })
      const errors = validateProposal(proposal, { workUnits, agent })
      if (errors.length) fail('PROPOSAL_INVALID', errors.join('; '), { errors })
      const record = {
        ...proposal,
        intent: { subject: clone(intent.subject), targetEntities: clone(intent.targetEntities), consentScopes: [...intent.consentScopes] },
        facts: clone(facts),
        handoffs: clone(handoffs),
        decision: null,
        simulation: null,
        approvals: [],
        approvalTasks: [],
        execution: null,
        version: 1,
        versions: [{ version: 1, at: createdAt, actor: { kind: 'agent', id: agentId }, rationale: proposal.rationale, steps: clone(proposal.steps) }],
        expiresAt: plus(createdAt, proposalTtlMs),
      }
      records.set(record.id, record)
      emit(record, 'proposal.drafted', { kind: 'agent', id: agentId }, { payload: { handoffs: record.handoffs } })
      return view(record)
    },

    /** Evaluate policy for the current facts. Denial rejects; anything else waits at policy_checked. */
    checkPolicy(id, { facts = {} } = {}) {
      const record = lookup(id)
      if (!['drafted', 'policy_checked', 'simulated'].includes(record.status)) {
        fail('INVALID_TRANSITION', `Policy cannot be checked while the proposal is ${record.status}.`)
      }
      record.facts = { ...record.facts, ...clone(facts) }
      const decision = evaluate(record, [])
      record.decision = decision
      const system = { kind: 'system', id: 'policy-engine' }
      if (record.status === 'drafted') move(record, 'policy_checked', system, { decision })
      else emit(record, 'proposal.policy_rechecked', system, { decision })
      if (decision.outcome === 'deny') {
        move(record, 'rejected', system, { detail: decision.denials[0]?.reason || 'Denied by policy.', decision })
      }
      return view(record)
    },

    /** Attach a non-mutating simulation (scenarios, impacts, violations) for approvers to read. */
    simulate(id, simulation = {}) {
      const record = lookup(id)
      if (record.status !== 'policy_checked') fail('INVALID_TRANSITION', `Only a policy-checked proposal can be simulated, not ${record.status}.`)
      record.simulation = {
        scenarios: clone(simulation.scenarios || []),
        impacts: clone(simulation.impacts || {}),
        violations: clone(simulation.violations || []),
        at: now(),
      }
      move(record, 'simulated', { kind: 'system', id: 'simulator' }, { payload: { violations: record.simulation.violations.length } })
      return view(record)
    },

    /** Put the proposal in front of its approvers, or approve it outright when policy allows. */
    submitForApproval(id) {
      const record = lookup(id)
      if (!['policy_checked', 'simulated'].includes(record.status)) {
        fail('INVALID_TRANSITION', `Only a policy-checked proposal can be submitted, not ${record.status}.`)
      }
      const decision = record.decision
      const agent = { kind: 'agent', id: record.agentId }
      if (decision.outcome === 'allow') {
        record.expiresAt = plus(now(), executeWindowMs)
        move(record, 'approved', { kind: 'system', id: 'policy-engine' }, { decision, detail: 'Policy allows this without a person.' })
        return view(record)
      }
      if (decision.outcome === 'require_consent') fail('CONSENT_REQUIRED', 'Record the required consent first.', { scopes: decision.requiredConsents })
      if (decision.outcome !== 'require_approval') {
        fail('RECOMMEND_ONLY', 'Policy allows AI to recommend this but not to submit it for execution; a person must act.', { explanation: explainDecision(decision) })
      }
      record.approvalTasks = openTasks(record, decision)
      move(record, 'awaiting_approval', agent, { decision, payload: { tasks: record.approvalTasks.length } })
      return view(record)
    },

    /**
     * A person records an approval. The approver must hold the required role (or
     * the escalation role once a task is escalated), stay within any delegated
     * limit, give a rationale, and pass the separation-of-duties policies.
     */
    approve(id, { actor, rationale } = {}) {
      requirePerson(actor, 'approve a proposal')
      requireRationale(rationale, 'approve')
      const record = lookup(id)
      if (record.status !== 'awaiting_approval') fail('NOT_AWAITING_APPROVAL', `The proposal is ${record.status}, not awaiting approval.`)

      const eligible = record.approvalTasks.filter((task) => task.status === 'open'
        && (!task.role || task.role === actor.role || (task.escalatedTo && task.escalatedTo === actor.role)))
      if (!eligible.length) fail('APPROVER_ROLE_MISMATCH', `${actor.id} does not hold a role this proposal is waiting on.`)
      const tooLarge = eligible.filter((task) => task.requiredLimit !== null && Number.isFinite(actor.approvalLimit) && task.requiredLimit > actor.approvalLimit)
      if (tooLarge.length === eligible.length) fail('APPROVAL_LIMIT_EXCEEDED', `${actor.id} may approve up to ${actor.approvalLimit}; this needs ${tooLarge[0].requiredLimit}.`)

      const target = eligible.find((task) => !tooLarge.includes(task))
      const approval = {
        kind: 'person',
        actorId: actor.id,
        role: target.role || actor.role || null,
        roles: [...(actor.roles || [])],
        rationale: text(rationale),
        at: now(),
        ...(target.role && target.role !== actor.role ? { viaEscalation: actor.role } : {}),
      }
      const decision = evaluate(record, [...record.approvals, approval])
      const refused = decision.requiredApprovals.flatMap((item) => item.rejected).find((item) => item.actorId === actor.id)
      if (refused) {
        emit(record, 'proposal.approval_rejected', { kind: 'person', id: actor.id }, { decision, payload: { policyId: refused.policyId } })
        fail('SEPARATION_OF_DUTIES', `${actor.id} cannot approve this (${refused.policyId}).`, { policyId: refused.policyId })
      }
      const priorCount = record.decision.requiredApprovals.filter((item) => item.satisfiedBy).length
      if (decision.requiredApprovals.some((item) => item.distinctGroup) && decision.requiredApprovals.filter((item) => item.satisfiedBy).length <= priorCount) {
        emit(record, 'proposal.approval_rejected', { kind: 'person', id: actor.id }, { decision, payload: { reason: 'independent approvers required' } })
        fail('SEPARATION_OF_DUTIES', 'Different people must fill the approval roles in this group.')
      }
      const note = keepText('rationale', approval.rationale, 'rationale', record)
      if (note.ref) approval.rationaleRef = note.ref
      record.approvals.push(approval)
      record.decision = decision
      syncTasks(record)
      emit(record, 'proposal.approval_recorded', { kind: 'person', id: actor.id }, { decision, payload: note.fields })
      if (decision.executable) {
        record.expiresAt = plus(now(), executeWindowMs)
        move(record, 'approved', { kind: 'person', id: actor.id }, { decision })
      }
      return view(record)
    },

    /** A person declines a proposal at any point before it runs. */
    reject(id, { actor, rationale } = {}) {
      requirePerson(actor, 'reject a proposal')
      requireRationale(rationale, 'reject')
      const record = lookup(id)
      move(record, 'rejected', { kind: 'person', id: actor.id }, { detail: text(rationale), rationale: text(rationale) })
      return view(record)
    },

    /**
     * A person changes an awaiting proposal in place. The id stays; the version
     * advances. Policy is evaluated again for the new steps, approvals given to
     * the previous version are discarded, a fresh set of approval tasks is
     * opened, and `versions` records each version with who wrote it. Nothing
     * changes unless the whole revision is valid and can still go to approval.
     *
     * @param {string} id the proposal being revised
     * @param {object} options
     * @param {object} options.actor the person revising
     * @param {string} options.rationale why
     * @param {object[]} options.steps the full replacement step list
     * @param {(proposal: object) => object} [options.simulate] returns a simulation for the revised proposal
     * @param {string} [options.label] how the change is described in history ("Revised", "Adjusted")
     */
    revise(id, { actor, rationale, steps, simulate = null, label = 'Revised' } = {}) {
      requirePerson(actor, 'revise a proposal')
      requireRationale(rationale, 'revise')
      const record = lookup(id)
      if (record.status !== 'awaiting_approval') fail('NOT_REVISABLE', `A proposal that is ${record.status.replace(/_/g, ' ')} cannot be revised; only one awaiting approval can.`)
      if (!Array.isArray(steps) || !steps.length) fail('NO_CHANGES', 'A revision needs the replacement steps.')

      const revisedSteps = clone(steps).map((step) => ({ reversible: true, payload: {}, ...step }))
      const candidate = { ...clone(record), steps: revisedSteps, approvals: [], approvalTasks: [] }
      const agent = { ...getAgent(record.agentId), handoffWorkUnits: [...new Set(record.handoffs.flatMap((handoff) => handoff.workUnitIds || []))] }
      const errors = validateProposal(candidate, { workUnits, agent })
      if (errors.length) fail('PROPOSAL_INVALID', errors.join('; '), { errors })
      const decision = evaluate(candidate, [])
      if (!['allow', 'deny', 'require_approval'].includes(decision.outcome)) {
        fail('REVISION_NOT_SUBMITTABLE', 'After this change the proposal could not go to approval.', { outcome: decision.outcome, explanation: explainDecision(decision) })
      }
      const simulation = simulate && decision.outcome !== 'deny' ? { ...clone(simulate(candidate)), at: now() } : null
      if (simulation) {
        simulation.scenarios = simulation.scenarios || []
        simulation.impacts = simulation.impacts || {}
        simulation.violations = simulation.violations || []
      }

      const person = { kind: 'person', id: actor.id }
      const note = keepText('rationale', text(rationale), 'rationale', record)
      const previous = record.version || 1
      const discarded = record.approvals.map(({ actorId, role, at }) => ({ actorId, role, at }))
      record.version = previous + 1
      record.versions = [...(record.versions || []), {
        version: record.version, at: now(), actor: person, rationale: text(rationale), steps: clone(revisedSteps),
        ...(note.ref ? { rationaleRef: note.ref } : {}),
        ...(discarded.length ? { approvalsDiscarded: discarded } : {}),
      }]
      record.steps = revisedSteps
      record.decision = decision
      record.simulation = simulation
      record.approvals = []
      record.approvalTasks = decision.outcome === 'require_approval' ? openTasks(record, decision) : []
      record.history.push({ status: record.status, at: now(), actor: person, detail: `${label} to version ${record.version}: ${text(rationale)}`, ...(note.ref ? { textRef: note.ref } : {}) })
      emit(record, 'proposal.revised', person, {
        decision,
        payload: { version: record.version, previousVersion: previous, ...note.fields, approvalsDiscarded: discarded.length },
      })
      if (decision.outcome === 'deny') {
        move(record, 'rejected', { kind: 'system', id: 'policy-engine' }, { detail: decision.denials[0]?.reason || 'Denied by policy.', decision })
      } else if (decision.outcome === 'allow') {
        record.expiresAt = plus(now(), executeWindowMs)
        move(record, 'approved', { kind: 'system', id: 'policy-engine' }, { decision, detail: 'Policy allows this without a person.' })
      }
      return view(record)
    },

    /**
     * What the gateway needs to allow an execute call. Null unless the proposal
     * is approved, unexpired, and policy still agrees.
     */
    getExecutionGrant(id) {
      const record = lookup(id)
      if (record.status !== 'approved') return null
      const decision = evaluate(record)
      if (!decision.executable) return null
      return {
        proposalId: record.id,
        status: record.status,
        workspaceIds: [...new Set(record.steps.map((step) => workUnits.find((unit) => unit.id === step.workUnitId)?.workspaceId))],
        workUnitIds: record.steps.map((step) => step.workUnitId),
        decision: { outcome: decision.outcome, executable: decision.executable, approvalsSatisfied: decision.approvalsSatisfied },
        approvedBy: record.approvals.map((approval) => approval.actorId),
        expiresAt: record.expiresAt,
        digest: sha256Hex(canonicalJson({ id: record.id, steps: record.steps, approvals: record.approvals.map(({ actorId, role }) => ({ actorId, role })) })),
      }
    },

    /**
     * Run an approved proposal. The executor does the actual work (the owning
     * service); this gate decides whether it may run. Policy is re-evaluated
     * now, and the call must pass the gateway for every workspace it touches.
     */
    async execute(id, { actor, session, executor, channel = 'web' } = {}) {
      requirePerson(actor, 'execute a proposal')
      if (typeof executor !== 'function') fail('EXECUTOR_REQUIRED', 'Execution needs an executor from the owning service.')
      const record = lookup(id)
      if (record.status !== 'approved') fail('NOT_APPROVED', `The proposal is ${record.status}; only an approved proposal can run.`)
      if (factsProvider) service.refreshFacts(id, await factsProvider(view(record), actor))
      const grant = service.getExecutionGrant(id)
      if (!grant) {
        emit(record, 'proposal.execution_blocked', { kind: 'person', id: actor.id }, { payload: { reason: 'policy no longer permits this' } })
        fail('POLICY_CHANGED', 'Policy no longer permits this proposal to run; it needs a new review.')
      }
      for (const workspaceId of grant.workspaceIds) {
        const authorization = authorizeGatewayMcpRequest({ session, workspaceId, channel, mode: 'execute_action', approvedProposal: grant, now: now() })
        if (!authorization.allowed) {
          emit(record, 'proposal.execution_blocked', { kind: 'person', id: actor.id }, { payload: { code: authorization.code, workspaceId } })
          fail(authorization.code, authorization.reason, { workspaceId })
        }
      }
      let result
      try {
        result = await executor({ proposal: view(record), grant })
      } catch (error) {
        const note = keepText('message', String(error?.message || error), 'message', record)
        const code = typeof error?.code === 'string' && /^[A-Za-z][A-Za-z0-9_.-]{0,59}$/.test(error.code) ? error.code : null
        emit(record, 'proposal.execution_failed', { kind: 'person', id: actor.id }, { payload: { ...(code ? { errorCode: code } : {}), ...note.fields } })
        throw error
      }
      record.execution = { at: now(), actor: { kind: 'person', id: actor.id }, grantDigest: grant.digest, result: result === undefined ? null : clone(result) }
      move(record, 'executed', { kind: 'person', id: actor.id }, { payload: { grantDigest: grant.digest } })
      return view(record)
    },

    observe(id, { outcome = {}, actor = { kind: 'system', id: 'observer' } } = {}) {
      const record = lookup(id)
      const note = keepText('outcome', canonicalJson(outcome), 'outcome', record, clone(outcome))
      record.observation = { at: now(), outcome: clone(outcome), ...(note.ref ? { outcomeRef: note.ref } : {}) }
      move(record, 'observed', actor, { payload: note.fields })
      return view(record)
    },

    /** Undo an executed proposal. Only possible when every step was declared reversible. */
    async rollback(id, { actor, rationale, rollbackExecutor } = {}) {
      requirePerson(actor, 'roll back a proposal')
      requireRationale(rationale, 'roll back')
      const record = lookup(id)
      const irreversible = record.steps.filter((step) => step.reversible === false)
      if (irreversible.length) fail('NOT_REVERSIBLE', `${irreversible[0].workUnitId} cannot be undone.`)
      await rollbackExecutor?.({ proposal: view(record) })
      move(record, 'rolled_back', { kind: 'person', id: actor.id }, { detail: text(rationale), rationale: text(rationale) })
      return view(record)
    },

    /** Expire everything past its time. Called lazily on every read, and callable by a scheduler. */
    expireDue() {
      return [...records.values()].filter((record) => { const before = record.status; sweep(record); return record.status !== before }).map((record) => record.id)
    },

    /** Mark overdue approval tasks and route them to the escalation role. */
    escalateOverdue() {
      const escalated = []
      for (const record of records.values()) {
        sweep(record)
        if (record.status !== 'awaiting_approval') continue
        for (const task of record.approvalTasks) {
          if (task.status !== 'open' || task.escalatedTo || Date.parse(now()) < Date.parse(task.dueAt)) continue
          task.escalatedTo = escalationRoles[task.role] || escalationFallbackRole
          emit(record, 'proposal.approval_escalated', { kind: 'system', id: 'proposal-service' }, { payload: { taskId: task.id, from: task.role, to: task.escalatedTo } })
          escalated.push(task.id)
        }
      }
      return escalated
    },

    /** Open approval tasks, optionally those a given role could act on. */
    approvalQueue({ role = null } = {}) {
      const at = Date.parse(now())
      return [...records.values()].map(sweep).filter((record) => record.status === 'awaiting_approval').flatMap((record) => record.approvalTasks
        .filter((task) => task.status === 'open' && (!role || !task.role || task.role === role || task.escalatedTo === role))
        .map((task) => ({
          ...clone(task),
          overdue: at >= Date.parse(task.dueAt),
          subjectId: record.intent.subject.id,
          agentId: record.agentId,
          rationale: record.rationale,
          explanation: explainDecision(record.decision),
          violations: record.simulation?.violations || [],
          expiresAt: record.expiresAt,
        })))
    },

    /**
     * Redact kept free text (an amendment, an erasure, a retention or legal removal). The text and its salt are deleted from
     * the store, and the copies the proposal record holds under the same reference are blanked. The ledger entry is not
     * touched, so the chain still verifies; it keeps only the reference and a hash that can no longer be matched to anything.
     * Returns what the store now holds for the reference (a tombstone). Throws `ProposalError` when no store is configured.
     */
    redactText(ref, { actor, reason } = {}) {
      if (!freeText) fail('FREE_TEXT_UNAVAILABLE', 'This service keeps free text in the ledger and has no store to redact from.')
      let tombstone
      try {
        tombstone = freeText.redact(ref, { actor, reason })
      } catch (error) {
        throw new ProposalError(error.code || 'REDACTION_FAILED', error.message)
      }
      for (const record of records.values()) {
        for (const approval of record.approvals) if (approval.rationaleRef === ref) approval.rationale = REDACTED
        for (const version of record.versions || []) if (version.rationaleRef === ref) version.rationale = REDACTED
        for (const entry of record.history) if (entry.textRef === ref) entry.detail = REDACTED
        if (record.observation?.outcomeRef === ref) record.observation.outcome = {}
      }
      return tombstone
    },

    get: (id) => view(lookup(id)),
    list: ({ status } = {}) => [...records.values()].map(sweep).filter((record) => !status || record.status === status).map(view),
    snapshot: () => clone([...records.values()]),
    restore(snapshot = []) {
      records.clear()
      for (const record of snapshot) records.set(record.id, clone(record))
    },
  }
  return service
}
