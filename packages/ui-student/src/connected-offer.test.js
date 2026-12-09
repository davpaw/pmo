import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { studentModule } from './index.js'
import { acceptanceFromRead, renderConnectedOffer } from './connected-offer.js'

// Step 8.46.4: the connected Home shows the offer, its tasks and due dates from the server's read. It changes nothing.

const NOW = '2026-12-08T14:00:00Z'
const EN = { preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York' }, scheduleNow: NOW }
const ES = { preferences: { language: 'es-US', locale: 'es-US', timeZone: 'America/New_York' }, scheduleNow: NOW }
const ACCEPTED = {
  found: true, offerId: 'offer-1', status: 'accepted', depositCents: 50000, deadline: '2026-12-20T17:00:00.000Z', deposit: null, smsConsent: { active: true },
  tasks: { deposit: { status: 'open', dueAt: '2026-12-20T17:00:00.000Z' }, housing: { status: 'completed', dueAt: '2026-12-20T17:00:00.000Z', evidenceRef: 'housing-preference:S1:x' }, 'student-id': { status: 'overdue', dueAt: '2026-12-01T17:00:00.000Z' }, 'meal-plan': { status: 'open', dueAt: '2026-12-20T17:00:00.000Z' } },
}
const render = (data, state = EN) => toHtml(renderConnectedOffer(data, state))

test('an accepted offer shows its status, deposit, deadline and each task with its state and date', () => {
  const out = render(ACCEPTED)
  assert.match(out, /data-connected-offer="accepted"/)
  assert.match(out, /Offer status: Accepted\. Respond by December 20, 2026\. Enrollment deposit: \$500\.00\./)
  for (const id of ['deposit', 'housing', 'student-id', 'meal-plan']) assert.match(out, new RegExp(`data-task="${id}"`))
  assert.match(out, /Done/); assert.match(out, /Overdue/)
  assert.match(out, /data-due-item="deposit"/, 'the due notices come from the same data')
  assert.doesNotMatch(out, /data-due-item="housing"/, 'a finished task is not due')
  assert.match(out, /Text reminders are on/)
  assert.match(out, /ask the assistant/)
})

test('open, declined, expired and no offer each read plainly; nothing offers to act from the screen', () => {
  assert.match(render({ ...ACCEPTED, status: 'open', tasks: {}, smsConsent: { active: false } }), /Offer status: Open/)
  const declined = render({ ...ACCEPTED, status: 'declined', tasks: {} })
  assert.match(declined, /Declined/); assert.doesNotMatch(declined, /ask the assistant|data-due-item/)
  const expired = render({ ...ACCEPTED, status: 'expired', tasks: {}, deadline: '2026-12-09T17:00:00.000Z' }, { ...EN, scheduleNow: '2026-12-08T14:00:00Z' })
  assert.match(expired, /Expired/); assert.match(expired, /data-level="expired"/, 'the server\'s word is kept even when this clock is behind')
  const none = render({ found: false, message: 'No enrollment offer is on file.' })
  assert.match(none, /data-connected-offer="none"/); assert.match(none, /You have no offer on file/)
  assert.match(render(undefined), /data-connected-offer="none"/)
  assert.match(render({ found: true, status: 'weird', deadline: 'not a date' }), /data-connected-offer="none"/, 'a malformed read is shown as no offer, not guessed')
  assert.doesNotMatch(render(ACCEPTED), /<form|<input/)
})

test('the read\'s overdue and expired states are rebuilt from dates, and a number is never taken from it', () => {
  const acc = acceptanceFromRead({ ...ACCEPTED, number: '+15551234567', smsConsent: { active: true, number: '+15551234567' } })
  assert.equal(acc.tasks['student-id'].status, 'open')
  assert.equal(acc.sms.number, null)
  assert.equal(acceptanceFromRead({ ...ACCEPTED, status: 'expired' }).status, 'open')
  assert.equal(acceptanceFromRead(null), null)
  assert.doesNotMatch(render({ ...ACCEPTED, number: '+15551234567' }), /5551234567/)
})

test('the card follows the language and locale', () => {
  const out = render(ACCEPTED, ES)
  assert.match(out, /Estado de la oferta: Aceptada\. Responda antes del 20 de diciembre de 2026/)
  assert.match(out, /Obtenga su identificación estudiantil/); assert.match(out, /Los recordatorios por texto están activados/)
  assert.doesNotMatch(out, /Offer status|Done|Overdue/)
})

const response = (body, status = 200) => ({ status, json: async () => body })
const connected = async (offer) => {
  const calls = []
  const store = createHost({ modules: [studentModule], platform: { url: 'https://college.example', fetchImpl: async (url, options = {}) => {
    const u = new URL(url)
    calls.push({ method: options.method || 'GET', path: u.pathname })
    if (u.pathname.endsWith('session')) return response({ actor: { id: 'S1', roles: ['student'] } })
    if (u.pathname === '/v1/enrollment/offer') return offer()
    if (u.pathname === '/v1/platform/proposals') return response({ proposals: [] })
    return response({ error: { code: 'NOT_FOUND' } }, 404)
  } } })
  await store.ready
  return { store, calls }
}

test('on the connected Home the card comes from the offer read, and a failed read says so instead of showing the demo offer', async () => {
  const ok = await connected(() => response({ data: ACCEPTED }))
  const page = renderAppHtml(ok.store.getState(), ok.store.meta)
  assert.ok(ok.calls.some((call) => call.method === 'GET' && call.path === '/v1/enrollment/offer'), 'the offer is read from the server')
  assert.match(page, /data-connected-offer="accepted"/)
  assert.doesNotMatch(page, /data-acceptance=/, 'the demo card is not shown when connected')
  assert.doesNotMatch(page, /data-form="offer"/)
  const failed = await connected(() => response({ error: { code: 'READ_FAILED', message: 'down' } }, 503))
  const down = renderAppHtml(failed.store.getState(), failed.store.meta)
  assert.doesNotMatch(down, /data-connected-offer="accepted"|data-acceptance=/)
  assert.doesNotMatch(down, /Accept my offer/)
})
