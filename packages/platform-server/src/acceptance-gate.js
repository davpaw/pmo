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
const NEEDS_OPEN_DEADLINE = new Set(['highered.dining.plan-choice'])
const refuse = (code, message) => { throw Object.assign(new Error(message), { code }) }

export const createAcceptanceGate = ({ offerFor, now = () => Date.now() }) => {
  /** The verified offer reference and deadline for a student, or a refusal. */
  const verify = (unitId, subject) => {
    const offer = subject ? offerFor(subject) : null
    if (!offer?.found || offer.status !== 'accepted') refuse('ACCEPTED_OFFER_REQUIRED', 'Accept your enrollment offer first.')
    if (NEEDS_OPEN_DEADLINE.has(unitId) && !(Date.parse(offer.deadline) > now())) refuse('OFFER_DEADLINE_PASSED', 'The offer deadline has passed.')
    return { acceptedOfferRef: offer.offerId, offerDeadline: offer.deadline }
  }
  const guardPayload = (unitId, { subject, payload }) => ({ ...(payload || {}), ...verify(unitId, subject) })
  /** Wraps the gated handlers so the check runs again at execution, with the payload carrying the verified values. */
  const guardHandlers = (handlers) => Object.fromEntries(Object.entries(handlers).map(([id, handler]) => [id, !GATED_UNITS.includes(id) ? handler
    : (call) => handler({ ...call, step: { ...call.step, payload: guardPayload(id, { subject: call.proposal?.intent?.subject?.id, payload: call.step?.payload }) } })]))
  /** The map the proposal route consults before it drafts a step. */
  const payloadGuards = Object.fromEntries(GATED_UNITS.map((id) => [id, (context) => guardPayload(id, context)]))
  return Object.freeze({ verify, guardPayload, guardHandlers, payloadGuards })
}
