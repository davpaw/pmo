import { createEvent } from '../../../src/contracts/event.js'

/**
 * Access reports (step 8.27.33): a student challenges one entry in their own access log, and the privacy office
 * (the access administrator role) decides it.
 *
 * A report is a governed request, not a free write:
 *   - only the student the entry is about can file it, from their own session; a body cannot name another person;
 *   - it must name an entry that is in that student's own access log, so it can never point at anyone else's record;
 *   - an entry can be reported once;
 *   - filing and deciding are each written to the audit trail, which holds ids and codes, never the note or the rationale;
 *   - only the deciding role reads the queue, and each item shows the one reported entry and the student's own note,
 *     never another person's record;
 *   - the person who made the access cannot decide a report about it.
 * A decision never changes the access or the log; it is the office's recorded finding, shown back to the student.
 * A store that cannot be read is an error at startup, never an empty store.
 */
export const ACCESS_REPORTS_KEY = 'access-reports-v1'
export const DECIDING_ROLES = Object.freeze(['access-admin'])
export const DECISIONS = Object.freeze(['uphold', 'dismiss'])
export const NOTE_MAX = 500
export const RATIONALE_MIN = 10
export const RATIONALE_MAX = 500
const MAX_REPORTS = 2000
const ENTRY = /^acc-[0-9]{1,12}$/

export class AccessReportError extends Error {
  constructor(message, code = 'ACCESS_REPORT_INVALID', status = 400) {
    super(message)
    this.name = 'AccessReportError'
    this.code = code
    this.status = status
  }
}

const words = (value, max) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '').slice(0, max)

export const createAccessReportStore = ({ storage, key = ACCESS_REPORTS_KEY, audit = null, now = () => new Date().toISOString(), entriesOf = () => [] } = {}) => {
  if (!storage) throw new TypeError('createAccessReportStore needs storage.')
  const load = () => {
    const raw = storage.getItem(key)
    if (raw === null || raw === undefined) return []
    let parsed
    try { parsed = JSON.parse(raw) } catch { throw new AccessReportError('The access report store is unreadable. Restore it from backup before starting.', 'ACCESS_REPORT_STORE_CORRUPT', 503) }
    if (!Array.isArray(parsed)) throw new AccessReportError('The access report store is not in the expected shape.', 'ACCESS_REPORT_STORE_CORRUPT', 503)
    return parsed
  }
  let items = load()
  const persist = (next) => {
    // Persist first: if the write fails, memory still matches disk and the caller sees the error.
    storage.setItem(key, JSON.stringify(next))
    items = next
  }
  const record = (type, actorId, studentId, payload) => audit?.append({
    event: createEvent({ type, entityRefs: [{ type: 'person', id: studentId }, { type: 'access_report', id: payload.reportId }], actor: { kind: 'person', id: actorId }, at: now(), payload }),
  })
  const status = (item) => (item.decision ? (item.decision.decision === 'uphold' ? 'upheld' : 'dismissed') : 'waiting')
  /** What the student sees about their own report. The note and the office's rationale are theirs to read. */
  const own = (item) => ({
    id: item.id, entryId: item.entryId, status: status(item), reportedAt: item.reportedAt, note: item.note,
    ...(item.decision ? { decidedAt: item.decision.at, rationale: item.decision.rationale } : {}),
  })

  return {
    /** The student's own reports, newest first. */
    listFor: (studentId) => items.filter((item) => item.studentId === studentId).map(own).reverse(),
    /** Reports waiting for the deciding role: the one reported entry and the student's note, nothing else. */
    queue: (actorId) => items.filter((item) => !item.decision && item.byActorId !== actorId).map((item) => ({
      id: item.id, studentId: item.studentId, reportedAt: item.reportedAt, note: item.note,
      entry: entriesOf(item.studentId).find((entry) => entry.id === item.entryId) ?? null,
    })),
    file(studentId, { entryId, note } = {}) {
      if (!studentId) throw new AccessReportError('A report comes from the signed-in student.', 'ACCESS_REPORT_PERSON_REQUIRED', 403)
      if (typeof entryId !== 'string' || !ENTRY.test(entryId)) throw new AccessReportError('Name the access entry you are reporting.', 'ACCESS_REPORT_ENTRY_REQUIRED')
      if (note !== undefined && note !== null && typeof note !== 'string') throw new AccessReportError('The note must be text.', 'ACCESS_REPORT_NOTE_INVALID')
      const entry = entriesOf(studentId).find((item) => item.id === entryId)
      // An entry that is not in this student's own log answers the same as one that does not exist.
      if (!entry) throw new AccessReportError('That entry is not in your access log.', 'ACCESS_ENTRY_NOT_FOUND', 404)
      if (items.some((item) => item.studentId === studentId && item.entryId === entryId)) throw new AccessReportError('You have already reported this access.', 'ACCESS_ALREADY_REPORTED', 409)
      if (items.length >= MAX_REPORTS) throw new AccessReportError('Too many reports are waiting. Try again later.', 'ACCESS_REPORT_LIMIT', 429)
      const item = { id: `ar-${String(items.length + 1).padStart(6, '0')}`, studentId, entryId, byActorId: entry.byActorId, reportedAt: now(), note: words(note, NOTE_MAX), decision: null }
      persist([...items, item])
      record('access.report_filed', studentId, studentId, { reportId: item.id, entryId, workUnitId: entry.workUnitId ?? null })
      return own(item)
    },
    decide(actorId, id, { decision, rationale } = {}) {
      const index = items.findIndex((item) => item.id === id)
      if (index < 0) throw new AccessReportError('No such report.', 'ACCESS_REPORT_NOT_FOUND', 404)
      const item = items[index]
      if (item.byActorId === actorId || item.studentId === actorId) throw new AccessReportError('Someone else decides a report about your own access.', 'SEPARATION_OF_DUTIES', 403)
      if (item.decision) throw new AccessReportError('This report is already decided.', 'ACCESS_REPORT_DECIDED', 409)
      if (!DECISIONS.includes(decision)) throw new AccessReportError('Decide uphold or dismiss.', 'ACCESS_REPORT_DECISION_INVALID')
      const why = words(rationale, RATIONALE_MAX)
      if (why.length < RATIONALE_MIN) throw new AccessReportError(`Give a reason of at least ${RATIONALE_MIN} characters.`, 'ACCESS_REPORT_RATIONALE_REQUIRED')
      const next = { ...item, decision: { decision, rationale: why, by: actorId, at: now() } }
      persist(items.map((existing, position) => (position === index ? next : existing)))
      record('access.report_decided', actorId, item.studentId, { reportId: id, entryId: item.entryId, decision })
      return { id, status: status(next), decidedAt: next.decision.at }
    },
  }
}

/**
 * The registered read unit `highered.people.access-report` (step 8.27.37): the deciding role's view of the queue through the
 * governed read path. It returns what the queue returns and nothing more, so the reported entry and the student's note are the only
 * record content; the registry, access policy and authorization matrix gate it like any other read.
 */
export const createAccessReportReadHandlers = (store) => ({
  'highered.people.access-report': Object.freeze({
    roles: DECIDING_ROLES,
    run: ({ actor }) => ({ found: true, queue: store.queue(actor.id) }),
  }),
})
