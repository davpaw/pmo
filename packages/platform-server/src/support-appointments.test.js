import test from 'node:test'
import assert from 'node:assert/strict'
import { createHarness as baseHarness } from './test-harness.js'
import { SUPPORT_APPOINTMENT_CONSENT_SCOPE } from '../../../src/contracts/support-appointment-consent.js'
import { ALL_DECIDING_ROLES, RESERVED_FOR, SUPPORT_TYPES, createSupportAppointmentStore, slotsFrom } from './support-appointments.js'

// Step 8.27.30: server-held support slots, and a governed booking, reschedule and cancel for the student's own appointment.
const SLOTS = '/v1/platform/support-slots'
const APPTS = '/v1/platform/support-appointments'
const slots = async (h, who, type = 'advising') => (await h.call(who, 'GET', SLOTS, { query: { type } })).body.slots
const book = (h, who, body) => h.call(who, 'POST', APPTS, { body: { confirmed: true, ...body } })
const SCOPE = SUPPORT_APPOINTMENT_CONSENT_SCOPE
/** 8.27.46: sharing with staff needs the student's consent scope; unless a test is about that, both students have turned it on. */
const createHarness = ({ consented = true } = {}) => {
  const h = baseHarness()
  if (consented) for (const id of ['student-1', 'student-2']) h.api.consent.set(id, [SCOPE])
  return h
}
const memory = () => { const data = new Map(); return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) } }

test('only slots the server holds are offered: a type, in the future, none reserved for another student', async () => {
  const h = createHarness()
  for (const type of SUPPORT_TYPES) {
    const open = await slots(h, 'student-1', type)
    assert.ok(open.length > 5, type)
    assert.ok(open.every((slot) => slot.type === type && Date.parse(slot.startAt) > h.clock.time && /^slot-/.test(slot.id)))
  }
  const reserved = slotsFrom(new Date(h.clock.time).toISOString()).filter((slot) => slot.reservedFor === RESERVED_FOR && slot.type === 'advising')
  assert.ok(reserved.length > 0)
  const mine = (await slots(h, 'student-1')).map((slot) => slot.id)
  assert.ok(reserved.every((slot) => !mine.includes(slot.id)), 'a slot reserved for another student is not listed')
  const theirs = (await slots(h, RESERVED_FOR)).map((slot) => slot.id)
  assert.ok(reserved.every((slot) => theirs.includes(slot.id)), 'the student it is reserved for sees it')
  assert.equal(JSON.stringify(await slots(h, 'student-1')).includes(RESERVED_FOR), false, 'no slot names who it is held for')
  assert.equal((await h.call('student-1', 'GET', SLOTS, { query: { type: 'golf' } })).status, 400)
  assert.equal((await h.call('student-1', 'GET', SLOTS)).status, 400)
})

test('slots are for students: staff, proxies and other roles cannot read them', async () => {
  const h = createHarness()
  for (const who of ['advisor-1', 'coach-1', 'proxy-1', 'parking-1']) assert.equal((await h.call(who, 'GET', SLOTS, { query: { type: 'advising' } })).status, 403, who)
  assert.equal((await h.call(null, 'GET', SLOTS, { query: { type: 'advising' } })).status, 401)
})

