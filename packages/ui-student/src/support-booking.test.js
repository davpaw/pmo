import { showCalendar } from './schedule-test-helpers.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { studentModule } from './index.js'
import { ACCEPTANCE_MESSAGES } from './acceptance-copy.js'
import { SUPPORT_BOOKING_MESSAGES } from './support-booking-copy.js'
import { supportBookingBindings } from './support-booking-actions.js'
import { bookingAllows, slotsOf, upcomingOf } from './support-booking-model.js'
import { eventsFor, itemsOn } from './schedule-model.js'

// Step 8.27.30: the Support screen offers only the platform's open times, and books, reschedules and cancels through governed requests.
const response = (body, status = 200) => ({ status, json: async () => body })
const slot = (type, day, hour) => ({ id: `slot-${type}-${day.replaceAll('-', '')}-${hour}00`, type, startAt: `${day}T${hour}:00:00.000Z`, endAt: `${day}T${hour}:30:00.000Z` })
const OPEN = { advising: [slot('advising', '2026-12-16', '14'), slot('advising', '2026-12-17', '16')], tutoring: [slot('tutoring', '2026-12-16', '17')], 'learning-center': [] }

/** A stand-in for the platform that answers as the real one does: only the signed-in student's appointments, only open times. */
const platform = ({ appointments = [], slotsStatus = 200, appointmentsStatus = 200, bookStatus = 201, bookCode = null, open = OPEN } = {}) => {
  const server = { appointments: structuredClone(appointments), calls: [], open }
  server.fetchImpl = async (url, options = {}) => {
    const parsed = new URL(url), path = parsed.pathname, method = options.method ?? 'GET', body = options.body ? JSON.parse(options.body) : null
    server.calls.push([method, path + parsed.search, body])
    if (path.endsWith('/auth/session')) return response({ actor: { id: 'student-1', roles: ['student'] } })
    if (path === '/v1/registration/schedule') return response({ data: { found: true, credits: 12, canRegister: true, meetings: [], waitlist: [], holds: [] } })
    if (path === '/v1/platform/support-slots') return slotsStatus === 200 ? response({ type: parsed.searchParams.get('type'), slots: server.open[parsed.searchParams.get('type')] ?? [] }) : response({ error: { code: 'X' } }, slotsStatus)
    if (path === '/v1/platform/support-appointments' && method === 'GET') return appointmentsStatus === 200 ? response({ appointments: server.appointments }) : response({ error: { code: 'X' } }, appointmentsStatus)
    if (path === '/v1/platform/support-appointments' && method === 'POST') {
      if (bookStatus !== 201) return response({ error: { code: bookCode ?? (bookStatus === 409 ? 'SLOT_NOT_AVAILABLE' : 'X') } }, bookStatus)
      const found = Object.values(server.open).flat().find((item) => item.id === body.slotId)
      const made = { id: 'sa-000001', type: body.type, status: 'requested', slot: { id: found.id, startAt: found.startAt, endAt: found.endAt }, requestedAt: '2026-12-10T15:00:00.000Z' }
      server.appointments.push(made)
      return response({ appointment: made }, 201)
    }
    const change = /^\/v1\/platform\/support-appointments\/(sa-\d{6})\/(reschedule|cancel)$/.exec(path)
    if (change && method === 'POST') {
      const item = server.appointments.find((candidate) => candidate.id === change[1])
      if (!item) return response({ error: { code: 'APPOINTMENT_NOT_FOUND' } }, 404)
      if (change[2] === 'cancel' && item.status === 'requested') item.status = 'cancelled'
      else if (change[2] === 'cancel') item.pending = { kind: 'cancel' }
      else { const target = Object.values(server.open).flat().find((candidate) => candidate.id === body.slotId); item.pending = { kind: 'reschedule', slot: { id: target.id, startAt: target.startAt, endAt: target.endAt } } }
      return response({ appointment: item }, 202)
    }
    return response({ error: { code: 'NOT_FOUND' } }, 404)
  }
  return server
}
const connect = async (server, language = 'en-US', route = 'academic-support') => {
  const store = createHost({ modules: [studentModule], preferences: { language, locale: language, timeZone: 'America/New_York' }, platform: { url: 'https://college.example', fetchImpl: server.fetchImpl, now: () => '2026-12-10T15:00:00Z' } })
  await store.ready
  store.navigate(route); await store.load()
  return store
}
const page = (store, patch = {}) => renderAppHtml({ ...store.getState(), ...patch }, store.meta)
const click = (store, id, dataset = {}) => supportBookingBindings.click[id](store, { dataset })
const CONFIRMED = { id: 'sa-000002', type: 'advising', status: 'confirmed', slot: { id: OPEN.advising[0].id, startAt: OPEN.advising[0].startAt, endAt: OPEN.advising[0].endAt }, requestedAt: '2026-12-09T15:00:00.000Z' }

