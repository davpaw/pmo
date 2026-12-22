import { evaluatePolicies } from '@highered/policy-engine'

/**
 * Replay a proposed policy change against proposals that already happened.
 *
 * Both runs use the same facts, consent, and approvals the original decision
 * saw, evaluated at the moment the proposal was created. The baseline is the
 * policy history as it really was; the candidate run swaps in the draft
 * (every version of that policy id replaced, in force from the beginning), so
 * the difference is exactly what the change would have done.
 *
 * Results carry proposal ids and work units but never who the proposal was
 * about: a policy reviewer needs the effect of a rule, not the students.
 */
const EPOCH = '1970-01-01T00:00:00.000Z'
const STRICTNESS = Object.freeze({ deny: 0, require_consent: 1, recommend_only: 2, require_approval: 3, allow: 4 })

const contextFor = (record) => ({
  ...record.facts,
  subject: record.intent.subject,
  actor: { id: record.agentId, roles: [] },
  consent: { scopes: record.intent.consentScopes },
  approvals: record.approvals || [],
})

const shape = (decision) => ({
  outcome: decision.outcome,
  executable: decision.executable,
  consentScopes: [...decision.requiredConsents].sort(),
  approverRoles: decision.requiredApprovals.map((item) => item.role).sort(),
  denialCodes: decision.denials.map((item) => item.code).sort(),
})

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

/**
 * @param {{ history: object[], candidate: object, proposals: object[] }} input
 *   history: every published policy version; proposals: records from the proposal service
 */
export const replayPolicyChange = ({ history = [], candidate, proposals = [], workUnits } = {}) => {
  const withCandidate = [...history.filter((policy) => policy.id !== candidate.id), { ...candidate, effectiveFrom: EPOCH, effectiveUntil: null }]
  const changed = []
  const outcomes = { before: {}, after: {} }
  const summary = { replayed: 0, unchanged: 0, looser: 0, stricter: 0, other: 0, mixed: 0 }
  // Moving a reviewed finite exception to the epoch would invalidate its exact
  // approved window. Do not count validation failures as stricter decisions.
  if (candidate.metadata?.exception) return { summary: { ...summary, unassessed: proposals.filter((r) => r?.steps?.length && r.intent).length }, outcomes, changed: [], unsupported: ['Finite exceptions require prospective window evaluation; epoch counterfactual replay is unassessed.'] }

  for (const record of proposals) {
    if (!record?.steps?.length || !record.intent) continue
    const at = record.createdAt
    const options = { proposal: record, context: contextFor(record), now: at, ...(workUnits ? { workUnits } : {}) }
    const before = shape(evaluatePolicies({ ...options, policies: history }))
    const after = shape(evaluatePolicies({ ...options, policies: withCandidate }))
    summary.replayed += 1
    outcomes.before[before.outcome] = (outcomes.before[before.outcome] || 0) + 1
    outcomes.after[after.outcome] = (outcomes.after[after.outcome] || 0) + 1
    if (same(before, after)) { summary.unchanged += 1; continue }
    const mixed = !same(before.consentScopes, after.consentScopes) && !same(before.approverRoles, after.approverRoles)
    const direction = mixed ? 'mixed' : STRICTNESS[after.outcome] > STRICTNESS[before.outcome] ? 'looser'
      : STRICTNESS[after.outcome] < STRICTNESS[before.outcome] ? 'stricter' : 'other'
    summary[direction] += 1
    changed.push({ proposalId: record.id, workUnitIds: record.steps.map((step) => step.workUnitId), direction, dimensions: { consentChanged: !same(before.consentScopes, after.consentScopes), approvalsChanged: !same(before.approverRoles, after.approverRoles), executableChanged: before.executable !== after.executable }, before, after })
  }
  return { summary, outcomes, changed }
}