test('a booking needs the student\'s confirmation, holds the slot, shows only to that student and waits for staff', async () => {
  const h = createHarness()
  const [slot] = await slots(h, 'student-1')
  assert.equal((await h.call('student-1', 'POST', APPTS, { body: { type: 'advising', slotId: slot.id } })).status, 400)
  assert.equal((await h.call('student-1', 'POST', APPTS, { body: { type: 'advising', slotId: slot.id, confirmed: 'yes' } })).status, 400)
  assert.equal((await h.call('student-1', 'GET', APPTS)).body.appointments.length, 0, 'an unconfirmed request books nothing')
  const made = await book(h, 'student-1', { type: 'advising', slotId: slot.id })
  assert.equal(made.status, 201)
  assert.deepEqual([made.body.appointment.status, made.body.appointment.slot.startAt], ['requested', slot.startAt])
  assert.equal((await slots(h, 'student-1')).some((item) => item.id === slot.id), false, 'the held slot is no longer offered')
  assert.equal((await slots(h, 'student-2')).some((item) => item.id === slot.id), false, 'nor to anyone else')
  const second = await book(h, 'student-2', { type: 'advising', slotId: slot.id })
  assert.equal(second.status, 409); assert.equal(second.body.error.code, 'SLOT_NOT_AVAILABLE')
  assert.deepEqual((await h.call('student-1', 'GET', APPTS)).body.appointments.map((item) => item.id), [made.body.appointment.id])
  const accepted = await h.call('advisor-1', 'POST', `${APPTS}/${made.body.appointment.id}/decide`, { body: { decision: 'accept', confirmed: true } })
  assert.equal(accepted.status, 200)
  assert.equal((await h.call('student-1', 'GET', APPTS)).body.appointments[0].status, 'confirmed')
})

test('a student cannot book a made-up, past, wrong-type or other student\'s reserved slot', async () => {
  const h = createHarness()
  const reserved = slotsFrom(new Date(h.clock.time).toISOString()).find((slot) => slot.reservedFor === RESERVED_FOR && slot.type === 'advising')
  const [tutor] = await slots(h, 'student-1', 'tutoring')
  const stale = slotsFrom(new Date(h.clock.time - 86400000 * 3).toISOString())[0]
  const missing = await book(h, 'student-1', { type: 'advising', slotId: 'slot-advising-29990101-1400' })
  for (const body of [{ type: 'advising', slotId: reserved.id }, { type: 'advising', slotId: tutor.id }, { type: 'advising', slotId: stale.id }, { type: 'advising', slotId: 'slot-advising-29990101-1400' }]) {
    const out = await book(h, 'student-1', body)
    assert.equal(out.status, 409, JSON.stringify(body)); assert.equal(out.body.error.code, missing.body.error.code)
  }
  for (const body of [{ type: 'advising' }, { type: 'advising', slotId: 5 }, { type: 'advising', slotId: '../x' }]) assert.equal((await book(h, 'student-1', body)).status, 409, JSON.stringify(body))
  for (const body of [{ type: 'golf', slotId: tutor.id }, {}]) assert.equal((await book(h, 'student-1', body)).status, 400, JSON.stringify(body))
  assert.equal(JSON.stringify(missing.body).includes(RESERVED_FOR), false)
  assert.equal((await h.call('student-2', 'GET', APPTS)).body.appointments.length, 0)
})

test('only a student books; staff, proxies and other roles are refused', async () => {
  const h = createHarness()
  const [slot] = await slots(h, 'student-1')
  for (const who of ['advisor-1', 'coach-1', 'proxy-1', 'parking-1']) assert.equal((await book(h, who, { type: 'advising', slotId: slot.id })).status, 403, who)
})

