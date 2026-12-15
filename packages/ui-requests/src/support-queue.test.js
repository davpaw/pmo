import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { apiRequests } from './api.js'
import { REQUESTS_MESSAGES } from './requests-copy.js'
import { SUPPORT_QUEUE_MESSAGES } from './support-queue-copy.js'

// Step 8.27.41: support appointment requests in the shared decision inbox.
const EN = { role: 'advisor', actor: { id: 'a1', roles: ['advisor'] }, preferences: { language: 'en-US', locale: 'en-US', timeZone: 'UTC' }, connection: {} }
const ES = { ...EN, preferences: { language: 'es-US', locale: 'es-US', timeZone: 'UTC' } }
const item = (extra = {}) => ({ id: 'sa-000001', studentId: 'student-1', type: 'advising', change: 'book', slot: { startAt: '2026-12-16T14:00:00Z', endAt: '2026-12-16T14:30:00Z' }, requestedAt: '2026-12-15T09:00:00Z', ...extra })
const draw = (queue, state = EN) => toHtml(apiRequests.render('inbox', { queue: [], recent: [], ...(queue ? { supportAppointmentQueue: queue } : {}) }, state))

test('the section appears only when the platform sent the queue, and shows the request and the slot', () => {
  assert.doesNotMatch(draw(undefined), /data-support-queue/)
  const out = draw([item(), item({ id: 'sa-000002', change: 'reschedule', from: { startAt: '2026-12-17T14:00:00Z', endAt: '2026-12-17T14:30:00Z' } })])
  assert.match(out, /2 support appointment requests are waiting/)
  assert.match(out, /data-support-request="sa-000001" data-support-type="advising" data-support-change="book"/)
  assert.match(out, /Advising appointment/); assert.match(out, /Student: student-1/)
  assert.match(out, /Time asked for: Dec 16, 2026, 2:00 PM to Dec 16, 2026, 2:30 PM/)
  assert.match(out, /Currently booked: Dec 17, 2026/); assert.match(out, /asks to move the appointment/)
  assert.match(draw([]), /No support appointment requests are waiting/)
})

test('accept and decline are one form with a confirmation and a reason box; drafting only fills the box', () => {
  const out = draw([item()])
  assert.match(out, /data-form="support-decide" data-id="sa-000001"/)
  assert.match(out, /type="checkbox" name="confirmed"/)
  assert.match(out, /name="decision" value="accept"/); assert.match(out, /name="decision" value="decline"/)
  assert.match(out, /data-action="requests-draft-reason"/)
  assert.doesNotMatch(out, /data-action="[^"]*support-decide/)
})

test('the submit handler refuses without a confirmation, refuses a decline without a reason, and records once otherwise', async () => {
  const handler = apiRequests.bindings.submit['support-decide']
  const calls = [], views = []
  const store = { change: async (...args) => { calls.push(args); return { ok: true } }, setViewState: (state) => views.push(state) }
  const form = (reason, confirmed) => ({ dataset: { id: 'sa-000001' }, elements: { rationale: { value: reason }, confirmed: { checked: confirmed } } })
  assert.equal((await handler(store, form('', false), { submitter: { value: 'accept' } })).code, 'confirm')
  assert.equal((await handler(store, form('No', false), { submitter: { value: 'decline' } })).code, 'confirm')
  assert.equal((await handler(store, form('  ', true), { submitter: { value: 'decline' } })).code, 'reason')
  assert.equal(calls.length, 0)
  assert.deepEqual(views[0], { supportUi: { error: { id: 'sa-000001', code: 'confirm' } } })
  await handler(store, form('', true), { submitter: { value: 'accept' } })
  await handler(store, form(' Away that day. ', true), { submitter: { value: 'decline' } })
  assert.deepEqual(calls, [
    ['/v1/platform/support-appointments/sa-000001/decide', { decision: 'accept', confirmed: true }],
    ['/v1/platform/support-appointments/sa-000001/decide', { decision: 'decline', confirmed: true, reason: 'Away that day.' }],
  ])
  assert.equal(await handler(store, form('x', true), { submitter: { value: 'other' } }), undefined)
  assert.equal(apiRequests.allows('/v1/platform/support-appointments/sa-000001/decide', 'POST'), true)
  assert.equal(apiRequests.allows('/v1/platform/support-appointments/sa-000001/cancel', 'POST'), false)
})

test('an error is shown beside the form, in both languages', () => {
  const out = toHtml(apiRequests.render('inbox', { queue: [], recent: [], supportAppointmentQueue: [item()] }, { ...EN, viewState: { supportUi: { error: { id: 'sa-000001', code: 'reason' } } } }))
  assert.match(out, /role="alert" data-support-error="reason">Write a reason before you decline\./)
  assert.match(draw([item({ type: 'tutoring' })], ES), /Cita de tutoría/); assert.match(draw([item()], ES), /1 solicitud de cita de apoyo espera su decisión/)
})

test('the messages have the same keys in English and Spanish and are all in the Requests catalog', () => {
  assert.deepEqual(Object.keys(SUPPORT_QUEUE_MESSAGES['es-US']).sort(), Object.keys(SUPPORT_QUEUE_MESSAGES['en-US']).sort())
  for (const language of Object.keys(SUPPORT_QUEUE_MESSAGES)) for (const [key, value] of Object.entries(SUPPORT_QUEUE_MESSAGES[language])) { assert.ok(value.trim(), key); assert.equal(REQUESTS_MESSAGES[language][key], value) }
})
