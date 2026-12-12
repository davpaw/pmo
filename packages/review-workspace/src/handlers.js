import { rollupFrom } from './rollup.js'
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
  dockets: 'highered.review.dockets',
  artifact: 'highered.review.artifact',
  rollup: 'highered.review.rollup',
  vote: 'highered.review.vote',
  advance: 'highered.review.advance',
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

const sittingOn = (docket, personId) => (docket.panel?.members ?? []).some((member) => member.personId === personId)

/**
 * `authorities` answers the scopes a person may roll up: by default the scope of every docket they sit on, so nothing is rolled up
 * for a person that they are not already a panel member of. A college that grants wider scope supplies its own function.
 */
export const createReviewHandlers = (workspace, { summary = null, authorities = null } = {}) => {
  const authoritiesOf = (actorId) => (typeof authorities === 'function' ? authorities(actorId) : workspace.listDockets().filter((docket) => sittingOn(docket, actorId)).map((docket) => docket.scope ?? {}))
  const pathOf = (value) => {
    if (value === undefined || value === '') return []
    try { const path = typeof value === 'string' ? JSON.parse(value) : value; return Array.isArray(path) ? path : null } catch { return null }
  }
  const readHandlers = Object.freeze({
    [REVIEW_UNIT_IDS.case]: (call) => {
      const actorId = actorOf(call), caseId = caseIdOf(call?.query)
      if (!actorId) return refuse('ACTOR_REQUIRED')
      if (!caseId) return { found: false, message: 'Name the review case to read.' }
      const result = workspace.readCase(caseId, actorId)
      if (result.ok) return { found: true, ...result.case }
      return result.code === 'NOT_FOUND' ? { found: false, message: 'No such review case.' } : refuse(result.code)
    },
    // One document, opened through the workspace for the signed-in actor: logged, and refused unless they are eligible and their role may open it.
    [REVIEW_UNIT_IDS.artifact]: (call) => {
      const actorId = actorOf(call), caseId = caseIdOf(call?.query)
      if (!actorId) return refuse('ACTOR_REQUIRED')
      if (!caseId || typeof call.query.artifactId !== 'string' || !call.query.artifactId) return { found: false, message: 'Name the case and the artifact to open.' }
      const result = workspace.openArtifact(caseId, call.query.artifactId, actorId)
      if (result.ok) return { found: true, artifact: result.artifact }
      return result.code === 'NOT_FOUND' ? { found: false, message: 'No such artifact.' } : refuse(result.code)
    },
    [REVIEW_UNIT_IDS.dockets]: (call) => {
      const actorId = actorOf(call)
      if (!actorId) return refuse('ACTOR_REQUIRED')
      const mine = workspace.listDockets().filter((docket) => sittingOn(docket, actorId))
      return { found: true, dockets: mine.map((docket) => {
        const progress = workspace.progress(docket.id)
        return { id: docket.id, title: docket.title, scope: docket.scope ?? {}, total: progress.total, byStage: progress.byStage }
      }) }
    },
    [REVIEW_UNIT_IDS.rollup]: (call) => {
      const actorId = actorOf(call)
      if (!actorId) return refuse('ACTOR_REQUIRED')
      const path = pathOf(call?.query?.path)
      if (!path) return refuse('PATH_INVALID')
      const result = rollupFrom(workspace, { docketIds: workspace.listDockets().map((docket) => docket.id), authorities: authoritiesOf(actorId), path,
        docketId: typeof call?.query?.docketId === 'string' && call.query.docketId ? call.query.docketId : null, viewerId: actorId })
      return result.ok ? { found: true, ...result } : refuse(result.code)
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
    [REVIEW_UNIT_IDS.vote]: (call) => {
      const actorId = requesterOf(call), caseId = caseIdOf(payloadOf(call))
      if (!actorId) return refuse('ACTOR_REQUIRED')
      if (!caseId) return refuse('CASE_REQUIRED')
      return workspace.castVote(caseId, { voterId: actorId, vote: payloadOf(call).vote })
    },
    [REVIEW_UNIT_IDS.advance]: (call) => {
      const actorId = requesterOf(call), caseId = caseIdOf(payloadOf(call))
      if (!actorId) return refuse('ACTOR_REQUIRED')
      if (!caseId) return refuse('CASE_REQUIRED')
      return workspace.advance(caseId, payloadOf(call).to, { actorId, chairOverride: payloadOf(call).override === true })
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
