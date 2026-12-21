import test from 'node:test'
import assert from 'node:assert/strict'
import { createHarness } from './test-harness.js'

const words = (title) => ({ 'en-US': { title }, 'es-US': { title: `${title} (es)` } })
const TYPES = [
  { id: 'room-issue', kind: 'ticket', office: 'residence-life', words: words('Room issue') },
  { id: 'wifi', kind: 'ticket', office: 'it', words: words('Wi-Fi') },
  { id: 'lonely', kind: 'ticket', office: 'no-staff', words: words('Unstaffed') },
]
const SETTINGS = { offices: { 'residence-life': ['housing-coordinator'], it: ['dining-manager'] }, retentionMonths: 12 }
const READ_SECRET = 'THE-HEATER-TEXT-1234'
const TICKET = { typeId: 'room-issue', what: READ_SECRET, where: 'Maple 214', detail: 'Cold since Monday.' }

const setup = async (options = {}) => {
  const h = createHarness(options)
  assert.equal((await h.call('admin-1', 'PUT', '/v1/platform/request-types', { body: { types: TYPES } })).status, 200)
  assert.equal((await h.call('admin-1', 'PUT', '/v1/platform/service-ticket-settings', { body: SETTINGS })).status, 200)
  return h
}
const raise = async (h, who = 'student-1', body = TICKET) => (await h.call(who, 'POST', '/v1/platform/service-tickets', { body })).body.ticket

test('a student raises a ticket and gets a reference; it reaches the owning office and the student alone', async () => {
  const h = await setup()
  const made = await h.call('student-1', 'POST', '/v1/platform/service-tickets', { body: TICKET })
  assert.equal(made.status, 201)
  const ticket = made.body.ticket
  assert.match(ticket.reference, /^T-[A-Z2-9]{6}$/); assert.equal(ticket.status, 'open'); assert.equal(ticket.office, 'residence-life')
  assert.equal(ticket.studentId, undefined, 'the student view holds no student id')
  const own = await h.call('student-1', 'GET', '/v1/platform/service-tickets')
  assert.deepEqual(own.body.tickets.map((item) => item.id), [ticket.id]); assert.equal(own.body.queue, undefined); assert.equal(own.body.retentionMonths, 12)
  const queue = (await h.call('housing-1', 'GET', '/v1/platform/service-tickets')).body.queue
  assert.deepEqual(queue.map((item) => [item.id, item.studentId]), [[ticket.id, 'student-1']])
  assert.equal((await h.call('housing-1', 'GET', `/v1/platform/service-tickets/${ticket.id}`)).status, 200)
  assert.equal((await h.call('student-1', 'GET', `/v1/platform/service-tickets/${ticket.id}`)).status, 200)
})

test('another student, another office and every other role are refused, and each refusal and read is audited with the reader', async () => {
  const h = await setup()
  const ticket = await raise(h)
  for (const who of ['student-2', 'dining-manager-none', 'advisor-1', 'registrar-1', 'admin-1']) {
    const r = await h.call(who === 'dining-manager-none' ? 'dining-1' : who, 'GET', `/v1/platform/service-tickets/${ticket.id}`)
    assert.equal(r.status, 404, who)
  }
  assert.equal((await h.call('student-2', 'GET', '/v1/platform/service-tickets')).body.tickets.length, 0)
  for (const who of ['advisor-1', 'registrar-1', 'admin-1', 'student-2']) assert.equal((await h.call(who, 'GET', '/v1/platform/service-tickets')).body.queue, undefined, who)
  assert.deepEqual((await h.call('dining-1', 'GET', '/v1/platform/service-tickets')).body.queue.map((item) => item.office), [], 'the IT office staff see no residence-life ticket')
  assert.equal((await h.call('dining-1', 'POST', `/v1/platform/service-tickets/${ticket.id}/close`, { body: {} })).status, 404)
  await h.call('housing-1', 'GET', `/v1/platform/service-tickets/${ticket.id}`)
  const denied = h.api.audit.query({ type: 'service_ticket.denied' }).map((entry) => entry.event.actor.id)
  assert.ok(['student-2', 'dining-1', 'advisor-1', 'registrar-1', 'admin-1'].every((id) => denied.includes(id)), denied.join())
  const reads = h.api.audit.query({ type: 'service_ticket.read' })
  assert.ok(reads.some((entry) => entry.event.actor.id === 'housing-1' && entry.event.payload.office === 'residence-life' && entry.event.payload.as === 'office'))
})

test('the ticket text is never in the audit, and a ticket is not reachable by any agent or model route', async () => {
  const h = await setup()
  const ticket = await raise(h)
  await h.call('housing-1', 'POST', `/v1/platform/service-tickets/${ticket.id}/note`, { body: { text: 'NOTE-TEXT-9876' } })
  await h.call('housing-1', 'GET', `/v1/platform/service-tickets/${ticket.id}`)
  const everything = JSON.stringify(h.api.audit.query({}))
  assert.ok(!everything.includes(READ_SECRET) && !everything.includes('NOTE-TEXT-9876') && !everything.includes('Maple 214'))
  const { GW_MCP_WORK_UNIT_REGISTRY } = await import('../../../src/contracts/gw-mcp-work-units.js')
  assert.ok(!GW_MCP_WORK_UNIT_REGISTRY.some((unit) => /service-ticket/.test(unit.id) || /service-ticket/.test(unit.api?.path ?? '')), 'no registered work unit exposes tickets to an agent')
  const { MODEL_ACCESS, TICKET_ACCESS } = await import('../../../src/contracts/service-tickets.js')
  assert.equal(MODEL_ACCESS, 'never'); assert.deepEqual(TICKET_ACCESS.model, [])
})

