/**
 * The platform-facing handlers for the four review work units. Each one acts only as the signed-in actor: the person who
 * reads, scores, posts or decides is `call.actor.id`, never a name carried in the request, so nobody can act for another
 * reviewer. Every rule (panel, eligibility, stage, quorum, reason) is the workspace's; these functions only translate. A
 * refusal comes back as `{ ok: false, code }` with the workspace's own code. The workspace ledger records the actor, the
 * case and the outcome of every call and never the text of a score comment, a message or a reason.
 *
 * Deciding records this workspace's decision only. A change to another workspace's record (an admissions decision, a
 * program requirement, a policy) is proposed through that workspace's own work unit by the adopting step.
 */
export const REVIEW_UNIT_IDS = Object.freeze({
  case: 'highered.review.case',
  scoreSheet: 'highered.review.score-sheet',
  discussionPost: 'highered.review.discussion-post',
  decision: 'highered.review.decision',
  caseSummary: 'highered.review.case-summary',
})

const actorOf = (call) => (typeof call?.actor?.id === 'string' && call.actor.id.trim() ? call.actor.id : null)
const caseIdOf = (value) => (typeof value?.caseId === 'string' ? value.caseId : null)
// The platform executor hands an action handler { proposal, step, actor, grant } with the request in step.payload; a direct call may carry it as payload.
// A proposal runs as the person who approved it, so the person who scores, posts or decides is the one who requested it: the platform
// sets facts.requestedBy from the session, never from the request. Run through the executor with no requester, an action is refused.
const requesterOf = (call) => {
  if (!call?.proposal) return actorOf(call)
  const id = call.proposal.facts?.requestedBy?.id
  return typeof id === 'string' && id.trim() ? id : null
}
const payloadOf = (call) => call?.payload ?? call?.step?.payload
const refuse = (code) => ({ ok: false, code })

export const createReviewHandlers = (workspace, { summary = null } = {}) => {
  const readHandlers = Object.freeze({
    [REVIEW_UNIT_IDS.case]: (call) => {
      const actorId = actorOf(call), caseId = caseIdOf(call?.query)
      if (!actorId) return refuse('ACTOR_REQUIRED')
      if (!caseId) return { found: false, message: 'Name the review case to read.' }
      const result = workspace.readCase(caseId, actorId)
      if (result.ok) return { found: true, ...result.case }
      return result.code === 'NOT_FOUND' ? { found: false, message: 'No such review case.' } : refuse(result.code)
    },
    // The model summary exists only where the platform server gave a summary service; otherwise the unit stays unserved.
    ...(summary ? { [REVIEW_UNIT_IDS.caseSummary]: async (call) => {
      const actorId = actorOf(call), caseId = caseIdOf(call?.query)
      if (!actorId) return refuse('ACTOR_REQUIRED')
      if (!caseId) return { found: false, message: 'Name the review case to summarize.' }
      const result = await summary.summarize({ caseId, viewerId: actorId })
      return result.ok ? { found: true, ...result } : result.code === 'NOT_FOUND' ? { found: false, message: 'No such review case.' } : result
    } } : {}),
  })
  const actionHandlers = Object.freeze({
    [REVIEW_UNIT_IDS.scoreSheet]: (call) => {
      const actorId = requesterOf(call), caseId = caseIdOf(payloadOf(call))
      if (!actorId) return refuse('ACTOR_REQUIRED')
      if (!caseId) return refuse('CASE_REQUIRED')
      return workspace.submitScore(caseId, { reviewerId: actorId, scores: payloadOf(call).scores, comment: payloadOf(call).comment })
    },
    [REVIEW_UNIT_IDS.discussionPost]: (call) => {
      const actorId = requesterOf(call), caseId = caseIdOf(payloadOf(call))
      if (!actorId) return refuse('ACTOR_REQUIRED')
      if (!caseId) return refuse('CASE_REQUIRED')
      return workspace.post(caseId, { authorId: actorId, text: payloadOf(call).text })
    },
    [REVIEW_UNIT_IDS.decision]: (call) => {
      const actorId = requesterOf(call), caseId = caseIdOf(payloadOf(call))
      if (!actorId) return refuse('ACTOR_REQUIRED')
      if (!caseId) return refuse('CASE_REQUIRED')
      return workspace.decide(caseId, { actorId, outcome: payloadOf(call).outcome, reason: payloadOf(call).reason })
    },
  })
  return Object.freeze({ readHandlers, actionHandlers })
}
