import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { apiRequests } from './api.js'
import { TICKET_MESSAGES } from './tickets-copy.js'
import { ticketBindings } from './tickets-actions.js'

// Step 8.10.19: service tickets on the student's Requests screen and in the office queue.
const EN = { role: 'student', actor: { id: 's1', roles: ['student'] }, preferences: { language: 'en-US', locale: 'en-US', timeZone: 'UTC' } }
const ES = { ...EN, preferences: { language: 'es-US', locale: 'es-US', timeZone: 'UTC' } }
const ROOM = { id: 'room-issue', kind: 'ticket', office: 'residence-life', words: { 'en-US': { title: 'Room issue' }, 'es-US': { title: 'Problema de habitación' } } }
const withTypes = (state = EN, ticketUi) => ({ ...state, resources: { 'request-types': { status: 'loaded', data: { types: [ROOM] } } }, viewState: ticketUi ? { ticketUi } : {} })
const TICKET = { id: 'st-000001', reference: 'T-4F7K2Q', typeId: 'room-issue', office: 'residence-life', status: 'open', what: 'The heater does not turn on', where: 'Maple 214', detail: 'Cold <b>since</b> Monday.', notes: [{ at: '2026-12-20T15:00:00Z', text: 'A technician is booked.' }], createdAt: '2026-12-20T14:14:00Z', updatedAt: '2026-12-20T15:00:00Z', studentId: 'student-1' }
const screen = (state, data = { proposals: [] }) => toHtml(apiRequests.render('proposals', data, state))

test('a ticket pill opens the form; the form names the office and has the three fields with their limits', () => {
  assert.match(screen(withTypes()), /data-action="ticket-open" data-id="room-issue"/)
  assert.doesNotMatch(screen(withTypes()), /data-ticket-form/)
  const open = screen(withTypes(EN, { open: 'room-issue', values: {}, errors: {} }))
  assert.match(open, /data-ticket-form="room-issue"/); assert.match(open, /Goes to Residence life\. Only that office and you can read it\./)
  assert.equal((open.match(/<textarea/g) ?? []).length >= 3, true); assert.match(open, /Up to 500 characters\. Do not include passwords\./)
  assert.match(screen(withTypes(ES, { open: 'room-issue' })), /Va a Residence life\. Solo esa oficina y usted pueden leerlo\./)
  const errors = screen(withTypes(EN, { open: 'room-issue', errors: { what: true, where: true } }))
  assert.match(errors, /Say what is wrong, in up to 120 characters\./); assert.match(errors, /Say where/)
  assert.match(screen(withTypes(EN, { open: 'room-issue', refused: 'SERVICE_TICKET_OFFICE_NOT_CONNECTED' })), /The ticket was not sent \(SERVICE_TICKET_OFFICE_NOT_CONNECTED\)\. Nothing was recorded\./)
})

test('a sent ticket shows its reference and who has it; the list shows status, office, date, notes and the retention line, and escapes what was written', () => {
  assert.match(screen(withTypes(EN, { sent: { reference: 'T-4F7K2Q', office: 'residence-life' } })), /Ticket sent[\s\S]*Reference T-4F7K2Q[\s\S]*With Residence life/)
  const list = screen(withTypes(), { proposals: [], serviceTickets: [TICKET], serviceTicketRetentionMonths: 12 })
  assert.match(list, /Your tickets/); assert.match(list, /data-ticket-status="open"/); assert.match(list, /Reference T-4F7K2Q/); assert.match(list, /With Residence life · Updated /)
  assert.match(list, /A technician is booked\./); assert.match(list, /Closed tickets are kept 12 months, then removed\./)
  assert.match(screen(withTypes(), { proposals: [], serviceTickets: [{ ...TICKET, what: '<img src=x onerror=alert(1)>', status: 'closed' }], serviceTicketRetentionMonths: 1 }), /&lt;img/)
  assert.doesNotMatch(screen(withTypes(), { proposals: [], serviceTickets: [{ ...TICKET, what: '<img src=x>' }] }), /<img/)
  assert.match(screen(withTypes(ES), { proposals: [], serviceTickets: [{ ...TICKET, status: 'in-progress' }], serviceTicketRetentionMonths: 1 }), /Sus tickets[\s\S]*En curso[\s\S]*1 mes, y luego|se conservan 1 mes/)
  assert.doesNotMatch(screen(withTypes(), { proposals: [], serviceTickets: [] }), /data-tickets/)
  assert.doesNotMatch(list, /student-1/, 'the student view never shows a student id')
})

const OFFICE = { ...EN, role: 'housing-coordinator', actor: { id: 'housing-1', roles: ['housing-coordinator'] } }
test('the office queue and one opened ticket show the student, the place and the text, with a note and close, and a closed ticket has no form', () => {
  const queue = toHtml(apiRequests.render('inbox', { actorId: 'h', queue: [], recent: [], ticketQueue: [TICKET, { ...TICKET, id: 'st-000002', status: 'in-progress', reference: 'T-7C1D9A' }] }, OFFICE))
  assert.match(queue, /Service tickets for your office/); assert.match(queue, /Each time you open one, it is recorded\./)
  assert.match(queue, /data-ticket-row="st-000001"/); assert.match(queue, /Student: student-1/); assert.match(queue, /Maple 214 · T-4F7K2Q/)
  assert.match(queue, /data-action="ticket-read" data-id="st-000001"/); assert.match(queue, /aria-label="Open ticket T-4F7K2Q"/)
  assert.match(toHtml(apiRequests.render('inbox', { actorId: 'h', queue: [], recent: [], ticketQueue: [] }, OFFICE)), /No tickets are waiting for your office\./)
  assert.doesNotMatch(toHtml(apiRequests.render('inbox', { actorId: 'h', queue: [], recent: [] }, OFFICE)), /data-ticket-queue/, 'a role that reads no tickets sees no queue')
  const detail = toHtml(apiRequests.render('detail', { ticket: TICKET }, OFFICE))
  assert.match(detail, /data-ticket-detail="st-000001"/); assert.match(detail, /Cold &lt;b&gt;since&lt;\/b&gt; Monday\./); assert.match(detail, /Note for the student/); assert.match(detail, /value="note"/); assert.match(detail, /value="close"/)
  assert.doesNotMatch(toHtml(apiRequests.render('detail', { ticket: { ...TICKET, status: 'closed' } }, OFFICE)), /ticket-office/)
  assert.match(toHtml(apiRequests.render('inbox', { actorId: 'h', queue: [], recent: [], ticketQueue: [TICKET] }, { ...OFFICE, preferences: ES.preferences })), /Tickets de servicio de su oficina/)
})