test('the office reads, notes and closes; the student sees the note and the status; nobody else writes', async () => {
  const h = await setup()
  const ticket = await raise(h)
  const noted = await h.call('housing-1', 'POST', `/v1/platform/service-tickets/${ticket.id}/note`, { body: { text: 'A technician is booked for Friday.' } })
  assert.equal(noted.body.ticket.status, 'in-progress')
  assert.equal((await h.call('student-1', 'POST', `/v1/platform/service-tickets/${ticket.id}/note`, { body: { text: 'x' } })).status, 403)
  assert.equal((await h.call('student-1', 'POST', `/v1/platform/service-tickets/${ticket.id}/close`, { body: {} })).status, 403)
  assert.equal((await h.call('housing-1', 'POST', `/v1/platform/service-tickets/${ticket.id}/note`, { body: { text: 'y'.repeat(501) } })).status, 400)
  const seen = (await h.call('student-1', 'GET', `/v1/platform/service-tickets/${ticket.id}`)).body.ticket
  assert.equal(seen.status, 'in-progress'); assert.equal(seen.notes[0].text, 'A technician is booked for Friday.')
  const closed = await h.call('housing-1', 'POST', `/v1/platform/service-tickets/${ticket.id}/close`, { body: { text: 'Fixed.' } })
  assert.equal(closed.body.ticket.status, 'closed'); assert.ok(closed.body.ticket.closedAt)
  assert.equal((await h.call('housing-1', 'POST', `/v1/platform/service-tickets/${ticket.id}/close`, { body: {} })).status, 409)
  assert.equal((await h.call('housing-1', 'POST', `/v1/platform/service-tickets/${ticket.id}/note`, { body: { text: 'late' } })).status, 409)
})

test('a ticket is checked: only a student sends one, on a ticket type with a staffed office, with nothing extra', async () => {
  const h = await setup()
  const post = (who, body) => h.call(who, 'POST', '/v1/platform/service-tickets', { body })
  assert.equal((await post('housing-1', TICKET)).status, 403)
  assert.equal((await post('student-1', { ...TICKET, what: '' })).status, 400)
  assert.equal((await post('student-1', { ...TICKET, studentId: 'student-2' })).status, 400)
  assert.equal((await post('student-1', { ...TICKET, typeId: 'dinner' })).status, 404)
  const unstaffed = await post('student-1', { ...TICKET, typeId: 'lonely' })
  assert.equal(unstaffed.status, 409); assert.equal(unstaffed.body.error?.code ?? unstaffed.body.code, 'SERVICE_TICKET_OFFICE_NOT_CONNECTED')
  for (let n = 0; n < 10; n += 1) assert.equal((await post('student-2', TICKET)).status, 201)
  assert.equal((await post('student-2', TICKET)).status, 429)
})

test('closed tickets are removed after the retention period set in setup, open ones never; 12 months when none is set', async () => {
  const h = await setup()
  const DAY = 86400000
  const open = await raise(h), done = await raise(h)
  await h.call('housing-1', 'POST', `/v1/platform/service-tickets/${done.id}/close`, { body: {} })
  h.advance(364 * DAY); h.renewTokens()
  assert.equal((await h.call('student-1', 'GET', '/v1/platform/service-tickets')).body.tickets.length, 2, 'just under 12 months')
  h.advance(3 * DAY); h.renewTokens()
  const after = (await h.call('student-1', 'GET', '/v1/platform/service-tickets')).body.tickets
  assert.deepEqual(after.map((item) => item.id), [open.id])
  assert.equal(h.api.audit.query({ type: 'service_ticket.purged' })[0].event.payload.removed, 1)
  assert.equal((await h.call('admin-1', 'PUT', '/v1/platform/service-ticket-settings', { body: { offices: SETTINGS.offices, retentionMonths: 0 } })).status, 400)
  assert.equal((await h.call('housing-1', 'PUT', '/v1/platform/service-ticket-settings', { body: SETTINGS })).status, 403)
})

test('the student sees their tickets on the Requests read and the office sees its queue on the inbox read, nobody else sees any', async () => {
  const h = await setup()
  const ticket = await raise(h)
  const proposals = (await h.call('student-1', 'GET', '/v1/platform/proposals')).body
  assert.deepEqual(proposals.serviceTickets.map((item) => item.id), [ticket.id]); assert.equal(proposals.serviceTicketRetentionMonths, 12)
  assert.deepEqual((await h.call('student-2', 'GET', '/v1/platform/proposals')).body.serviceTickets, [])
  assert.equal((await h.call('housing-1', 'GET', '/v1/platform/proposals')).body.serviceTickets, undefined)
  assert.deepEqual((await h.call('housing-1', 'GET', '/v1/platform/inbox')).body.ticketQueue.map((item) => item.id), [ticket.id])
  for (const who of ['student-1', 'advisor-1', 'registrar-1', 'admin-1', 'dining-1']) assert.equal((await h.call(who, 'GET', '/v1/platform/inbox')).body.ticketQueue?.length ?? 0, 0, who)
  assert.ok(h.api.audit.query({ type: 'service_ticket.listed' }).some((entry) => entry.event.actor.id === 'housing-1'))
})
