import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { studentModule } from './index.js'
import { nextMoveFor } from './logic.js'
import { eventsFor, plainDayText } from './schedule-model.js'

// Step 8.27.10: one date per deadline, one expanded card, a confirmation that names the deposit, permission buttons, one name for requests.

const clock = () => new Date('2026-12-08T14:00:00Z')
const host = () => createHost({ modules: [studentModule], clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const EN = { preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York' } }
const ES = { preferences: { language: 'es-US', locale: 'es-US', timeZone: 'America/New_York' } }
const withConsent = (store) => ({ ...store.getState(), consent: { ...store.getState().consent, 'ai-context:guidance': true }, selectedOption: null })

test('the next move and the events list give one date for registration closing', () => {
  const store = host(), state = { ...withConsent(store), ...EN }
  const closes = eventsFor(state).find((event) => event.id === 'registration-closes')
  const move = nextMoveFor(state)
  assert.ok(move.detail.includes(plainDayText(state, closes.day, { month: 'long', day: 'numeric' })), move.detail)
  assert.doesNotMatch(JSON.stringify(move), /Oct 30/)
  assert.match(move.why[0], /12 days/)
  const spanish = nextMoveFor({ ...withConsent(store), ...ES })
  assert.match(spanish.detail, /diciembre/)
})

test('only the urgent offer card is expanded; the others open on request and stay open', () => {
  const store = host()
  let html = page(store)
  assert.match(html, /data-home-card="offer" data-open="true"/)
  for (const card of ['today', 'events']) assert.match(html, new RegExp(`data-home-card="${card}" data-open="false"`))
  assert.match(html, /aria-expanded="false"/)
  store.toggleHomeCard('events')
  html = page(store)
  assert.match(html, /data-home-card="events" data-open="true"/)
  assert.doesNotMatch(html, /data-home-card="requests"/, 'Your requests is no longer a Home section (8.2.64)')
  assert.deepEqual(store.toggleHomeCard('nope').ok, false)
})

test('accepting names the deposit and the deadline before anything is sent', () => {
  const store = host()
  store.offerAsk({ decision: 'accept', smsOn: false, smsNumber: '' })
  const html = page(store)
  assert.match(html, /data-offer-confirm="accept"/)
  assert.match(html, /your deposit of \$500\.00/)
  assert.match(html, /December 22, 2026/)
})

test('a question that needs a missing permission offers to turn it on; Requests has one name', () => {
  const store = host()
  const html = page(store)
  // 8.2.38: the questions are the student's asks under What can I do?; a question that needs a permission is refused with the way to turn it on.
  assert.doesNotMatch(html, /Needs Financial permission/)
  assert.equal(store.ask('What do I owe?').code, 'CONSENT_REQUIRED')
  assert.match(page(store), /data-action="grant-and-ask" data-scope="ai-context:financial"/)
  assert.match(page(store), /Turn on Financial and ask again/)
  assert.doesNotMatch(page(store), /id="open-title"/, 'no Your requests section on Home (8.2.64)')
  assert.doesNotMatch(html, /Open requests/)
})
