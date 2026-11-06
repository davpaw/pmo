import { createEvent } from '../../../src/contracts/event.js'

export const ROOMMATES_MATCHED_EVENT = 'housing.roommates_matched'
export const MAINTENANCE_SCHEDULED_EVENT = 'housing.maintenance_scheduled'

/**
 * Two students the housing office accepted as roommates, from a pair `matchRoommates` proposed. The event names the two
 * students and the score; it carries no habit and no preference. The id is fixed by the pair and the time, so recording
 * an acceptance twice cannot count it twice.
 */
export const roommatesMatchedEvent = ({ a, b, score, by, at } = {}) => {
  if (!a || !b || a === b) throw new TypeError('A roommate match needs two different students.')
  if (!by) throw new TypeError('A roommate match names who accepted it.')
  const [first, second] = [String(a), String(b)].sort()
  return createEvent({
    id: `event-roommates-${first}-${second}-${Date.parse(at)}`, type: ROOMMATES_MATCHED_EVENT,
    entityRefs: [{ type: 'student', id: first }, { type: 'student', id: second }],
    actor: { kind: 'person', id: by }, at, payload: { score },
  })
}

/** A repair given a crew and a day, from the request `scheduleMaintenance` returns. No crew member and no request text. */
export const maintenanceScheduledEvent = (request, { by, at } = {}) => {
  if (!request?.id || !request.crewId || !request.scheduledFor) throw new TypeError('A scheduled repair needs a request, a crew and a day.')
  if (!by) throw new TypeError('A scheduled repair names who scheduled it.')
  return createEvent({
    id: `event-maintenance-${request.id}-${Date.parse(at)}`, type: MAINTENANCE_SCHEDULED_EVENT,
    entityRefs: [{ type: 'maintenance_request', id: request.id }, ...(request.studentId ? [{ type: 'student', id: request.studentId }] : [])],
    actor: { kind: 'person', id: by }, at, payload: { crewId: request.crewId, day: request.scheduledFor },
  })
}

const append = (audit, event) => {
  if (!audit || typeof audit.append !== 'function') throw new TypeError('Recording an event needs an audit log.')
  audit.append({ event })
  return event
}

export const recordRoommatesMatched = (audit, match) => append(audit, roommatesMatchedEvent(match))
export const recordMaintenanceScheduled = (audit, request, change) => append(audit, maintenanceScheduledEvent(request, change))
