import { createEvent } from '../../../src/contracts/event.js'
import { ROUTED_EVENT } from './service.js'

export const CONSENT_RECORDED_EVENT = 'support.consent_recorded'

/**
 * A case handed to the office that owns its category. The event names the case, the category, the module and the
 * work unit; it never carries what the student told the coach. The id is fixed by the case, so recording a routing
 * twice cannot count it twice.
 */
export const caseRoutedEvent = (answer, { studentId, at }) => {
  if (!answer?.handoff) throw new TypeError('Only a case that can be routed has a routed event.')
  return createEvent({
    id: `event-case-routed-${answer.caseId}`, type: ROUTED_EVENT, entityRefs: [{ type: 'student', id: studentId }],
    actor: { kind: 'system', id: 'student-support' }, at,
    payload: { caseId: answer.caseId, category: answer.category, to: answer.handoff.to, workUnit: answer.handoff.workUnit },
  })
}

/** A consent record as an event: who agreed or withdrew, to what, and when. The case itself is not described. */
export const consentRecordedEvent = (record) => createEvent({
  id: `event-consent-${record.caseId}-${Date.parse(record.recordedAt)}`, type: CONSENT_RECORDED_EVENT,
  entityRefs: [{ type: 'student', id: record.studentId }],
  actor: record.source === 'student' ? { kind: 'person', id: record.recordedBy } : { kind: 'system', id: 'student-support' },
  at: record.recordedAt,
  payload: { caseId: record.caseId, scope: record.scope, granted: record.granted, source: record.source },
})

const needAudit = (audit) => {
  if (!audit || typeof audit.append !== 'function') throw new TypeError('Recording support events needs an audit log.')
}

/** Append a routed event for every open case that can go on; returns how many. Cases held for consent are not routed. */
export const recordCaseRouting = (service, audit, { added = [], at = service.asOf || new Date().toISOString() } = {}) => {
  needAudit(audit)
  const cases = service.tables.supportCases.filter((row) => row.status !== 'closed')
  let count = 0
  for (const row of cases) {
    const answer = service.routeFor(row.id, added)
    if (!answer?.handoff) continue
    audit.append({ event: caseRoutedEvent(answer, { studentId: row.studentId, at }) })
    count += 1
  }
  return count
}

/** Append the event for one consent a student recorded. */
export const recordConsentEvent = (audit, record) => {
  needAudit(audit)
  const event = consentRecordedEvent(record)
  audit.append({ event })
  return event
}
