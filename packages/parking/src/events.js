import { createEvent } from '../../../src/contracts/event.js'
import { FINE_POSTING_EVENT } from './service.js'

/**
 * A fine payment taken, from the `posting` that `recordFinePayment` returns. Parking does not write to the student
 * account; this event is the hand-off Finance reads. It names the citation, the amount in whole cents and who took the
 * payment, and no vehicle or plate. The id is fixed by citation, amount and time.
 */
export const finePaidEvent = ({ posting, studentId, by } = {}) => {
  if (!posting?.citationId || !Number.isInteger(posting.amountCents) || posting.amountCents <= 0) throw new TypeError('A fine event needs a citation and a payment in whole cents.')
  if (!by) throw new TypeError('A fine event names who took the payment.')
  return createEvent({
    id: `event-fine-${posting.citationId}-${posting.amountCents}-${Date.parse(posting.at)}`, type: FINE_POSTING_EVENT,
    entityRefs: [{ type: 'citation', id: posting.citationId }, ...(studentId ? [{ type: 'student', id: studentId }] : [])],
    actor: { kind: 'person', id: by }, at: posting.at, payload: { amountCents: posting.amountCents },
  })
}

const append = (audit, event) => {
  if (!audit || typeof audit.append !== 'function') throw new TypeError('Recording an event needs an audit log.')
  audit.append({ event })
  return event
}

export const recordFinePaid = (audit, payment) => append(audit, finePaidEvent(payment))
