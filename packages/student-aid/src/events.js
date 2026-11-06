import { createEvent } from '../../../src/contracts/event.js'

export const AID_DISBURSED_EVENT = 'student_aid.aid_disbursed'

/**
 * One event for each award that has reached the student account, for the institution twin to fold into aid
 * disbursed. The id is fixed by the award, so recording the same disbursements twice cannot count them twice; the day
 * is the one the ledger posted the aid, or the service date when none was recorded. It reads, and moves nothing.
 */
export const aidDisbursedEvents = (service, { at = null } = {}) => {
  const events = []
  const fallback = at || service.dataset?.meta?.asOf || new Date().toISOString()
  for (const student of service.tables.students) {
    for (const award of service.disbursement(student.id)?.awards ?? []) {
      if (award.state !== 'disbursed' || !Number.isInteger(award.amountCents) || award.amountCents <= 0) continue
      events.push(createEvent({
        id: `event-aid-disbursed-${award.id}`, type: AID_DISBURSED_EVENT, entityRefs: [{ type: 'student', id: student.id }],
        actor: { kind: 'system', id: 'student-aid' }, at: award.expectedOn ? `${award.expectedOn}T00:00:00.000Z` : fallback,
        payload: { awardId: award.id, aidYear: award.aidYear, amountCents: award.amountCents },
      }))
    }
  }
  return events
}

/** Append them to an audit log (anything with `append({ event })`); returns how many. */
export const recordAidDisbursements = (service, audit, options) => {
  if (!audit || typeof audit.append !== 'function') throw new TypeError('Recording aid disbursements needs an audit log.')
  const events = aidDisbursedEvents(service, options)
  for (const event of events) audit.append({ event })
  return events.length
}