test('another student\'s appointments are never visible, changed or decided by the wrong person', async () => {
  const h = createHarness()
  const open = await slots(h, 'student-1')
  const made = (await book(h, 'student-1', { type: 'advising', slotId: open[0].id })).body.appointment
  await h.call('advisor-1', 'POST', `${APPTS}/${made.id}/decide`, { body: { decision: 'accept', confirmed: true } })
  assert.deepEqual((await h.call('student-2', 'GET', APPTS)).body, { appointments: [] })
  const none = await h.call('student-2', 'POST', `${APPTS}/sa-999999/cancel`, { body: { confirmed: true } })
  for (const path of ['cancel', 'reschedule']) {
    const out = await h.call('student-2', 'POST', `${APPTS}/${made.id}/${path}`, { body: { confirmed: true, slotId: open[1].id } })
    assert.equal(out.status, 404); assert.deepEqual(out.body.error.code, none.body.error.code, `${path} on another student's appointment looks like none`)
  }
  assert.equal(JSON.stringify((await h.call('student-2', 'GET', APPTS)).body).includes(made.id), false)
  assert.equal((await h.call('student-1', 'GET', APPTS)).body.appointments[0].status, 'confirmed', 'it was not touched')
  // The wrong staff role cannot see or decide it either: advising belongs to the advisor.
  const tutoring = (await book(h, 'student-1', { type: 'tutoring', slotId: (await slots(h, 'student-1', 'tutoring'))[0].id })).body.appointment
  assert.equal((await h.call('advisor-1', 'POST', `${APPTS}/${tutoring.id}/decide`, { body: { decision: 'accept', confirmed: true } })).status, 404)
  assert.equal((await h.call('student-1', 'POST', `${APPTS}/${made.id}/decide`, { body: { decision: 'accept', confirmed: true } })).status, 403, 'a student cannot decide')
  const queue = (await h.call('coach-1', 'GET', APPTS)).body.queue
  assert.deepEqual(queue.map((item) => item.id), [tutoring.id], 'staff see only their own kind of support')
  assert.deepEqual(Object.keys(queue[0]).sort(), ['change', 'id', 'requestedAt', 'slot', 'studentId', 'type'])
})

test('reschedule and cancel are requests the student confirms and staff decide; the slot is held until then', async () => {
  const h = createHarness()
  const open = await slots(h, 'student-1')
  const made = (await book(h, 'student-1', { type: 'advising', slotId: open[0].id })).body.appointment
  assert.equal((await h.call('student-1', 'POST', `${APPTS}/${made.id}/reschedule`, { body: { slotId: open[1].id, confirmed: true } })).status, 409, 'a request not yet accepted cannot be moved')
  await h.call('advisor-1', 'POST', `${APPTS}/${made.id}/decide`, { body: { decision: 'accept', confirmed: true } })
  assert.equal((await h.call('student-1', 'POST', `${APPTS}/${made.id}/reschedule`, { body: { slotId: open[1].id } })).status, 400, 'no confirmation, no request')
  const moved = await h.call('student-1', 'POST', `${APPTS}/${made.id}/reschedule`, { body: { slotId: open[1].id, confirmed: true } })
  assert.equal(moved.status, 202)
  assert.deepEqual([moved.body.appointment.status, moved.body.appointment.slot.id, moved.body.appointment.pending.kind, moved.body.appointment.pending.slot.id], ['confirmed', open[0].id, 'reschedule', open[1].id])
  assert.equal((await slots(h, 'student-2')).some((slot) => slot.id === open[1].id), false, 'the asked-for slot is held')
  assert.equal((await h.call('student-1', 'POST', `${APPTS}/${made.id}/cancel`, { body: { confirmed: true } })).status, 409, 'one change at a time')
  assert.equal((await h.call('advisor-1', 'GET', APPTS)).body.queue[0].change, 'reschedule')
  assert.equal((await h.call('advisor-1', 'POST', `${APPTS}/${made.id}/decide`, { body: { decision: 'decline', confirmed: true, reason: 'No time is free.' } })).status, 200)
  let now = (await h.call('student-1', 'GET', APPTS)).body.appointments[0]
  assert.deepEqual([now.slot.id, now.pending], [open[0].id, undefined])
  assert.equal((await slots(h, 'student-2')).some((slot) => slot.id === open[1].id), true, 'a declined move releases the slot')
  await h.call('student-1', 'POST', `${APPTS}/${made.id}/reschedule`, { body: { slotId: open[1].id, confirmed: true } })
  await h.call('advisor-1', 'POST', `${APPTS}/${made.id}/decide`, { body: { decision: 'accept', confirmed: true } })
  now = (await h.call('student-1', 'GET', APPTS)).body.appointments[0]
  assert.deepEqual([now.slot.id, now.pending], [open[1].id, undefined])
  assert.equal((await slots(h, 'student-2')).some((slot) => slot.id === open[0].id), true, 'the old slot is released')
  const cancel = await h.call('student-1', 'POST', `${APPTS}/${made.id}/cancel`, { body: { confirmed: true } })
  assert.equal(cancel.status, 202); assert.equal(cancel.body.appointment.pending.kind, 'cancel')
  assert.equal((await slots(h, 'student-2')).some((slot) => slot.id === open[1].id), false, 'still held until the office decides')
  await h.call('advisor-1', 'POST', `${APPTS}/${made.id}/decide`, { body: { decision: 'accept', confirmed: true } })
  assert.equal((await h.call('student-1', 'GET', APPTS)).body.appointments[0].status, 'cancelled')
  assert.equal((await slots(h, 'student-2')).some((slot) => slot.id === open[1].id), true)
  assert.equal((await h.call('advisor-1', 'POST', `${APPTS}/${made.id}/decide`, { body: { decision: 'accept', confirmed: true } })).status, 409, 'nothing left to decide')
})

