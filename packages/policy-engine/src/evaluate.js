import { DEFAULT_AUTONOMY_BY_EFFECT } from '../../../src/contracts/agent.js'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { validatePolicy } from '../../../src/contracts/policy.js'
import { policyApplicability } from './policy-inventory.js'
import { exceptionApplies, policyGovernanceErrors, policyRelationshipCycles } from './policy-governance.js'

/**
 * Policy decision point.
 *
 * Evaluates active policies against each step of a Proposal and returns one
 * decision with an explanation trace. The engine is fail-closed:
 * - with no applicable policy a proposal step is recommend-only (propose) or
 *   needs approval (write); policies can raise autonomy but never past approval;
 * - an invalid policy, an unregistered work unit, or a missing fact behind a
 *   trigger condition denies rather than allows.
 * It never executes anything or mutates a record.
 */

const OUTCOME_ORDER = ['deny', 'require_consent', 'recommend_only', 'require_approval', 'allow']
const DEFAULT_APPROVAL_ROLE = null

/** Read a dotted path from nested facts; returns undefined when absent. */
export const getFact = (facts, path) => String(path || '').split('.').reduce(
  (value, key) => (value !== null && typeof value === 'object' && Object.hasOwn(value, key) ? value[key] : undefined),
  facts,
)

const isMissing = (value) => value === undefined || value === null

/** @returns {{ status: 'met' | 'unmet' | 'missing', actual: any, expected: any }} */
export const evaluateCondition = (condition, facts) => {
  const actual = getFact(facts, condition.source?.path)
  const expected = condition.valueFrom ? getFact(facts, condition.valueFrom.path) : condition.value
  if (isMissing(actual) || isMissing(expected)) return { status: 'missing', actual, expected }
  let met
  if (condition.operator === 'in') {
    met = Array.isArray(expected) && expected.includes(actual)
  } else if (condition.operator === 'equals') {
    met = actual === expected || ((typeof actual === 'number' || typeof expected === 'number') && ['number', 'string'].includes(typeof actual) && ['number', 'string'].includes(typeof expected) && String(actual).trim() !== '' && String(expected).trim() !== '' && Number.isFinite(Number(actual)) && Number.isFinite(Number(expected)) && Number(actual) === Number(expected))
  } else {
    if (typeof actual === 'boolean' || typeof expected === 'boolean' || typeof actual === 'object' || typeof expected === 'object' || String(actual).trim() === '' || String(expected).trim() === '') return { status: 'missing', actual, expected }
    const a = Number(actual)
    const e = Number(expected)
    if (!Number.isFinite(a) || !Number.isFinite(e)) return { status: 'missing', actual, expected }
    met = { gte: () => a >= e, lte: () => a <= e, gt: () => a > e, lt: () => a < e }[condition.operator]?.() ?? false
  }
  return { status: met ? 'met' : 'unmet', actual, expected }
}

export const isPolicyActive = (policy, now) => {
  const at = Date.parse(now)
  return Date.parse(policy.effectiveFrom) <= at && (!policy.effectiveUntil || at < Date.parse(policy.effectiveUntil))
}

const listMatches = (list, value) => !Array.isArray(list) || !list.length || list.includes(value)

export const policyAppliesToStep = (policy, unit, facts) => {
  const scope = policy.appliesTo || {}
  const roles = facts.actor?.roles || []
  return policy.metadata?.enforcement !== 'unmapped' && listMatches(scope.workUnitIds, unit.id)
    && listMatches(scope.moduleIds, unit.moduleId)
    && listMatches(scope.effects, unit.effect)
    && (!Array.isArray(scope.roles) || !scope.roles.length || scope.roles.some((role) => roles.includes(role)))
    && policyApplicability(policy, { ...facts.policyScope, workspaceId: unit.moduleId, moduleId: unit.moduleId, roles }).status !== 'excluded'
}

/** Decide whether a policy's effect applies for these facts. `indeterminate` fails closed. */
export const resolvePolicy = (policy, facts) => {
  const results = policy.conditions.map((condition) => ({ path: condition.source.path, ...evaluateCondition(condition, facts) }))
  const requirement = policy.appliesWhen === 'conditions_unmet'
  const anyUnmet = results.some((result) => result.status === 'unmet')
  const missing = results.filter((result) => result.status === 'missing').map((result) => result.path)
  // A requirement with missing evidence is unmet; a trigger with missing evidence is unknown.
  if (anyUnmet || (requirement && missing.length)) {
    return { applied: requirement, indeterminate: false, missing, results }
  }
  if (missing.length) return { applied: false, indeterminate: true, missing, results }
  return { applied: !requirement, indeterminate: false, missing, results }
}

