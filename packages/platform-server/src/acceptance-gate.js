/**
 * The check the acceptance owners cannot make themselves. The ID and dining owners hold only their own data, so they cannot
 * see the student's enrollment offer; this gate reads it through the enrollment owner and
 *   - refuses a first-card request or a meal-plan choice unless the offer is accepted (and for a plan choice, not past its
 *     deadline), before the request is routed and again just before it executes, and
 *   - replaces the accepted-offer reference and deadline in the payload with the verified ones, so a client's own values
 *     are never what an owner records.
 * It reads and refuses only; it changes no record and holds no credential.
 */
export const GATED_UNITS = Object.freeze(['highered.identity.first-card', 'highered.dining.plan-choice'])
/** The onboarding tasks another owner's record completes. Their evidence is looked up from that owner, never taken from the request. */
export const ONBOARDING_UNIT = 'highered.enrollment.onboarding-task'
export const EVIDENCE_TASKS = Object.freeze(['housing', 'student-id', 'meal-plan'])
const NEEDS_OPEN_DEADLINE = new Set(['highered.dining.plan-choice'])
const refuse = (code, message) => { throw Object.assign(new Error(message), { code }) }

export const createAcceptanceGate = ({ offerFor, now = () => Date.now(), evidenceFor = () => null }) => {
  /** The verified offer reference and deadline for a student, or a refusal. */
  const verify = (unitId, subject) => {
    const offer = subject ? offerFor(subject) : null
    if (!offer?.found || offer.status !== 'accepted') refuse('ACCEPTED_OFFER_REQUIRED', 'Accept your enrollment offer first.')
    if (NEEDS_OPEN_DEADLINE.has(unitId) && !(Date.parse(offer.deadline) > now())) refuse('OFFER_DEADLINE_PASSED', 'The offer deadline has passed.')
    return { acceptedOfferRef: offer.offerId, offerDeadline: offer.deadline }
  }
  /** Completing a task another owner holds: the owner must have recorded it, and its reference and the offer revision replace whatever was sent. */
  const verifyTask = (subject, payload) => {
    if (!EVIDENCE_TASKS.includes(payload?.taskId)) return payload
    const offer = subject ? offerFor(subject) : null
    if (!offer?.found || offer.status !== 'accepted') refuse('ACCEPTED_OFFER_REQUIRED', 'Accept your enrollment offer first.')
    const evidenceRef = evidenceFor(payload.taskId, subject)
    if (typeof evidenceRef !== 'string' || !evidenceRef) refuse('TASK_EVIDENCE_NOT_FOUND', 'The office that owns this task has not recorded it yet.')
    return { taskId: payload.taskId, evidenceRef, expectedRevision: offer.revision }
  }
  const guardPayload = (unitId, { subject, payload }) => unitId === ONBOARDING_UNIT ? verifyTask(subject, payload) : ({ ...(payload || {}), ...verify(unitId, subject) })
  /** Wraps the gated handlers so the check runs again at execution, with the payload carrying the verified values. */
  const guardHandlers = (handlers) => Object.fromEntries(Object.entries(handlers).map(([id, handler]) => [id, ![...GATED_UNITS, ONBOARDING_UNIT].includes(id) ? handler
    : (call) => handler({ ...call, step: { ...call.step, payload: guardPayload(id, { subject: call.proposal?.intent?.subject?.id, payload: call.step?.payload }) } })]))
  /** The map the proposal route consults before it drafts a step. */
  const payloadGuards = Object.fromEntries([...GATED_UNITS, ONBOARDING_UNIT].map((id) => [id, (context) => guardPayload(id, context)]))
  return Object.freeze({ verify, guardPayload, guardHandlers, payloadGuards })
}
