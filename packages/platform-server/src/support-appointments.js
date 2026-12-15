import { createEvent } from '../../../src/contracts/event.js'
import { SUPPORT_APPOINTMENT_CONSENT_SCOPE, SUPPORT_CONSENT_REQUIRED } from '../../../src/contracts/support-appointment-consent.js'

/**
 * Support appointments (step 8.27.30): server-held slots for advising, the learning center and peer tutoring, and a
 * governed booking, reschedule and cancel for the student's own appointment.
 *
 * Nothing here is a free write, and nothing is invented:
 *   - slots come from this store only (a synthetic calendar behind `slotsFrom`, replaced when a college publishes its own);
 *     the screen offers nothing else, and a booking names a slot id the server issued;
 *   - a booking, a reschedule and a cancel are each a request the student confirms (`confirmed: true`) and the owning staff
 *     role accepts or declines; a slot is held while a request waits and is released when it is declined or cancelled;
 *   - a student reads only their own appointments; a slot that another student holds, or that is reserved for another
 *     student, is never listed, and naming it answers like a slot that does not exist;
 *   - an appointment of another student answers like one that does not exist;
 *   - staff see the appointments waiting for their type (appointment id, student id, type, time), never a student's note;
 *     no need text is stored at all, so none can reach staff or the ledger;
 *   - a decline carries a reason the student reads on their own appointment; the reason is not copied to the audit trail;
 *   - the audit trail holds ids and codes only; the person who asked cannot decide their own request.
 * A booking, a reschedule and a cancel of a confirmed appointment reach staff, so each needs the student's consent scope
 * `support-appointment` (step 8.27.46), read from the consent store through `consentFor`, never from the request. With no
 * consent source the store refuses, so a caller that forgot to wire one shares nothing. Taking back a request the office
 * has not seen needs no consent. When the student turns the scope off, what already waits is withdrawn from the staff queue
 * (and cannot be decided) until it is turned on again; the student still reads their own appointments. A store that cannot be read is an error at startup, never an empty store.
 */
export const SUPPORT_APPOINTMENTS_KEY = 'support-appointments-v1'
export const SUPPORT_TYPES = Object.freeze(['advising', 'learning-center', 'tutoring'])
/** Who decides each type. */
export const DECIDING_ROLES = Object.freeze({ advising: Object.freeze(['advisor']), 'learning-center': Object.freeze(['support-coach']), tutoring: Object.freeze(['support-coach']) })
export const ALL_DECIDING_ROLES = Object.freeze([...new Set(Object.values(DECIDING_ROLES).flat())])
export const DECISIONS = Object.freeze(['accept', 'decline'])
const HORIZON_DAYS = 14
const MAX_ACTIVE = 5
const MAX_ITEMS = 5000
const MAX_REASON = 500
const DAY_MS = 86400000
const SLOT_ID = /^slot-(advising|learning-center|tutoring)-[0-9]{8}-[0-9]{4}$/
const ITEM_ID = /^sa-[0-9]{6}$/
/** UTC hours of the day's slots. The 15:00 slot of every day is reserved for one named student in this fixture, so a held slot is exercised. */
const HOURS = Object.freeze({ advising: [14, 15, 16], 'learning-center': [13, 15], tutoring: [17, 18] })
export const RESERVED_HOUR = 15
export const RESERVED_FOR = 'student-2'
const MINUTES = Object.freeze({ advising: 30, 'learning-center': 45, tutoring: 60 })

export class SupportAppointmentError extends Error {
  constructor(message, code = 'SUPPORT_APPOINTMENT_INVALID', status = 400) {
    super(message)
    this.name = 'SupportAppointmentError'
    this.code = code
    this.status = status
  }
}

const pad = (n, width = 2) => String(n).padStart(width, '0')
const slotId = (type, date) => `slot-${type}-${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}-${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}`

/** Every slot the calendar holds from the day after `nowIso`, weekdays only, with who it is reserved for (private to the server). */
export const slotsFrom = (nowIso) => {
  const base = new Date(nowIso); base.setUTCHours(0, 0, 0, 0)
  const out = []
  for (let offset = 1; offset <= HORIZON_DAYS; offset++) {
    const day = new Date(base.getTime() + offset * DAY_MS)
    if ([0, 6].includes(day.getUTCDay())) continue
    for (const type of SUPPORT_TYPES) {
      for (const hour of HOURS[type]) {
        const start = new Date(day.getTime() + hour * 3600000)
        out.push({ id: slotId(type, start), type, startAt: start.toISOString(), endAt: new Date(start.getTime() + MINUTES[type] * 60000).toISOString(), reservedFor: hour === RESERVED_HOUR ? RESERVED_FOR : null })
      }
    }
  }
  return out
}