test('withdrawing a request that is not yet accepted releases the slot, and a declined booking stays visible', async () => {
  const h = createHarness()
  const open = await slots(h, 'student-1')
  const a = (await book(h, 'student-1', { type: 'advising', slotId: open[0].id })).body.appointment
  const b = (await book(h, 'student-1', { type: 'advising', slotId: open[1].id })).body.appointment
  assert.equal((await h.call('student-1', 'POST', `${APPTS}/${a.id}/cancel`, { body: { confirmed: true } })).body.appointment.status, 'cancelled')
  await h.call('advisor-1', 'POST', `${APPTS}/${b.id}/decide`, { body: { decision: 'decline', confirmed: true, reason: 'No time is free.' } })
  assert.deepEqual((await h.call('student-1', 'GET', APPTS)).body.appointments.map((item) => item.status), ['cancelled', 'declined'])
  assert.deepEqual((await slots(h, 'student-2')).filter((slot) => [open[0].id, open[1].id].includes(slot.id)).length, 2)
})

test('a person cannot decide a request about themselves, and one student cannot hold two things at one time or too many', async () => {
  const h = createHarness()
  const open = await slots(h, 'student-1')
  const made = (await book(h, 'student-1', { type: 'advising', slotId: open[0].id })).body.appointment
  const clash = slotsFrom(new Date(h.clock.time).toISOString()).find((slot) => slot.type === 'learning-center' && slot.startAt === open[0].startAt)
  if (clash) assert.equal((await book(h, 'student-1', { type: 'learning-center', slotId: clash.id })).body.error.code, 'SUPPORT_TIME_CLASH')
  for (const slot of open.slice(1, 5)) assert.equal((await book(h, 'student-1', { type: 'advising', slotId: slot.id })).status, 201)
  assert.equal((await book(h, 'student-1', { type: 'advising', slotId: open[5].id })).body.error.code, 'SUPPORT_LIMIT')
  assert.equal((await h.call('advisor-1', 'POST', `${APPTS}/${made.id}/decide`, { body: { decision: 'maybe', confirmed: true } })).status, 400)
})

