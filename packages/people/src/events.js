import { createEvent } from '../../../src/contracts/event.js'

export const ROLE_ASSIGNMENT_CHANGED_EVENT = 'people.role_assignment_changed'

export const recordAccessCertification = (audit, record) => {
  recordRoleChanges(audit, record.changes || [])
  return audit.append({ event: createEvent({
    id: `event-certification-${record.scope}-${Date.parse(record.at)}`, type: 'people.access_review_certified', at: record.at,
    actor: { kind: 'person', id: record.by }, payload: { scope: record.scope, kept: record.kept, revoked: record.revoked },
  }) })
}

/**
 * The events for the change records `decideRoleRequest` and `certifyReview` return. A change that left the row as it
 * was (a certification that kept an assignment) is not an event. The id is fixed by the assignment and the moment, so
 * recording one change twice cannot count it twice. Only the staff id, the role and the scope are carried.
 */
export const roleChangeEvents = (changes) => [changes].flat()
  .filter((change) => change && change.from !== change.to)
  .map((change) => createEvent({
    id: `event-role-${change.assignmentId}-${change.to}-${Date.parse(change.at)}`, type: ROLE_ASSIGNMENT_CHANGED_EVENT,
    entityRefs: [{ type: 'staff', id: change.staffId }],
    actor: { kind: 'person', id: change.by }, at: change.at,
    payload: { assignmentId: change.assignmentId, role: change.role, scope: change.scope, from: change.from, to: change.to },
  }))

/** Append them to an audit log; returns how many. */
export const recordRoleChanges = (audit, changes) => {
  if (!audit || typeof audit.append !== 'function') throw new TypeError('Recording role changes needs an audit log.')
  const events = roleChangeEvents(changes)
  for (const event of events) audit.append({ event })
  return events.length
}
