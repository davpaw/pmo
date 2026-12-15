/**
 * The support slot read and the three appointment requests as registered work units (step 8.27.40).
 *
 * The student's confirmed request goes through the proposal gate (access policy, policy check, audit). The owning staff
 * role (an advisor for advising, a support coach for the rest; `services-policies.js`) approves it there, and the student
 * then carries it out: the owning store (`support-appointments.js`) applies the approved change. Nothing here writes a
 * record by itself and nothing new may decide:
 *   - a request is drafted only from fields the server can check (a kind of support, a slot id it issued, an appointment
 *     id the student owns, and `confirmed: true`); the payload keeps nothing else, so no note can reach staff or the ledger;
 *   - another student's appointment, a held slot and a slot reserved for someone else are refused with the same code as a
 *     slot or an appointment that does not exist, so the refusal discloses nothing;
 *   - the owning store checks again when the request is carried out, because a slot can be taken in between.
 */
export const SLOTS_UNIT = 'highered.support.appointment-slots'
export const BOOKING_UNIT = 'highered.support.appointment-booking'
export const RESCHEDULE_UNIT = 'highered.support.appointment-reschedule'
export const CANCEL_UNIT = 'highered.support.appointment-cancel'
export const SUPPORT_REQUEST_UNITS = Object.freeze([BOOKING_UNIT, RESCHEDULE_UNIT, CANCEL_UNIT])

const STUDENT = Object.freeze(['student'])
const ID = /^[A-Za-z0-9_-]{1,64}$/
const refused = (message, code) => Object.assign(new Error(message), { code })
const plain = (value) => (typeof value === 'string' && ID.test(value) ? value : '')

/** Read handler for the open slots of one kind of support: only a student, only slots nobody holds or has reserved for someone else. */
export const createSupportReadHandlers = (store) => Object.freeze({
  [SLOTS_UNIT]: Object.freeze({
    roles: STUDENT,
    run: ({ actor, query = {} }) => ({ type: query.type ?? null, slots: store.openSlots(actor.id, query.type), basis: 'synthetic-calendar' }),
  }),
})

/** Payload guards: run when a request is drafted. They keep only the named fields and ask the store whether the request could succeed now. */
export const createSupportPayloadGuards = (store) => Object.freeze({
  [BOOKING_UNIT]: ({ actor, payload }) => {
    const next = { type: plain(payload.type), slotId: plain(payload.slotId), confirmed: payload.confirmed === true }
    store.checkBook(actor.id, next)
    return next
  },
  [RESCHEDULE_UNIT]: ({ actor, payload }) => {
    const next = { appointmentId: plain(payload.appointmentId), slotId: plain(payload.slotId), confirmed: payload.confirmed === true }
    // The kind of support comes from the student's own appointment, never from the request; the policy uses it to name the deciding role.
    return { ...next, type: store.checkReschedule(actor.id, next.appointmentId, next) }
  },
  [CANCEL_UNIT]: ({ actor, payload }) => {
    const next = { appointmentId: plain(payload.appointmentId), confirmed: payload.confirmed === true }
    return { ...next, type: store.checkCancel(actor.id, next.appointmentId, next) }
  },
})

const guardedFor = (store) => (unitId, kind) => ({ proposal, step, actor }) => {
  if (proposal?.status !== 'approved') throw refused('Only an approved proposal may reach the owning service.', 'NOT_APPROVED')
  if (step?.workUnitId !== unitId) throw refused('The proposal step does not match this handler.', 'WORK_UNIT_MISMATCH')
  // The request is the student's own: it runs for the signed-in student who filed it, never for another person.
  const studentId = proposal.intent?.subject?.id
  if (!studentId || studentId !== actor?.id || proposal.facts?.requestedBy?.id !== studentId) throw refused('A support request is carried out by the student who made it.', 'NOT_THE_REQUESTER')
  const approval = (proposal.approvals ?? []).find((item) => item.actorId && item.actorId !== studentId)
  const appointment = store.applyApproved(studentId, kind, step.payload ?? {}, { approverId: approval?.actorId, approverRoles: approval?.role ? [approval.role] : [] })
  return { status: appointment.status, appointmentId: appointment.id }
}

/** Owner executors: called only from the gate's execute step, after the deciding staff role approved the request. */
export const createSupportActionHandlers = (store) => {
  const guarded = guardedFor(store)
  return Object.freeze({ [BOOKING_UNIT]: guarded(BOOKING_UNIT, 'book'), [RESCHEDULE_UNIT]: guarded(RESCHEDULE_UNIT, 'reschedule'), [CANCEL_UNIT]: guarded(CANCEL_UNIT, 'cancel') })
}