const outcomeOf = (flags) => OUTCOME_ORDER.find((name) => flags[name]) || 'allow'

/**
 * @param {object} input
 * @param {object[]} input.policies shared policies (see src/contracts/policy.js)
 * @param {object} input.proposal proposal whose steps are evaluated
 * @param {object} [input.context] facts: subject, actor ({ id, roles }), consent ({ scopes }),
 *   approvals ([{ actorId, roles, role }]) plus any domain facts referenced by conditions
 * @param {string} [input.now] ISO timestamp used for effective dating
 */
export const evaluatePolicies = ({
  policies = [], proposal = {}, context = {}, now = new Date().toISOString(), workUnits = GW_MCP_WORK_UNIT_REGISTRY,
} = {}) => {
  const unitsById = new Map(workUnits.map((unit) => [unit.id, unit]))
  const trace = []
  const denials = []
  const requiredConsents = new Set()
  const requiredApprovals = []
  const recommendOnlySteps = []
  const signals = []
  const policyVersions = new Map()

  const invalid = policies.flatMap((policy) => validatePolicy(policy).map((message) => ({ policyId: policy?.id || null, message })))
  if (!invalid.length) {
    const current = policies.filter((p) => isPolicyActive(p, now))
    for (const policy of current.filter((p) => p.metadata?.exception || p.metadata?.relationship?.mode === 'override')) {
      const parent = current.find((p) => p.id === policy.metadata.relationship.parentPolicyId)
      invalid.push(...policyGovernanceErrors(policy, parent).map((message) => ({ policyId: policy.id, message })))
    }
  }
  for (const problem of invalid) denials.push({ code: 'POLICY_INVALID', policyId: problem.policyId, reason: problem.message })

  const active = invalid.length ? [] : policies.filter((policy) => isPolicyActive(policy, now))
  const approvals = Array.isArray(context.approvals) ? context.approvals : []
  const consentScopes = context.consent?.scopes || []

  ;(proposal.steps || []).forEach((step, stepIndex) => {
    const unit = unitsById.get(step.workUnitId)
    if (!unit) {
      denials.push({ code: 'UNREGISTERED_WORK_UNIT', stepIndex, reason: `${step.workUnitId} is not a registered work unit.` })
      return
    }
    const facts = { ...context, ...(context.serverByStep ? { server: context.serverByStep[stepIndex] || {} } : {}), ...(context.policyScopeByStep ? { policyScope: context.policyScopeByStep[stepIndex] || {} } : {}), action: step.payload || {}, step: { workUnitId: unit.id, moduleId: unit.moduleId, effect: unit.effect } }
    for (const policy of active.filter((item) => item.metadata && policyAppliesToStep(item, unit, facts))) {
      const scope = policyApplicability(policy, { ...facts.policyScope, workspaceId: unit.moduleId, moduleId: unit.moduleId, roles: facts.actor?.roles || [] })
      if (scope.status === 'unknown') {
        denials.push({ code: 'POLICY_SCOPE_MISSING', policyId: policy.id, stepIndex, reason: scope.reason })
        trace.push({ policyId: policy.id, version: policy.version, stepIndex, scope, applied: false, indeterminate: true })
      }
    }
    // Separation-of-duties policies judge approvers, so they run against approvals below.
    const scoped = active.filter((policy) => policyAppliesToStep(policy, unit, facts) && exceptionApplies(policy, facts, now))
    for (const cycle of policyRelationshipCycles(scoped)) denials.push({ code: 'POLICY_RELATIONSHIP_CYCLE', stepIndex, reason: `Cyclic policy relationship: ${cycle.join(', ')}.` })
    const suppressed = new Set()
    for (const candidate of scoped.filter((p) => p.metadata?.relationship?.mode === 'override')) {
      const parent = scoped.find((p) => p.id === candidate.metadata.relationship.parentPolicyId)
      if (!parent || policyGovernanceErrors(candidate, parent).length) {
        denials.push({ code: 'POLICY_OVERRIDE_INVALID', policyId: candidate.id, stepIndex, reason: 'The scoped override is not permitted by its parent.' })
        continue
      }
      // An override only replaces its parent for an actual matching case, not
      // for a missing fact, an unrelated subject, or an expired exception.
      if (resolvePolicy(candidate, facts).applied) {
        if (suppressed.has(parent.id)) denials.push({ code: 'POLICY_OVERRIDE_AMBIGUOUS', policyId: candidate.id, stepIndex, reason: 'Several overrides match the same parent.' })
        suppressed.add(parent.id)
        trace.push({ policyId: parent.id, version: parent.version, stepIndex, applied: false, overriddenBy: candidate.id, explanation: 'Explicit, scope-matched parent permission allows this override.' })
      }
    }
    const applicable = scoped.filter((policy) => policy.kind !== 'separation_of_duties' && !suppressed.has(policy.id))
    let recommendOnly = false
    let raised = false
    let approvalPolicyApplied = false

    for (const policy of applicable) {
      if (policy.metadata && policyApplicability(policy, { ...facts.policyScope, workspaceId: unit.moduleId, moduleId: unit.moduleId, roles: facts.actor?.roles || [] }).status === 'unknown') {
        if (policy.effect === 'flag') signals.push({ policyId: policy.id, version: policy.version, stepIndex, workUnitId: unit.id, status: 'unavailable', explanation: 'Policy applicability context is missing.' })
        continue
      }
      const resolved = resolvePolicy(policy, facts)
      const entry = {
        policyId: policy.id, version: policy.version, kind: policy.kind, effect: policy.effect,
        stepIndex, workUnitId: unit.id, applied: resolved.applied, indeterminate: resolved.indeterminate,
        explanation: policy.explanation, conditions: resolved.results,
      }
      trace.push(entry)
      if (policy.effect === 'flag') {
        const unavailable = resolved.results.some((result) => result.status === 'missing')
        if (resolved.applied || unavailable) signals.push({ policyId: policy.id, version: policy.version, stepIndex, workUnitId: unit.id, status: unavailable ? 'unavailable' : 'flagged', explanation: policy.explanation })
        policyVersions.set(policy.id, policy.version)
        continue
      }
      if (resolved.indeterminate) {
        denials.push({ code: 'FACTS_MISSING', policyId: policy.id, stepIndex, reason: `Cannot evaluate "${policy.title || policy.id}": missing ${resolved.missing.join(', ')}.` })
        policyVersions.set(policy.id, policy.version)
        continue
      }
      if (!resolved.applied) continue
      policyVersions.set(policy.id, policy.version)
      if (policy.effect === 'deny') denials.push({ code: 'POLICY_DENIED', policyId: policy.id, stepIndex, reason: policy.explanation })
      else if (policy.effect === 'require_consent') {
        entry.satisfied = consentScopes.includes(policy.consentScope)
        if (!entry.satisfied) requiredConsents.add(policy.consentScope)
      } else if (policy.effect === 'require_approval') {
        approvalPolicyApplied = true
        const roles = policy.approverRoles || [policy.approverRole]
        for (const role of roles) requiredApprovals.push({ policyId: policy.id, role, stepIndex, ...(policy.approverRoles ? { distinctGroup: `${stepIndex}:${policy.id}` } : {}) })
      } else if (policy.effect === 'recommend_only') recommendOnly = true
      else if (policy.effect === 'allow' && policy.kind === 'autonomy') raised = true
    }

    const baseline = DEFAULT_AUTONOMY_BY_EFFECT[unit.effect] || 'recommend_only'
    const autonomy = recommendOnly ? 'recommend_only'
      : baseline === 'recommend_only' ? (raised ? 'requires_approval' : 'recommend_only')
        : baseline
    if (autonomy === 'recommend_only') recommendOnlySteps.push(stepIndex)
    if (autonomy === 'requires_approval' && !approvalPolicyApplied) {
      requiredApprovals.push({ policyId: 'default.requires_approval', role: DEFAULT_APPROVAL_ROLE, stepIndex })
    }
    trace.push({ policyId: 'default.autonomy', stepIndex, workUnitId: unit.id, effect: autonomy, applied: true, explanation: `Default autonomy for ${unit.effect} work is ${baseline}${raised ? '; raised by policy' : ''}.` })
  })

  // Each required approval needs a human approval in the right role that no
  // separation-of-duties policy invalidates for that step.
  const candidates = requiredApprovals.map((required) => {
    const step = proposal.steps[required.stepIndex]
    const unit = unitsById.get(step.workUnitId)
    const rejected = []
    const accepted = approvals.filter((approval) => {
      if (typeof approval.actorId !== 'string' || !approval.actorId || (approval.kind !== undefined && approval.kind !== 'person')) return false
      if (required.role && approval.role !== required.role) return false
      const facts = { ...context, ...(context.serverByStep ? { server: context.serverByStep[required.stepIndex] || {} } : {}), actor: { id: approval.actorId, roles: approval.roles || [] }, approval, action: step.payload || {}, step: { workUnitId: unit.id, moduleId: unit.moduleId, effect: unit.effect } }
      const conflict = active.filter((policy) => policy.kind === 'separation_of_duties' && policy.effect === 'deny' && policyAppliesToStep(policy, unit, facts))
        .find((policy) => { const r = resolvePolicy(policy, facts); return r.applied || r.indeterminate })
      if (conflict) rejected.push({ actorId: approval.actorId, policyId: conflict.id })
      return !conflict
    })
    return { required, accepted, rejected }
  })
  const chosen = new Map()
  const groups = new Map()
  candidates.forEach(({ required, accepted }, index) => {
    if (!required.distinctGroup) { if (accepted[0]) chosen.set(index, accepted[0].actorId); return }
    if (!groups.has(required.distinctGroup)) groups.set(required.distinctGroup, [])
    groups.get(required.distinctGroup).push(index)
  })
  // Bipartite matching: a multi-role person can fill one slot, while independent people can fill the others.
  for (const indexes of groups.values()) {
    const assigned = new Map()
    const assign = (index, seen) => candidates[index].accepted.some((approval) => {
      if (seen.has(approval.actorId)) return false
      seen.add(approval.actorId)
      const previous = assigned.get(approval.actorId)
      if (previous !== undefined && !assign(previous, seen)) return false
      assigned.set(approval.actorId, index)
      return true
    })
    for (const index of indexes) assign(index, new Set())
    for (const [actorId, index] of assigned) chosen.set(index, actorId)
  }
  const checkedApprovals = candidates.map(({ required, rejected }, index) => ({ ...required, satisfiedBy: chosen.get(index) ?? null, rejected }))
  const approvalsSatisfied = checkedApprovals.every((item) => item.satisfiedBy !== null)

  const outcome = outcomeOf({
    deny: denials.length > 0,
    require_consent: requiredConsents.size > 0,
    recommend_only: recommendOnlySteps.length > 0,
    require_approval: requiredApprovals.length > 0,
  })

  return {
    outcome,
    executable: outcome === 'allow' || (outcome === 'require_approval' && approvalsSatisfied),
    approvalsSatisfied: requiredApprovals.length ? approvalsSatisfied : true,
    requiredApprovals: checkedApprovals,
    requiredConsents: [...requiredConsents],
    recommendOnlySteps,
    denials,
    trace,
    signals,
    policyVersions: [...policyVersions].map(([id, version]) => ({ id, version })),
    evaluatedAt: now,
  }
}

/** Plain-English reasons for a decision, suitable for an approver or the requester. */
export const explainDecision = (decision) => {
  const lines = []
  for (const denial of decision.denials) lines.push(`Blocked: ${denial.reason}`)
  for (const scope of decision.requiredConsents) lines.push(`Needs consent: ${scope}.`)
  if (decision.recommendOnlySteps.length) lines.push('AI may recommend this but may not carry it out; a person must act.')
  for (const approval of decision.requiredApprovals) {
    lines.push(approval.satisfiedBy
      ? `Approved by ${approval.satisfiedBy}.`
      : `Needs approval${approval.role ? ` from ${approval.role}` : ''}.`)
    for (const rejection of approval.rejected) lines.push(`Approval by ${rejection.actorId} not accepted (${rejection.policyId}).`)
  }
  for (const item of decision.trace) if (item.applied && item.explanation && item.policyId !== 'default.autonomy') lines.push(item.explanation)
  return lines.length ? lines : ['No policy restricts this action.']
}
