import test from 'node:test'
import assert from 'node:assert/strict'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { UNIT_EXPECTATIONS } from './authorization-matrix-expectations.js'
import { SERVICES_POLICIES } from '../../../src/contracts/services-policies.js'
import { ACTORS, TEST_POLICIES, createHarness as baseHarness } from './test-harness.js'
import { BOOKING_UNIT, CANCEL_UNIT, RESCHEDULE_UNIT, SLOTS_UNIT, SUPPORT_REQUEST_UNITS } from './support-units.js'
import { RESERVED_FOR } from './support-appointments.js'
import { SUPPORT_APPOINTMENT_CONSENT_SCOPE } from '../../../src/contracts/support-appointment-consent.js'

const createHarness = ({ consented = true } = {}) => {
  const h = baseHarness({ seedPolicies: [...TEST_POLICIES, ...SERVICES_POLICIES.filter((policy) => policy.id.startsWith('support.appointment-requests.'))] })
  // 8.27.46: sharing with staff needs the student's consent scope; these tests are about the gate, so both students have turned it on.
  if (consented) for (const id of ['student-1', 'student-2']) h.api.consent.set(id, [SUPPORT_APPOINTMENT_CONSENT_SCOPE])
  return h
}

// Step 8.27.40: the slot read and the three appointment requests are registered work units that run through the proposal gate.
const APPTS = '/v1/platform/support-appointments'
const BOOK = '/v1/support/appointment-booking'
const MOVE = '/v1/support/appointment-reschedule'
const CANCEL = '/v1/support/appointment-cancel'
const SLOTS = '/v1/support/appointment-slots'

const slotsOf = async (h, who, type = 'advising') => (await h.call(who, 'GET', SLOTS, { query: { type } })).body.data.slots
const propose = (h, who, path, payload) => h.call(who, 'POST', path, { body: { payload } })
const person = (id) => ({ id, kind: 'person', roles: ACTORS.find((actor) => actor.id === id).roles })
/** The student carries out their own approved request, as the execute route does. */
const carryOut = (h, who, id) => h.api.executeApprovedProposal(id, { actor: person(who), session: { authenticated: true, subjectId: who, roles: person(who).roles, scopes: ['highered:*'], stepUpVerified: true } })
const appointments = async (h, who) => (await h.call(who, 'GET', APPTS)).body.appointments

test('the four units are registered, have a reviewed matrix row and the three requests are the student\'s own lifecycle units', () => {
  for (const id of [SLOTS_UNIT, ...SUPPORT_REQUEST_UNITS]) {
    assert.ok(GW_MCP_WORK_UNIT_REGISTRY.some((unit) => unit.id === id), id)
    assert.ok(Object.hasOwn(UNIT_EXPECTATIONS, id), id)
  }
  assert.equal(GW_MCP_WORK_UNIT_REGISTRY.find((unit) => unit.id === SLOTS_UNIT).effect, 'read')
  for (const id of SUPPORT_REQUEST_UNITS) assert.equal(GW_MCP_WORK_UNIT_REGISTRY.find((unit) => unit.id === id).effect, 'propose')
})

test('the slot read through the registered unit lists what the dedicated route lists, to a student only', async () => {
  const h = createHarness()
  const viaUnit = await slotsOf(h, 'student-1')
  const viaRoute = (await h.call('student-1', 'GET', '/v1/platform/support-slots', { query: { type: 'advising' } })).body.slots
  assert.deepEqual(viaUnit, viaRoute)
  assert.ok(viaUnit.length > 5)
  assert.equal(JSON.stringify(viaUnit).includes(RESERVED_FOR), false)
  for (const who of ['advisor-1', 'coach-1', 'parking-1']) assert.equal((await h.call(who, 'GET', SLOTS, { query: { type: 'advising' } })).status, 403, who)
  assert.equal((await h.call('student-1', 'GET', SLOTS, { query: { type: 'golf' } })).status, 400)
})

const approve = (h, who, id) => h.call(who, 'POST', `/v1/platform/proposals/${id}/approve`, { body: { rationale: 'Reviewed the request' } })
/** Book through the dedicated route and have staff accept, so a confirmed appointment exists. */
const confirmed = async (h, slotId, type = 'advising') => {
  await h.call('student-1', 'POST', APPTS, { body: { type, slotId, confirmed: true } })
  const mine = (await appointments(h, 'student-1')).at(-1)
  await h.call('advisor-1', 'POST', `${APPTS}/${mine.id}/decide`, { body: { decision: 'accept', confirmed: true } })
  return mine
}