test('both catalogs have the same keys, and every key the view and actions use exists', () => {
  assert.deepEqual(Object.keys(SUPPORT_BOOKING_MESSAGES['es-US']).sort(), Object.keys(SUPPORT_BOOKING_MESSAGES['en-US']).sort())
  for (const language of ['en-US', 'es-US']) for (const key of Object.keys(SUPPORT_BOOKING_MESSAGES[language])) {
    assert.ok(ACCEPTANCE_MESSAGES[language][key], `${language} ${key} joins the acceptance catalog`)
    if (language === 'es-US' && key !== 'sappt.item') assert.notEqual(SUPPORT_BOOKING_MESSAGES['es-US'][key], SUPPORT_BOOKING_MESSAGES['en-US'][key], key)
  }
})

test('connected, the screen offers exactly the platform\'s open times for the kind shown, and invents none', async () => {
  const server = platform()
  const store = await connect(server)
  const html = page(store)
  assert.match(html, /data-support-booking/)
  assert.deepEqual([...html.matchAll(/data-slot="([^"]+)"/g)].map((match) => match[1]), OPEN.advising.map((item) => item.id))
  assert.match(html, /<time datetime="2026-12-16T14:00:00.000Z">Choose Wed, Dec 16, 9:00 AM<\/time>/, 'shown in the student\'s zone and locale')
  assert.ok(server.calls.some(([method, path]) => method === 'GET' && path === '/v1/platform/support-slots?type=advising'))
  await click(store, 'booking-type', { type: 'tutoring' })
  assert.ok(server.calls.some(([, path]) => path === '/v1/platform/support-slots?type=tutoring'))
  assert.deepEqual([...page(store).matchAll(/data-slot="([^"]+)"/g)].map((match) => match[1]), OPEN.tutoring.map((item) => item.id))
  await click(store, 'booking-type', { type: 'learning-center' })
  assert.match(page(store), /data-slots-state="none"[^>]*>No times are open/)
  assert.equal((await click(store, 'booking-type', { type: 'golf' })).code, 'NOT_ALLOWED')
  assert.equal((await click(store, 'booking-pick', { slot: 'slot-advising-20300101-1400' })).code, 'NOT_OFFERED', 'a time the platform did not offer cannot be picked')
})

test('a time of another kind, or a read for another kind, is never offered', async () => {
  const mixed = { advising: [...OPEN.advising, slot('tutoring', '2026-12-18', '17')], tutoring: [], 'learning-center': [] }
  const store = await connect(platform({ open: mixed }))
  assert.deepEqual(slotsOf(store.getState(), 'advising').slots.map((item) => item.id), OPEN.advising.map((item) => item.id))
  assert.equal(slotsOf(store.getState(), 'tutoring').state, 'unavailable', 'the read was for advising, so it does not stand for tutoring')
})

test('when the platform does not return the times, none are offered and the screen says so', async () => {
  const store = await connect(platform({ slotsStatus: 500 }))
  const html = page(store)
  assert.match(html, /data-slots-state="unavailable"[^>]*>The college did not return its open times, so none are offered/)
  assert.doesNotMatch(html, /data-slot=|data-action="booking-pick"/)
  const gone = await connect(platform({ appointmentsStatus: 500 }))
  assert.match(page(gone), /data-appointments-state="unavailable"[^>]*>The college did not return your appointments/)
})

test('picking a time only opens a review; nothing is sent until the student confirms, and the confirmation shows and reaches the schedule', async () => {
  const server = platform()
  const store = await connect(server)
  await click(store, 'booking-pick', { slot: OPEN.advising[0].id })
  assert.match(page(store), /data-booking-review="book"[\s\S]*Academic advising on Wed, Dec 16, 9:00 AM\./)
  assert.equal(server.calls.some(([method, path]) => method === 'POST'), false, 'nothing sent yet')
  await click(store, 'booking-back')
  assert.doesNotMatch(page(store), /data-booking-review/)
  await click(store, 'booking-pick', { slot: OPEN.advising[0].id })
  const sent = await click(store, 'booking-confirm')
  assert.equal(sent.status, 201)
  assert.deepEqual(server.calls.find(([method]) => method === 'POST'), ['POST', '/v1/platform/support-appointments', { type: 'advising', slotId: OPEN.advising[0].id, confirmed: true }])
  const html = page(store)
  assert.match(html, /data-booking-notice="booked"[^>]*>Your request for Academic advising on Wed, Dec 16, 9:00 AM was sent/)
  assert.match(html, /data-appointment="sa-000001" data-appointment-status="requested"/)
  assert.match(html, /Waiting for the office/)
  assert.equal(upcomingOf(store.getState()).length, 1)
  // It appears on the schedule, in the student's time zone.
  store.navigate('schedule'); showCalendar(store); await store.load()
  const event = eventsFor(store.getState()).find((item) => item.id === 'support-sa-000001')
  assert.deepEqual([event.kind, event.day, event.start, event.end], ['appointment', '2026-12-16', '09:00', '09:30'])
  const shown = page(store)
  assert.match(shown, /data-schedule-appointment="sa-000001"[\s\S]*Academic advising, Wed, Dec 16, 9:00 AM[\s\S]*Waiting for the office/)
  assert.match(shown, /Booked through Support\. A request waiting for the office is not yet confirmed\./)
  assert.match(page(store, { scheduleDate: '2026-12-16' }), /data-schedule-appointment="sa-000001"/)
  assert.equal(itemsOn(store.getState(), '2026-12-16').some((item) => item.id === 'support-sa-000001'), true)
})

test('a booking the platform refuses changes nothing, says so, and refreshes the open times', async () => {
  const server = platform({ bookStatus: 409 })
  const store = await connect(server)
  await click(store, 'booking-pick', { slot: OPEN.advising[0].id })
  const refused = await click(store, 'booking-confirm')
  assert.equal(refused.status, 409)
  const html = page(store)
  assert.match(html, /data-booking-notice="refused"[^>]*>[^<]*<span[^>]*>That time is no longer open/)
  assert.doesNotMatch(html, /data-booking-review|data-appointment=/)
  assert.equal(server.calls.filter(([method, path]) => method === 'GET' && path.startsWith('/v1/platform/support-slots')).length >= 2, true, 'the times were read again')
  assert.equal((await click(store, 'booking-confirm')).code, 'NOT_CONFIRMED', 'nothing is pending')
})

test('a confirmed appointment can be rescheduled or cancelled, each a request the student confirms and the office accepts', async () => {
  const server = platform({ appointments: [CONFIRMED] })
  const store = await connect(server)
  let html = page(store)
  assert.match(html, /data-appointment="sa-000002" data-appointment-status="confirmed"/)
  assert.match(html, /Reschedule Academic advising on Wed, Dec 16, 9:00 AM/); assert.match(html, /Cancel Academic advising on Wed, Dec 16, 9:00 AM/)
  await click(store, 'booking-reschedule', { appointment: 'sa-000002' })
  await click(store, 'booking-pick', { slot: OPEN.advising[1].id })
  assert.match(page(store), /data-booking-review="reschedule"[\s\S]*Move Academic advising from Wed, Dec 16, 9:00 AM to Thu, Dec 17, 11:00 AM\./)
  assert.equal(server.calls.some(([method, path]) => method === 'POST'), false)
  await click(store, 'booking-confirm')
  assert.deepEqual(server.calls.find(([method]) => method === 'POST'), ['POST', '/v1/platform/support-appointments/sa-000002/reschedule', { slotId: OPEN.advising[1].id, confirmed: true }])
  html = page(store)
  assert.match(html, /data-booking-notice="reschedule"/); assert.match(html, /data-appointment-pending="reschedule"[^>]*>You asked to move this to Thu, Dec 17, 11:00 AM\. Waiting for the office/)
  assert.doesNotMatch(html, /data-action="booking-cancel"/, 'one change at a time')
  assert.equal((await click(store, 'booking-reschedule', { appointment: 'sa-000002' })).code, 'NOT_ALLOWED')
  const cancelling = platform({ appointments: [{ ...CONFIRMED }] })
  const other = await connect(cancelling)
  await click(other, 'booking-cancel', { appointment: 'sa-000002' })
  assert.match(page(other), /data-booking-review="cancel"[\s\S]*Cancel Academic advising on Wed, Dec 16, 9:00 AM\./)
  await click(other, 'booking-confirm')
  assert.deepEqual(cancelling.calls.find(([method]) => method === 'POST'), ['POST', '/v1/platform/support-appointments/sa-000002/cancel', { confirmed: true }])
  assert.match(page(other), /data-appointment-pending="cancel"[^>]*>You asked to cancel this\. Waiting for the office/)
})

test('a request the office has not accepted is withdrawn, not rescheduled; declined and cancelled ones stay listed as earlier requests', async () => {
  const requested = { ...CONFIRMED, id: 'sa-000003', status: 'requested' }
  const server = platform({ appointments: [requested, { ...CONFIRMED, id: 'sa-000004', status: 'declined' }] })
  const store = await connect(server)
  const html = page(store)
  assert.match(html, /Withdraw request for Academic advising/); assert.doesNotMatch(html, /Reschedule Academic advising/)
  assert.match(html, /Earlier requests[\s\S]*data-appointment-status="declined"/)
  assert.equal((await click(store, 'booking-reschedule', { appointment: 'sa-000003' })).code, 'NOT_ALLOWED')
  assert.equal((await click(store, 'booking-cancel', { appointment: 'sa-000004' })).code, 'NOT_ALLOWED', 'a declined one has nothing to cancel')
  await click(store, 'booking-cancel', { appointment: 'sa-000003' })
  assert.match(page(store), /data-booking-review="withdraw"/)
  await click(store, 'booking-confirm')
  assert.match(page(store), /data-booking-notice="withdrawn"[^>]*>Your request for Academic advising on Wed, Dec 16, 9:00 AM was withdrawn/)
})

test('the screen shows only the appointments the platform returned for the signed-in student; another student\'s are not here to show', async () => {
  const server = platform({ appointments: [CONFIRMED] })
  const store = await connect(server)
  // A student's session reads their own list only: the path carries no student id, and the body cannot name one.
  assert.deepEqual([...new Set(server.calls.filter(([, path]) => path.includes('support-appointments')).map(([method, path]) => `${method} ${path}`))], ['GET /v1/platform/support-appointments'])
  assert.deepEqual([...page(store).matchAll(/<li[^>]*data-appointment="([^"]+)"/g)].map((match) => match[1]), ['sa-000002'])
  assert.equal(bookingAllows('/v1/platform/support-appointments/sa-000002/cancel', 'POST'), true)
  for (const [path, method] of [['/v1/platform/support-appointments/sa-000002/decide', 'POST'], ['/v1/platform/support-appointments/x/cancel', 'POST'], ['/v1/platform/support-slots?type=advising&student=student-2', 'GET'], ['/v1/platform/support-appointments', 'GET'], ['/v1/platform/support-appointments/sa-000002/cancel', 'GET']]) assert.equal(bookingAllows(path, method), false, `${method} ${path}`)
})

test('in Spanish the booking section, times and notices are in Spanish and dates follow the locale', async () => {
  const server = platform({ appointments: [CONFIRMED] })
  const store = await connect(server, 'es-US')
  let html = page(store)
  assert.match(html, /Reservar una hora/); assert.match(html, /Asesoría académica/); assert.match(html, /Sus citas/); assert.match(html, /Confirmada/)
  assert.match(html, /Elegir mié, 16 de dic, 9:00 a\.m\./)
  await click(store, 'booking-pick', { slot: OPEN.advising[1].id })
  await click(store, 'booking-confirm')
  html = page(store)
  assert.match(html, /Se envió su solicitud de Asesoría académica/)
})

test('the demonstration offers no times and sends nothing', () => {
  const store = createHost({ modules: [studentModule], preferences: { language: 'en-US', locale: 'en-US' } })
  store.navigate('academic-support')
  const html = renderAppHtml(store.getState(), store.meta)
  assert.doesNotMatch(html, /data-support-booking|data-slot=|data-support-appointments/)
  assert.equal(store.getState().remote ?? false, false)
})

// Step 8.27.46: with the sharing scope off the platform refuses, nothing reaches the office, and the student is told why and where to turn it on.
test('a request refused for want of the sharing permission says why, sends nothing and points to Privacy, in both languages', async () => {
  for (const [language, said, button] of [['en-US', /Nothing was sent to the office\. Sharing support appointments with staff is turned off/, 'Open Privacy'], ['es-US', /No se envió nada a la oficina\. Compartir las citas de apoyo con el personal está desactivado/, 'Abrir Privacidad']]) {
    const server = platform({ bookStatus: 409, bookCode: 'CONSENT_REQUIRED' })
    const store = await connect(server, language)
    await click(store, 'booking-pick', { slot: OPEN.advising[0].id })
    const refused = await click(store, 'booking-confirm')
    assert.equal(refused.status, 409)
    const html = page(store)
    assert.match(html, /data-booking-notice="refused" data-booking-notice-code="CONSENT_REQUIRED"/, language)
    assert.match(html, said, language)
    assert.ok(html.includes(`data-action="navigate" data-route="trust">${button}</button>`), language)
    assert.doesNotMatch(html, /data-appointment=|data-booking-review/, 'no appointment was made')
    assert.equal(server.appointments.length, 0)
  }
})

test('both catalogs hold the same booking keys, including the sharing refusal', () => {
  assert.deepEqual(Object.keys(SUPPORT_BOOKING_MESSAGES['es-US']).sort(), Object.keys(SUPPORT_BOOKING_MESSAGES['en-US']).sort())
  for (const language of ['en-US', 'es-US']) for (const key of ['sbook.notice.CONSENT_REQUIRED', 'sbook.privacy']) assert.ok(SUPPORT_BOOKING_MESSAGES[language][key], `${language} ${key}`)
})