test('the ticket paths are allowed for the controls and no other', () => {
  const allows = apiRequests.allows
  assert.equal(allows('/v1/platform/service-tickets', 'POST'), true); assert.equal(allows('/v1/platform/service-tickets/st-000001', 'GET'), true)
  assert.equal(allows('/v1/platform/service-tickets/st-000001/note', 'POST'), true); assert.equal(allows('/v1/platform/service-tickets/st-000001/close', 'POST'), true)
  assert.equal(allows('/v1/platform/service-tickets/st-000001', 'DELETE'), false); assert.equal(allows('/v1/platform/service-tickets', 'PUT'), false)
  assert.equal(allows('/v1/platform/service-ticket-settings', 'PUT'), false, 'settings are not a screen control')
})

const formOf = (values) => ({ dataset: { type: 'room-issue', id: 'st-000001' }, ...values })
const withForm = async (values, run) => {
  const original = globalThis.FormData
  globalThis.FormData = class { get(name) { return values[name] ?? null } }
  try { return await run() } finally { globalThis.FormData = original }
}
const fakeStore = (reply = { status: 201, body: { ticket: { reference: 'T-4F7K2Q', office: 'residence-life' } } }) => {
  const calls = { change: [], view: [], detail: [] }
  return { calls, getState: () => ({ viewState: {} }), setViewState: (patch) => calls.view.push(patch), loadDetail: (path) => calls.detail.push(path), change: async (path, body, method) => { calls.change.push({ path, body, method }); return reply } }
}

test('sending checks the words first, then makes one write and shows the reference; a refusal keeps the words and says why', async () => {
  const bad = fakeStore()
  await withForm({ what: '', where: 'Maple', detail: '' }, () => ticketBindings.submit['service-ticket'](bad, formOf({})))
  assert.equal(bad.calls.change.length, 0); assert.deepEqual(bad.calls.view.at(-1).ticketUi.errors, { what: true })
  const ok = fakeStore()
  await withForm({ what: ' No heat ', where: 'Maple 214', detail: '' }, () => ticketBindings.submit['service-ticket'](ok, formOf({})))
  assert.deepEqual(ok.calls.change, [{ path: '/v1/platform/service-tickets', body: { typeId: 'room-issue', what: 'No heat', where: 'Maple 214' }, method: 'POST' }])
  assert.deepEqual(ok.calls.view.at(-1).ticketUi.sent, { reference: 'T-4F7K2Q', office: 'residence-life' })
  const refused = fakeStore({ status: 409, body: { error: { code: 'SERVICE_TICKET_OFFICE_NOT_CONNECTED' } } })
  await withForm({ what: 'x', where: 'y', detail: 'z' }, () => ticketBindings.submit['service-ticket'](refused, formOf({})))
  assert.equal(refused.calls.view.at(-1).ticketUi.refused, 'SERVICE_TICKET_OFFICE_NOT_CONNECTED'); assert.equal(refused.calls.view.at(-1).ticketUi.values.what, 'x')
  const long = fakeStore()
  await withForm({ what: 'x', where: 'y', detail: 'z'.repeat(501) }, () => ticketBindings.submit['service-ticket'](long, formOf({})))
  assert.equal(long.calls.change.length, 0); assert.deepEqual(long.calls.view.at(-1).ticketUi.errors, { detail: true })
})

test('the office opens a ticket with a read, adds a note and closes with one write each, and a note needs words', async () => {
  const store = fakeStore({ status: 200, body: {} })
  ticketBindings.click['ticket-read'](store, { dataset: { id: 'st-000001' } })
  assert.deepEqual(store.calls.detail, ['/v1/platform/service-tickets/st-000001'])
  await withForm({ text: '' }, () => ticketBindings.submit['ticket-office'](store, formOf({}), { submitter: { value: 'note' } }))
  assert.equal(store.calls.change.length, 0); assert.equal(store.calls.view.at(-1).ticketUi.noteError, 'st-000001')
  await withForm({ text: 'Booked for Friday.' }, () => ticketBindings.submit['ticket-office'](store, formOf({}), { submitter: { value: 'note' } }))
  await withForm({ text: '' }, () => ticketBindings.submit['ticket-office'](store, formOf({}), { submitter: { value: 'close' } }))
  assert.deepEqual(store.calls.change.map((call) => [call.path, call.body]), [['/v1/platform/service-tickets/st-000001/note', { text: 'Booked for Friday.' }], ['/v1/platform/service-tickets/st-000001/close', {}]])
  assert.equal(await ticketBindings.submit['ticket-office'](store, formOf({}), { submitter: { value: 'delete' } }), undefined)
})

test('every ticket message exists in both languages with the same keys', () => {
  assert.deepEqual(Object.keys(TICKET_MESSAGES['es-US']).sort(), Object.keys(TICKET_MESSAGES['en-US']).sort())
})