test('every action is audited with ids and codes, never a name, a note or free text', async () => {
  const h = createHarness()
  const open = await slots(h, 'student-1')
  const made = (await book(h, 'student-1', { type: 'advising', slotId: open[0].id, need: 'I am anxious about failing', note: 'private' })).body.appointment
  await h.call('advisor-1', 'POST', `${APPTS}/${made.id}/decide`, { body: { decision: 'accept', confirmed: true } })
  await h.call('student-1', 'POST', `${APPTS}/${made.id}/reschedule`, { body: { slotId: open[1].id, confirmed: true } })
  await h.call('advisor-1', 'POST', `${APPTS}/${made.id}/decide`, { body: { decision: 'accept', confirmed: true } })
  await h.call('student-1', 'POST', `${APPTS}/${made.id}/cancel`, { body: { confirmed: true } })
  const kinds = h.api.audit.entries().map((entry) => entry.event.type).filter((type) => type.startsWith('support.appointment_'))
  assert.deepEqual(kinds, ['support.appointment_requested', 'support.appointment_decided', 'support.appointment_change_requested', 'support.appointment_decided', 'support.appointment_change_requested'])
  const first = h.api.audit.query({ type: 'support.appointment_requested' })[0].event
  assert.equal(first.actor.id, 'student-1'); assert.equal(first.payload.consent, 'confirmed-by-student')
  assert.equal(h.api.audit.query({ type: 'support.appointment_decided' })[0].event.actor.id, 'advisor-1')
  const text = JSON.stringify(h.api.audit.entries().filter((entry) => entry.event.type.startsWith('support.appointment_')))
  assert.equal(/anxious|private|failing/.test(text), false)
  assert.equal(JSON.stringify(h.api.supportAppointments.listFor('student-1')).includes('anxious'), false, 'no need text is stored')
})

test('the store survives a restart, and an unreadable store stops the server instead of looking empty', async () => {
  const h = createHarness()
  const open = await slots(h, 'student-1')
  await book(h, 'student-1', { type: 'advising', slotId: open[0].id })
  h.restart()
  assert.equal((await h.call('student-1', 'GET', APPTS)).body.appointments.length, 1)
  assert.throws(() => createSupportAppointmentStore({ storage: { getItem: () => '{bad', setItem() {} } }), /unreadable/)
  assert.throws(() => createSupportAppointmentStore({ storage: { getItem: () => '{}', setItem() {} } }), /expected shape/)
  assert.throws(() => createSupportAppointmentStore({}), /needs storage/)
  const failing = createSupportAppointmentStore({ storage: { ...memory(), setItem() { throw new Error('disk full') } }, consentFor: () => [SCOPE] })
  assert.throws(() => failing.book('student-1', { type: 'advising', slotId: failing.openSlots('student-1', 'advising')[0].id, confirmed: true }), /disk full/)
  assert.equal(failing.listFor('student-1').length, 0, 'a failed write leaves memory matching disk')
  assert.ok(ALL_DECIDING_ROLES.includes('advisor') && ALL_DECIDING_ROLES.includes('support-coach'))
})

// The role matrix for these routes (the registry-backed matrix cannot list them yet: src/contracts is outside step 8.27.30's scope).
test('role matrix: students book and read, only the owning staff role decides, every other role is refused', async () => {
  const { ACTORS } = await import('./test-harness.js')
  const h = createHarness()
  const open = await slots(h, 'student-1')
  const made = (await book(h, 'student-1', { type: 'advising', slotId: open[0].id })).body.appointment
  const rows = []
  for (const actor of ACTORS) {
    const roles = actor.roles
    const student = roles.includes('student')
    const decider = roles.includes('advisor')
    const slotsStatus = (await h.call(actor.id, 'GET', SLOTS, { query: { type: 'advising' } })).status
    const pick = student ? (await slots(h, actor.id)).find((slot) => slot.id !== open[0].id) : open[1]
    const bookStatus = (await book(h, actor.id, { type: 'advising', slotId: pick.id })).status
    const decideStatus = actor.id === 'student-1' ? null : (await h.call(actor.id, 'POST', `${APPTS}/${made.id}/decide`, { body: { decision: 'bogus', confirmed: true } })).status
    rows.push([actor.id, slotsStatus, bookStatus, decideStatus])
    assert.equal(slotsStatus, student ? 200 : 403, `${actor.id} slots`)
    assert.equal(bookStatus, student ? 201 : 403, `${actor.id} book`)
    if (decideStatus !== null) assert.equal(decideStatus, student ? 403 : decider ? 400 : (roles.includes('support-coach') ? 404 : 403), `${actor.id} decide`)
  }
  assert.ok(rows.length >= 30)
})

