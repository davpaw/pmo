import { createEvent } from '../../../src/contracts/event.js'

export const DISCLOSURE_DECIDED_EVENT = 'safety.disclosure_decided'

/**
 * A disclosure decided, from the request `decideDisclosure` returns. It names the incident, the recipient, the decision
 * and when an approval ends; it carries no reason text and no incident field. The id is fixed by incident, recipient and
 * decision time.
 */
export const disclosureDecidedEvent = (request) => {
  if (!request?.incidentId || !request.to || !['approved', 'denied'].includes(request.status)) throw new TypeError('A disclosure event needs an incident, a recipient and a decision.')
  if (!request.decidedBy) throw new TypeError('A disclosure event names the approver.')
  return createEvent({
    id: `event-disclosure-${request.incidentId}-${request.to}-${Date.parse(request.decidedAt)}`, type: DISCLOSURE_DECIDED_EVENT,
    entityRefs: [{ type: 'incident', id: request.incidentId }],
    actor: { kind: 'person', id: request.decidedBy }, at: request.decidedAt,
    payload: { decision: request.status, to: request.to, ...(request.expiresAt ? { expiresAt: request.expiresAt } : {}) },
  })
}

const append = (audit, event) => {
  if (!audit || typeof audit.append !== 'function') throw new TypeError('Recording an event needs an audit log.')
  audit.append({ event })
  return event
}

export const recordDisclosureDecided = (audit, request) => append(audit, disclosureDecidedEvent(request))
