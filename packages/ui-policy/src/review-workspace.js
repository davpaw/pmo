/**
 * Policy change review on the shared review workspace (4.8.8). A docket is one review cycle; a case is one proposed policy
 * change (a draft); the policy reviewers are the panel. The author of a change is not on the panel of their own case, so
 * they cannot score or vote on it. The workspace keeps blind scoring, the quorum and the reason.
 *
 * The decision is handed to the existing policy approval: policyDecisionHandoff builds the request that approval already takes
 * (POST .../policies/drafts/:id/review with a decision and a rationale). It builds nothing else, so nothing is published
 * by this path; publishing stays a separate action after the approval. A subject is the draft id, never the policy text.
 */
export const POLICY_OUTCOMES = Object.freeze(['approve', 'reject'])
export const policyReviewPath = (draftId) => `/v1/platform/policies/drafts/${encodeURIComponent(draftId)}/review`

export const policyRubric = () => ({
  id: 'policy-change-rubric', version: 1,
  criteria: [
    { id: 'clarity', label: 'Clear wording and scope', weight: 1, scale: { min: 1, max: 5 } },
    { id: 'safeguards', label: 'Safeguards and limits hold', weight: 2, scale: { min: 1, max: 5 } },
    { id: 'effect', label: 'Effect on people is understood', weight: 2, scale: { min: 1, max: 5 } },
  ],
})

const text = (value) => typeof value === 'string' && value.trim().length > 0

/** One chair and the reviewers; a person listed twice is kept once, as chair if they are the chair. */
export const reviewerPanel = ({ chairId, memberIds = [], quorum = { kind: 'majority' } } = {}) => ({
  members: [{ personId: chairId, role: 'chair' }, ...[...new Set(memberIds)].filter((id) => id !== chairId).map((personId) => ({ personId, role: 'member' }))],
  quorum,
})

/**
 * Opens a docket for a review cycle and a case per draft ({ id, authorId }). The author leaves the panel of their own case; if
 * that leaves no chair the next member becomes chair, and with nobody left the draft is refused and listed. Nothing throws.
 */
export const openPolicyCycle = (workspace, { cycleId, title, reviewers, drafts = [], actorId } = {}) => {
  const docketId = `policy-${cycleId}`
  const made = workspace.openDocket({ id: docketId, title, scope: {}, rubric: policyRubric(), panel: reviewers, outcomes: [...POLICY_OUTCOMES], actorId })
  if (!made.ok) return { ok: false, docketId, cases: [], refused: [{ docketId, code: made.code }] }
  const cases = [], refused = []
  for (const draft of drafts) {
    const authored = reviewers.members.some((member) => member.personId === draft.authorId)
    let members = reviewers.members.filter((member) => member.personId !== draft.authorId)
    if (members.length > 0 && !members.some((member) => member.role === 'chair')) members = members.map((member, index) => (index === 0 ? { ...member, role: 'chair' } : member))
    if (authored && members.length === 0) { refused.push({ draftId: draft.id, code: 'NO_INDEPENDENT_REVIEWER' }); continue }
    const added = workspace.addCase({ docketId, subject: { type: 'policy-change', ref: draft.id, preparedBy: text(draft.authorId) ? draft.authorId : 'unassigned' }, ...(authored ? { panelOverride: { members, quorum: reviewers.quorum } } : {}), actorId })
    if (added.ok) cases.push({ caseId: added.caseId, draftId: draft.id })
    else refused.push({ draftId: draft.id, code: added.code })
  }
  return { ok: refused.length === 0, docketId, cases, refused }
}

/**
 * The request for the existing policy approval, or null while the case has no decision. Only the decision and the written
 * rationale cross; votes and score sheets stay in the workspace ledger.
 */
export const policyDecisionHandoff = (caseRecord, { draft } = {}) => {
  const decision = caseRecord?.decision
  if (caseRecord?.subject?.type !== 'policy-change' || !decision || !POLICY_OUTCOMES.includes(decision.outcome)) return null
  if (!draft || draft.id !== caseRecord.subject.ref || !text(decision.reason)) return null
  return { method: 'POST', path: policyReviewPath(draft.id), body: { decision: decision.outcome, rationale: decision.reason } }
}