test('a booking request goes through the gate, needs the owning role\'s approval, books nothing before, and keeps no note', async () => {
  const h = createHarness()
  const [slot] = await slotsOf(h, 'student-1')
  assert.equal((await propose(h, 'student-1', BOOK, { type: 'advising', slotId: slot.id })).status, 409, 'unconfirmed is refused')
  const filed = await propose(h, 'student-1', BOOK, { type: 'advising', slotId: slot.id, confirmed: true, note: 'private words' })
  assert.equal(filed.status, 202, JSON.stringify(filed.body))
  assert.equal(filed.body.proposal.decision.requiredApprovals[0].role, 'advisor')
  assert.equal((await appointments(h, 'student-1')).length, 0, 'filing books nothing')
  await assert.rejects(carryOut(h, 'student-1', filed.body.proposal.id), /approved/)
  assert.equal((await approve(h, 'coach-1', filed.body.proposal.id)).status >= 400, true, 'a support coach does not decide advising')
  assert.equal((await approve(h, 'advisor-1', filed.body.proposal.id)).status, 200)
  assert.equal((await carryOut(h, 'student-1', filed.body.proposal.id)).status, 'executed')
  const [made] = await appointments(h, 'student-1')
  assert.equal(made.status, 'confirmed')
  assert.equal(JSON.stringify(h.api.proposals.snapshot()).includes('private words'), false, 'no note is kept')
  assert.equal((await slotsOf(h, 'student-2')).some((item) => item.id === slot.id), false, 'the booked slot is no longer offered')
})

test('a tutoring request is decided by a support coach', async () => {
  const h = createHarness()
  const [slot] = await slotsOf(h, 'student-1', 'tutoring')
  const filed = await propose(h, 'student-1', BOOK, { type: 'tutoring', slotId: slot.id, confirmed: true })
  assert.equal(filed.body.proposal.decision.requiredApprovals[0].role, 'support-coach')
  assert.equal((await approve(h, 'coach-1', filed.body.proposal.id)).status, 200)
  assert.equal((await carryOut(h, 'student-1', filed.body.proposal.id)).status, 'executed')
})

test('a held slot, a reserved slot and another student\'s appointment are refused like ones that do not exist', async () => {
  const h = createHarness()
  const [slot] = await slotsOf(h, 'student-1')
  await h.call('student-1', 'POST', APPTS, { body: { type: 'advising', slotId: slot.id, confirmed: true } })
  const mine = (await appointments(h, 'student-1'))[0]
  await h.call('advisor-1', 'POST', `${APPTS}/${mine.id}/decide`, { body: { decision: 'accept', confirmed: true } })
  const code = async (who, path, payload) => { const r = await propose(h, who, path, payload); return [r.status, r.body.error?.code] }
  // held
  assert.deepEqual(await code('student-2', BOOK, { type: 'advising', slotId: slot.id, confirmed: true }), await code('student-2', BOOK, { type: 'advising', slotId: 'slot-advising-20300101-1400', confirmed: true }))
  // reserved for student-2, asked by student-1
  const reserved = h.api.supportAppointments && (await slotsOf(h, RESERVED_FOR)).find((item) => new Date(item.startAt).getUTCHours() === 15)
  assert.ok(reserved)
  assert.deepEqual(await code('student-1', BOOK, { type: 'advising', slotId: reserved.id, confirmed: true }), await code('student-1', BOOK, { type: 'advising', slotId: 'slot-advising-20300101-1400', confirmed: true }))
  // another student's appointment
  const [free] = await slotsOf(h, 'student-2')
  const strange = await code('student-2', MOVE, { appointmentId: mine.id, slotId: free.id, confirmed: true })
  assert.deepEqual(strange, await code('student-2', MOVE, { appointmentId: 'sa-999999', slotId: free.id, confirmed: true }))
  assert.deepEqual(await code('student-2', CANCEL, { appointmentId: mine.id, confirmed: true }), await code('student-2', CANCEL, { appointmentId: 'sa-999999', confirmed: true }))
})

test('reschedule and cancel go through the gate for the student\'s own confirmed appointment', async () => {
  const h = createHarness()
  const open = await slotsOf(h, 'student-1')
  const mine = await confirmed(h, open[0].id)
  const move = await propose(h, 'student-1', MOVE, { appointmentId: mine.id, slotId: open[2].id, confirmed: true })
  assert.equal(move.status, 202, JSON.stringify(move.body))
  assert.equal((await appointments(h, 'student-1'))[0].slot.id, open[0].id, 'nothing moves before approval')
  await approve(h, 'advisor-1', move.body.proposal.id)
  assert.equal((await carryOut(h, 'student-1', move.body.proposal.id)).status, 'executed')
  assert.equal((await appointments(h, 'student-1'))[0].slot.id, open[2].id)
  const cancel = await propose(h, 'student-1', CANCEL, { appointmentId: mine.id, confirmed: true })
  await approve(h, 'advisor-1', cancel.body.proposal.id)
  assert.equal((await carryOut(h, 'student-1', cancel.body.proposal.id)).status, 'executed')
  assert.equal((await appointments(h, 'student-1'))[0].status, 'cancelled')
  assert.equal((await slotsOf(h, 'student-2')).some((item) => item.id === open[2].id), true, 'the released slot is offered again')
})

test('staff, proxies and other roles cannot file these requests, and another person cannot carry one out', async () => {
  const h = createHarness()
  const [slot] = await slotsOf(h, 'student-1')
  for (const who of ['advisor-1', 'coach-1', 'proxy-1', 'parking-1']) assert.equal((await propose(h, who, BOOK, { type: 'advising', slotId: slot.id, confirmed: true })).status, 403, who)
  const filed = await propose(h, 'student-1', BOOK, { type: 'advising', slotId: slot.id, confirmed: true })
  await assert.rejects(carryOut(h, 'student-2', filed.body.proposal.id))
  assert.equal((await appointments(h, 'student-1')).length, 0)
})