const ACTIVE = new Set(['requested', 'confirmed'])

export const createSupportAppointmentStore = ({ storage, key = SUPPORT_APPOINTMENTS_KEY, audit = null, now = () => new Date().toISOString(), consentFor = () => [] } = {}) => {
  if (!storage) throw new TypeError('createSupportAppointmentStore needs storage.')
  const load = () => {
    const raw = storage.getItem(key)
    if (raw === null || raw === undefined) return []
    let parsed
    try { parsed = JSON.parse(raw) } catch { throw new SupportAppointmentError('The support appointment store is unreadable. Restore it from backup before starting.', 'SUPPORT_STORE_CORRUPT', 503) }
    if (!Array.isArray(parsed)) throw new SupportAppointmentError('The support appointment store is not in the expected shape.', 'SUPPORT_STORE_CORRUPT', 503)
    return parsed
  }
  let items = load()
  const persist = (next) => {
    // Persist first: if the write fails, memory still matches disk and the caller sees the error.
    storage.setItem(key, JSON.stringify(next))
    items = next
  }
  const record = (type, actorId, item, payload = {}) => audit?.append({
    event: createEvent({ type, entityRefs: [{ type: 'person', id: item.studentId }, { type: 'support_appointment', id: item.id }], actor: { kind: 'person', id: actorId }, at: now(), payload: { appointmentId: item.id, supportType: item.type, ...payload } }),
  })
  /** Slot ids a request holds: the appointment's own slot while it is active, and the slot a pending move asks for. */
  const heldIds = () => new Set(items.flatMap((item) => (ACTIVE.has(item.status) ? [item.slotId, ...(item.pending?.kind === 'reschedule' ? [item.pending.slotId] : [])] : [])))
  const slotById = (id) => (typeof id === 'string' && SLOT_ID.test(id) ? slotsFrom(now()).find((slot) => slot.id === id) ?? null : null)
  const future = (slot) => Date.parse(slot.startAt) > Date.parse(now())
  /** A slot this student may take: it exists, is still ahead, is held by nobody and is not reserved for someone else. */
  const takeable = (studentId, id, type) => {
    const slot = slotById(id)
    if (!slot || !future(slot) || (type && slot.type !== type) || (slot.reservedFor && slot.reservedFor !== studentId) || heldIds().has(slot.id)) return null
    return slot
  }
  const slotView = (slot) => ({ id: slot.id, type: slot.type, startAt: slot.startAt, endAt: slot.endAt })
  const own = (item) => ({
    id: item.id, type: item.type, status: item.status, slot: { id: item.slotId, startAt: item.startAt, endAt: item.endAt }, requestedAt: item.requestedAt,
    ...(item.pending ? { pending: item.pending.kind === 'cancel' ? { kind: 'cancel', requestedAt: item.pending.requestedAt } : { kind: 'reschedule', requestedAt: item.pending.requestedAt, slot: { id: item.pending.slotId, startAt: item.pending.startAt, endAt: item.pending.endAt } } } : {}),
    ...(item.decidedAt ? { decidedAt: item.decidedAt } : {}),
    // The student sees how the office answered the last request: the decision, what it was about and, for a decline, the reason given.
    ...(item.outcome ? { outcome: item.outcome } : {}),
  })
  const requireStudent = (studentId) => { if (!studentId) throw new SupportAppointmentError('A support request comes from the signed-in student.', 'SUPPORT_PERSON_REQUIRED', 403) }
  const requireConfirmed = (confirmed) => { if (confirmed !== true) throw new SupportAppointmentError('The student confirms the request before it is sent.', 'CONFIRMATION_REQUIRED') }
  /** Sharing with staff needs the student's own consent; the answer says why and nothing has been written or sent. */
  const shares = (studentId) => consentFor(studentId).includes(SUPPORT_APPOINTMENT_CONSENT_SCOPE)
  const requireConsent = (studentId) => {
    if (!shares(studentId)) throw new SupportAppointmentError('Turn on sharing support appointments in your privacy settings first. Nothing was sent to staff.', SUPPORT_CONSENT_REQUIRED, 409)
  }
  const find = (studentId, id) => {
    const item = typeof id === 'string' && ITEM_ID.test(id) ? items.find((candidate) => candidate.id === id && candidate.studentId === studentId) : null
    // Another student's appointment answers exactly like one that does not exist.
    if (!item) throw new SupportAppointmentError('No such appointment.', 'APPOINTMENT_NOT_FOUND', 404)
    return item
  }
  const replace = (item, next) => persist(items.map((existing) => (existing === item ? next : existing)))

  /** The checks of a booking, a reschedule and a cancel, with no write: the gate runs them when a request is drafted and each action runs them again when it is carried out. */
  const checkBook = (studentId, { type, slotId: id, confirmed } = {}) => {
    requireStudent(studentId); requireConfirmed(confirmed); requireConsent(studentId)
    if (!SUPPORT_TYPES.includes(type)) throw new SupportAppointmentError('Choose a kind of support.', 'SUPPORT_TYPE_INVALID')
    const slot = takeable(studentId, id, type)
    // A slot that is held or reserved for someone else answers like one that is not offered.
    if (!slot) throw new SupportAppointmentError('That time is not available.', 'SLOT_NOT_AVAILABLE', 409)
    const mine = items.filter((item) => item.studentId === studentId && ACTIVE.has(item.status))
    if (mine.length >= MAX_ACTIVE) throw new SupportAppointmentError('You have too many upcoming appointments. Cancel one first.', 'SUPPORT_LIMIT', 429)
    if (mine.some((item) => item.startAt === slot.startAt)) throw new SupportAppointmentError('You already have an appointment at that time.', 'SUPPORT_TIME_CLASH', 409)
    if (items.length >= MAX_ITEMS) throw new SupportAppointmentError('Too many requests are waiting. Try again later.', 'SUPPORT_LIMIT', 429)
    return slot
  }
  const checkReschedule = (studentId, id, { slotId: toId, confirmed } = {}) => {
    requireStudent(studentId); requireConfirmed(confirmed); requireConsent(studentId)
    const item = find(studentId, id)
    // Only an appointment the office has accepted is moved; a request still waiting is withdrawn and asked for again.
    if (item.status !== 'confirmed') throw new SupportAppointmentError('Only a confirmed appointment can be moved.', 'APPOINTMENT_NOT_CONFIRMED', 409)
    if (item.pending) throw new SupportAppointmentError('A change to this appointment is already waiting for a decision.', 'CHANGE_ALREADY_REQUESTED', 409)
    const slot = takeable(studentId, toId, item.type)
    if (!slot) throw new SupportAppointmentError('That time is not available.', 'SLOT_NOT_AVAILABLE', 409)
    if (items.some((other) => other.studentId === studentId && other !== item && ACTIVE.has(other.status) && other.startAt === slot.startAt)) throw new SupportAppointmentError('You already have an appointment at that time.', 'SUPPORT_TIME_CLASH', 409)
    return { item, slot }
  }
  const checkCancel = (studentId, id, { confirmed } = {}) => {
    requireStudent(studentId); requireConfirmed(confirmed)
    const item = find(studentId, id)
    if (!ACTIVE.has(item.status)) throw new SupportAppointmentError('This appointment is no longer active.', 'APPOINTMENT_NOT_ACTIVE', 409)
    // Only a confirmed appointment goes to staff to be cancelled; taking back a waiting request shares nothing.
    if (item.status === 'confirmed') requireConsent(studentId)
    if (item.pending) throw new SupportAppointmentError('A change to this appointment is already waiting for a decision.', 'CHANGE_ALREADY_REQUESTED', 409)
    return item
  }

  return {
    /** Draft-time checks for the proposal gate; nothing is written. */
    checkBook: (studentId, input) => { checkBook(studentId, input); return input.type },
    /** Each returns the kind of support, which the policy needs to name the deciding role. */
    checkReschedule: (studentId, id, input) => checkReschedule(studentId, id, input).item.type,
    checkCancel: (studentId, id, input) => checkCancel(studentId, id, input).type,
    /** Open slots of one type for this student: nothing held, reserved for someone else or already past. */
    openSlots(studentId, type) {
      requireStudent(studentId)
      if (!SUPPORT_TYPES.includes(type)) throw new SupportAppointmentError('Choose a kind of support.', 'SUPPORT_TYPE_INVALID')
      return slotsFrom(now()).filter((slot) => slot.type === type && future(slot) && (!slot.reservedFor || slot.reservedFor === studentId) && !heldIds().has(slot.id)).map(slotView)
    },
    /** The student's own appointments, soonest first; declined and cancelled ones stay listed so the outcome is visible. */
    listFor: (studentId) => items.filter((item) => item.studentId === studentId).map(own).sort((a, b) => a.slot.startAt.localeCompare(b.slot.startAt)),
    /** What waits for a deciding role: the appointment, the student's id, the kind and the time. Nothing the student wrote. */
    queue: (actorRoles, actorId) => items.filter((item) => item.studentId !== actorId && shares(item.studentId) && (item.status === 'requested' || (item.status === 'confirmed' && item.pending)) && DECIDING_ROLES[item.type].some((role) => actorRoles.includes(role))).map((item) => ({
      id: item.id, studentId: item.studentId, type: item.type, change: item.status === 'confirmed' && item.pending ? item.pending.kind : 'book', slot: { startAt: item.pending?.kind === 'reschedule' ? item.pending.startAt : item.startAt, endAt: item.pending?.kind === 'reschedule' ? item.pending.endAt : item.endAt }, ...(item.pending?.kind === 'reschedule' ? { from: { startAt: item.startAt, endAt: item.endAt } } : {}), requestedAt: item.pending?.requestedAt ?? item.requestedAt,
    })),
    book(studentId, { type, slotId: id, confirmed } = {}) {
      const slot = checkBook(studentId, { type, slotId: id, confirmed })
      const item = { id: `sa-${pad(items.length + 1, 6)}`, studentId, type, slotId: slot.id, startAt: slot.startAt, endAt: slot.endAt, status: 'requested', requestedAt: now(), pending: null, decidedAt: null }
      persist([...items, item])
      record('support.appointment_requested', studentId, item, { slotId: slot.id, consent: 'confirmed-by-student', consentScope: SUPPORT_APPOINTMENT_CONSENT_SCOPE })
      return own(item)
    },
    reschedule(studentId, id, { slotId: toId, confirmed } = {}) {
      const { item, slot } = checkReschedule(studentId, id, { slotId: toId, confirmed })
      const next = { ...item, outcome: null, pending: { kind: 'reschedule', slotId: slot.id, startAt: slot.startAt, endAt: slot.endAt, requestedAt: now() } }
      replace(item, next)
      record('support.appointment_change_requested', studentId, next, { change: 'reschedule', slotId: slot.id, fromSlotId: item.slotId, consentScope: SUPPORT_APPOINTMENT_CONSENT_SCOPE })
      return own(next)
    },
    cancel(studentId, id, { confirmed } = {}) {
      const item = checkCancel(studentId, id, { confirmed })
      if (item.status === 'requested') {
        // Withdrawing a request the office has not accepted needs no decision: the student takes back their own request.
        const withdrawn = { ...item, status: 'cancelled', decidedAt: now() }
        replace(item, withdrawn)
        record('support.appointment_withdrawn', studentId, withdrawn, { slotId: item.slotId })
        return own(withdrawn)
      }
      const next = { ...item, outcome: null, pending: { kind: 'cancel', requestedAt: now() } }
      replace(item, next)
      record('support.appointment_change_requested', studentId, next, { change: 'cancel', slotId: item.slotId, consentScope: SUPPORT_APPOINTMENT_CONSENT_SCOPE })
      return own(next)
    },
    /**
     * Carry out a request the gate approved (8.27.40). The deciding staff role's approval of the proposal is the decision, so
     * the change is applied as accepted: a booking is confirmed, a move takes the new slot, a cancel ends the appointment.
     * Everything the request checks is checked again here, and the approver must hold the role for the appointment's kind.
     */
    applyApproved(studentId, kind, input, { approverId, approverRoles = [] } = {}) {
      const at = now()
      const decider = (type) => { if (!approverId || approverId === studentId || !DECIDING_ROLES[type].some((role) => approverRoles.includes(role))) throw new SupportAppointmentError('The owning staff role has not approved this request.', 'NOT_APPROVED_BY_OWNER', 403) }
      if (kind === 'book') {
        const slot = checkBook(studentId, input)
        decider(input.type)
        const item = { id: `sa-${pad(items.length + 1, 6)}`, studentId, type: input.type, slotId: slot.id, startAt: slot.startAt, endAt: slot.endAt, status: 'confirmed', requestedAt: at, pending: null, decidedAt: at, outcome: { decision: 'accept', change: 'book', decidedAt: at } }
        persist([...items, item])
        record('support.appointment_requested', studentId, item, { slotId: slot.id, consent: 'confirmed-by-student', consentScope: SUPPORT_APPOINTMENT_CONSENT_SCOPE, via: 'proposal' })
        record('support.appointment_decided', approverId, item, { change: 'book', decision: 'accept', via: 'proposal' })
        return own(item)
      }
      if (kind === 'reschedule') {
        const { item, slot } = checkReschedule(studentId, input.appointmentId, input)
        decider(item.type)
        const next = { ...item, slotId: slot.id, startAt: slot.startAt, endAt: slot.endAt, pending: null, decidedAt: at, outcome: { decision: 'accept', change: 'reschedule', decidedAt: at } }
        replace(item, next)
        record('support.appointment_decided', approverId, next, { change: 'reschedule', decision: 'accept', via: 'proposal', slotId: slot.id, fromSlotId: item.slotId })
        return own(next)
      }
      if (kind === 'cancel') {
        const item = checkCancel(studentId, input.appointmentId, input)
        decider(item.type)
        const next = { ...item, status: 'cancelled', pending: null, decidedAt: at, outcome: { decision: 'accept', change: 'cancel', decidedAt: at } }
        replace(item, next)
        record('support.appointment_decided', approverId, next, { change: 'cancel', decision: 'accept', via: 'proposal', slotId: item.slotId })
        return own(next)
      }
      throw new SupportAppointmentError('Unknown support request.', 'SUPPORT_REQUEST_UNKNOWN')
    },
    /** Staff accept or decline the one thing waiting on an appointment: a booking, a move or a cancel. */
    decide(actorId, actorRoles, id, { decision, confirmed, reason } = {}) {
      const item = typeof id === 'string' && ITEM_ID.test(id) ? items.find((candidate) => candidate.id === id) : null
      if (!item || !shares(item.studentId) || !DECIDING_ROLES[item.type].some((role) => actorRoles.includes(role))) throw new SupportAppointmentError('No such appointment.', 'APPOINTMENT_NOT_FOUND', 404)
      if (item.studentId === actorId) throw new SupportAppointmentError('Someone else decides a request about your own appointment.', 'SEPARATION_OF_DUTIES', 403)
      if (!DECISIONS.includes(decision)) throw new SupportAppointmentError('Decide accept or decline.', 'SUPPORT_DECISION_INVALID')
      // The deciding person confirms, and a decline says why in words the student can read (kept on the appointment, never in the audit trail).
      if (confirmed !== true) throw new SupportAppointmentError('The deciding person confirms the decision before it is recorded.', 'CONFIRMATION_REQUIRED')
      const why = typeof reason === 'string' ? reason.trim() : ''
      if (decision === 'decline' && !why) throw new SupportAppointmentError('Say why the request is declined.', 'REASON_REQUIRED')
      if (why.length > MAX_REASON) throw new SupportAppointmentError('The reason is too long.', 'REASON_TOO_LONG')
      const waiting = item.status === 'requested' ? 'book' : item.status === 'confirmed' && item.pending ? item.pending.kind : null
      if (!waiting) throw new SupportAppointmentError('Nothing is waiting for a decision on this appointment.', 'NOTHING_TO_DECIDE', 409)
      const at = now(), accept = decision === 'accept'
      let next
      if (waiting === 'book') next = { ...item, status: accept ? 'confirmed' : 'declined', decidedAt: at }
      else if (waiting === 'cancel') next = accept ? { ...item, status: 'cancelled', pending: null, decidedAt: at } : { ...item, pending: null }
      else next = accept ? { ...item, slotId: item.pending.slotId, startAt: item.pending.startAt, endAt: item.pending.endAt, pending: null, decidedAt: at } : { ...item, pending: null }
      next = { ...next, outcome: { decision, change: waiting, decidedAt: at, ...(decision === 'decline' ? { reason: why } : {}) } }
      replace(item, next)
      record('support.appointment_decided', actorId, next, { change: waiting, decision, reasonGiven: decision === 'decline' })
      return { id, status: next.status, change: waiting, decision }
    },
  }
}