// Step 8.27.41: the waiting requests reach the deciding role on the inbox; a decision is confirmed, a decline says why, and the student sees the outcome.
const INBOX = '/v1/platform/inbox'
test('the inbox carries the waiting support requests to the deciding role only, and no one sees the other role\'s', async () => {
  const h = createHarness()
  const [a] = await slots(h, 'student-1', 'advising'), [t] = await slots(h, 'student-1', 'tutoring'), [l] = await slots(h, 'student-1', 'learning-center')
  const adv = (await book(h, 'student-1', { type: 'advising', slotId: a.id })).body.appointment
  const tut = (await book(h, 'student-1', { type: 'tutoring', slotId: t.id })).body.appointment
  const lc = (await book(h, 'student-1', { type: 'learning-center', slotId: l.id })).body.appointment
  const advisorQueue = (await h.call('advisor-1', 'GET', INBOX)).body.supportAppointmentQueue
  const coachQueue = (await h.call('coach-1', 'GET', INBOX)).body.supportAppointmentQueue
  assert.deepEqual(advisorQueue.map((item) => item.id), [adv.id])
  assert.deepEqual(coachQueue.map((item) => item.id).sort(), [lc.id, tut.id].sort())
  assert.deepEqual(Object.keys(advisorQueue[0]).sort(), ['change', 'id', 'requestedAt', 'slot', 'studentId', 'type'], 'the request and the slot, nothing else of the student')
  for (const who of ['student-1', 'proxy-1', 'parking-1']) assert.equal('supportAppointmentQueue' in (await h.call(who, 'GET', INBOX)).body, false, who)
})

test('a decision needs the deciding person\'s confirmation, a decline needs a reason, and the student reads the outcome', async () => {
  const h = createHarness()
  const [slot, other] = await slots(h, 'student-1', 'advising')
  const made = (await book(h, 'student-1', { type: 'advising', slotId: slot.id })).body.appointment
  const decide = (body) => h.call('advisor-1', 'POST', `${APPTS}/${made.id}/decide`, { body })
  assert.equal((await decide({ decision: 'accept' })).body.error.code, 'CONFIRMATION_REQUIRED')
  assert.equal((await decide({ decision: 'accept', confirmed: 'yes' })).status, 400)
  assert.equal((await decide({ decision: 'decline', confirmed: true })).body.error.code, 'REASON_REQUIRED')
  assert.equal((await decide({ decision: 'decline', confirmed: true, reason: '   ' })).status, 400)
  assert.equal((await decide({ decision: 'decline', confirmed: true, reason: 'x'.repeat(501) })).body.error.code, 'REASON_TOO_LONG')
  assert.equal((await h.call('student-1', 'GET', APPTS)).body.appointments[0].status, 'requested', 'nothing was recorded by the refused decisions')
  assert.equal((await decide({ decision: 'decline', confirmed: true, reason: 'The advisor is away that day.' })).status, 200)
  const seen = (await h.call('student-1', 'GET', APPTS)).body.appointments[0]
  assert.equal(seen.status, 'declined')
  assert.deepEqual([seen.outcome.decision, seen.outcome.change, seen.outcome.reason], ['decline', 'book', 'The advisor is away that day.'])
  assert.equal(JSON.stringify(h.api.audit.query({ type: 'support.appointment_decided' })).includes('away that day'), false, 'the audit trail holds no reason text')
  // An accepted booking, then a declined move: the outcome says the move was declined and the appointment stays.
  const second = (await book(h, 'student-1', { type: 'advising', slotId: other.id })).body.appointment
  await h.call('advisor-1', 'POST', `${APPTS}/${second.id}/decide`, { body: { decision: 'accept', confirmed: true } })
  assert.equal((await h.call('student-1', 'GET', APPTS)).body.appointments.find((item) => item.id === second.id).outcome.decision, 'accept')
  const [next] = await slots(h, 'student-1', 'advising')
  await h.call('student-1', 'POST', `${APPTS}/${second.id}/reschedule`, { body: { slotId: next.id, confirmed: true } })
  assert.equal((await h.call('student-1', 'GET', APPTS)).body.appointments.find((item) => item.id === second.id).outcome, undefined, 'a new request clears the earlier outcome')
  await h.call('advisor-1', 'POST', `${APPTS}/${second.id}/decide`, { body: { decision: 'decline', confirmed: true, reason: 'That time is taken.' } })
  const kept = (await h.call('student-1', 'GET', APPTS)).body.appointments.find((item) => item.id === second.id)
  assert.deepEqual([kept.status, kept.outcome.change, kept.outcome.reason], ['confirmed', 'reschedule', 'That time is taken.'])
})

// Step 8.27.46: the consent scope for sharing a support appointment with the staff who decide it.
const turn = (h, who, scopes) => h.call(who, 'PUT', '/v1/platform/consent', { body: { scopes } })

test('the scope is named, off until the student turns it on, and a booking with it off sends nothing to staff and says why', async () => {
  const h = createHarness({ consented: false })
  assert.equal(SCOPE, 'support-appointment')
  assert.deepEqual((await h.call('student-1', 'GET', '/v1/platform/consent')).body.scopes, [], 'no default is granted in code')
  const open = await slots(h, 'student-1')
  const refused = await book(h, 'student-1', { type: 'advising', slotId: open[0].id })
  assert.equal(refused.status, 409)
  assert.equal(refused.body.error.code, 'CONSENT_REQUIRED')
  assert.deepEqual((await h.call('student-1', 'GET', APPTS)).body.appointments, [], 'nothing was written')
  assert.deepEqual((await h.call('advisor-1', 'GET', APPTS)).body.queue, [], 'nothing reached the advisor')
  assert.equal((await slots(h, 'student-1')).length, open.length, 'the slot is not held')
  assert.equal(h.api.audit.query({ type: 'support.appointment_requested' }).length, 0)
  // Turning it on lets the same request through, and the audit event names the scope.
  assert.equal((await turn(h, 'student-1', [SCOPE])).status, 200)
  const made = await book(h, 'student-1', { type: 'advising', slotId: open[0].id })
  assert.equal(made.status, 201)
  assert.equal(h.api.audit.query({ type: 'support.appointment_requested' })[0].event.payload.consentScope, SCOPE)
})

test('reschedule and cancel of a confirmed appointment need the scope; taking back a waiting request does not', async () => {
  const h = createHarness()
  const open = await slots(h, 'student-1')
  const first = (await book(h, 'student-1', { type: 'advising', slotId: open[0].id })).body.appointment
  const second = (await book(h, 'student-1', { type: 'advising', slotId: open[1].id })).body.appointment
  await h.call('advisor-1', 'POST', `${APPTS}/${first.id}/decide`, { body: { decision: 'accept', confirmed: true } })
  assert.equal((await turn(h, 'student-1', [])).status, 200)
  for (const [path, body] of [[`${APPTS}/${first.id}/reschedule`, { slotId: open[2].id, confirmed: true }], [`${APPTS}/${first.id}/cancel`, { confirmed: true }]]) {
    const refused = await h.call('student-1', 'POST', path, { body })
    assert.deepEqual([refused.status, refused.body.error.code], [409, 'CONSENT_REQUIRED'], path)
  }
  assert.equal((await h.call('student-1', 'GET', APPTS)).body.appointments.find((item) => item.id === first.id).pending, undefined, 'no change was requested')
  const withdrawn = await h.call('student-1', 'POST', `${APPTS}/${second.id}/cancel`, { body: { confirmed: true } })
  assert.equal(withdrawn.status, 202)
  assert.equal(withdrawn.body.appointment.status, 'cancelled', 'a request the office has not seen can be taken back with the scope off')
})

test('turning the scope off withdraws what waits from the staff queue and from a decision; turning it on restores it', async () => {
  const h = createHarness()
  const open = await slots(h, 'student-1')
  const made = (await book(h, 'student-1', { type: 'advising', slotId: open[0].id })).body.appointment
  assert.equal((await h.call('advisor-1', 'GET', APPTS)).body.queue.length, 1)
  await turn(h, 'student-1', [])
  assert.deepEqual((await h.call('advisor-1', 'GET', APPTS)).body.queue, [])
  assert.deepEqual((await h.call('advisor-1', 'GET', INBOX)).body.supportAppointmentQueue, [])
  assert.equal((await h.call('advisor-1', 'POST', `${APPTS}/${made.id}/decide`, { body: { decision: 'accept', confirmed: true } })).status, 404)
  assert.equal((await h.call('student-1', 'GET', APPTS)).body.appointments.length, 1, 'the student still reads their own appointment')
  await turn(h, 'student-1', [SCOPE])
  assert.equal((await h.call('advisor-1', 'GET', APPTS)).body.queue.length, 1)
  assert.equal((await h.call('advisor-1', 'POST', `${APPTS}/${made.id}/decide`, { body: { decision: 'accept', confirmed: true } })).status, 200)
})

test('consent is the signed-in student\'s own: a request body cannot supply it and another student\'s consent is never read or used', async () => {
  const h = createHarness({ consented: false })
  const open = await slots(h, 'student-1')
  await turn(h, 'student-2', [SCOPE])
  const forged = await h.call('student-1', 'POST', APPTS, { body: { type: 'advising', slotId: open[0].id, confirmed: true, consentScopes: [SCOPE], consent: true, studentId: 'student-2' } })
  assert.equal(forged.body.error.code, 'CONSENT_REQUIRED', 'student-2 consenting does not speak for student-1')
  assert.deepEqual((await h.call('student-1', 'GET', '/v1/platform/consent')).body.scopes, [], 'student-1 reads only their own consent')
  const history = (await h.call('student-1', 'GET', '/v1/platform/consent')).body.history
  assert.equal(history.length, 0, 'student-2\'s grant is not in student-1\'s history')
  assert.equal((await h.call('student-2', 'GET', '/v1/platform/consent')).body.scopes.includes(SCOPE), true)
  // The store has no way to be handed consent per call.
  const store = createSupportAppointmentStore({ storage: memory() })
  assert.throws(() => store.book('student-1', { type: 'advising', slotId: open[0].id, confirmed: true }), (error) => error.code === 'CONSENT_REQUIRED', 'with no consent source nothing is shared')
})

test('through the proposal gate: the consent policy requires the scope and nothing reaches the approval queue without it', async () => {
  const { SERVICES_POLICIES } = await import('../../../src/contracts/services-policies.js')
  const { SUPPORT_APPOINTMENT_UNITS } = await import('../../../src/contracts/support-appointment-consent.js')
  const policy = SERVICES_POLICIES.find((item) => item.id === 'support.appointment-requests.consent')
  assert.equal(policy.consentScope, SCOPE); assert.equal(policy.effect, 'require_consent')
  assert.deepEqual(policy.appliesTo.workUnitIds, SUPPORT_APPOINTMENT_UNITS)
  const h = createHarness({ consented: false })
  const open = await slots(h, 'student-1')
  const refused = await h.call('student-1', 'POST', '/v1/support/appointment-booking', { body: { payload: { type: 'advising', slotId: open[0].id, confirmed: true } } })
  assert.equal(refused.body.error.code, 'CONSENT_REQUIRED')
  assert.deepEqual((await h.call('advisor-1', 'GET', INBOX)).body.supportAppointmentQueue, [])
})
