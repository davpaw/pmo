import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { eventsModeratorModule, studentAffairsModule } from './index.js'
import { MODERATION_MESSAGES } from './moderation-copy.js'
import { escalationFor, reportRows } from './moderation-part.js'

// Step 8.14.28: the student-affairs Reported posts screen: reasons in words, the owner and the threshold read-only, a route for urgent posts, an assistant that only suggests.
const clock = () => new Date('2026-10-18T14:00:00Z')
const open = (preferences, role = 'student-affairs') => { const store = createHost({ modules: [eventsModeratorModule, studentAffairsModule], clock, preferences }); store.setRole(role); store.navigate('moderation'); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)

test('reasons read as words, the owner is named and the threshold is a read-only value', () => {
  const out = page(open())
  assert.match(out, /Safety concern/); assert.match(out, /Spam/)
  assert.doesNotMatch(out, /safetyUrgent|spamReview|reporterId|r-[1-5]\b|fewer than 5/)
  assert.match(out, /Only the events moderator changes the review threshold/)
  assert.match(out, /Current threshold: 3 reports on one post\./)
  assert.doesNotMatch(out, /id="moderation-after"|data-form="moderation-rule"|data-action="report-open"|Only the owning office/)
})

test('an urgent post shows its next owner and no escalation until the moderator records one', () => {
  const store = open()
  assert.match(page(store), /the events moderator reviews it first and escalates it to the safety office\. No escalation is recorded yet\./)
  store.setRole('events-moderator'); store.navigate('moderation')
  store.openReport('event', 'evt-1'); store.proposeReportDecision('escalate'); store.confirmReportDecision(true)
  const ledger = store.getState().ledger
  const row = reportRows(store.getState().moderationRule).find((item) => item.targetId === 'evt-1')
  assert.equal(escalationFor(ledger, row).by, ledger.at(-1).actor)
  store.setRole('student-affairs'); store.navigate('moderation')
  assert.match(page(store), /Escalation requested by .+ on /)
  assert.equal(escalationFor([], row), null)
})

test('a post opens with its policy line and a hand-off is only proposed until confirmed', () => {
  const store = open()
  const ledger = store.getState().ledger.length
  assert.equal(store.lookAtReport('message', 'nope').code, 'UNKNOWN_REPORT')
  assert.equal(store.proposeHandoff().code, 'NO_REPORT_OPEN')
  assert.equal(store.lookAtReport('message', 'msg-1').ok, true)
  assert.match(page(store), /Message msg-1 has 3 reports\. Reasons: Spam\./)
  assert.match(page(store), /Policy: a post goes to review after 3 reports\./)
  assert.equal(store.proposeHandoff().ok, true)
  assert.match(page(store), /Nothing has changed until you confirm/)
  assert.equal(store.getState().ledger.length, ledger)
  assert.equal(store.confirmHandoff(true).ok, true)
  assert.equal(store.getState().ledger.length, ledger + 1)
  assert.equal(store.getState().ledger.at(-1).action, 'moderation.handoff_requested')
  assert.match(page(store), /the moderator decides/)
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
  store.lookAtReport('event', 'evt-1'); store.proposeHandoff()
  assert.equal(store.confirmHandoff(false).cancelled, true)
  assert.equal(store.confirmHandoff(true).code, 'NO_PROPOSAL')
})

test('the assistant answers what is urgent from the list, says what the data lacks and changes nothing', () => {
  const store = open()
  const before = JSON.stringify([store.getState().ledger, store.getState().moderationRule])
  assert.equal(store.askUrgentReports().ok, true)
  const out = page(store)
  assert.match(out, /1 urgent post is waiting, out of 2 posts\./)
  assert.match(out, /Event evt-1 · 1 report · Safety concern/)
  assert.match(out, /How long a post has waited is not in the report data yet/)
  assert.equal(JSON.stringify([store.getState().ledger, store.getState().moderationRule]), before)
})

test('the moderator screen is unchanged and the new actions are for student affairs only', () => {
  const store = open({}, 'events-moderator')
  const out = page(store)
  assert.match(out, /data-action="report-open"/); assert.match(out, /data-form="moderation-rule"/)
  assert.doesNotMatch(out, /sa-report-open|data-moderation-assistant|Who changes this setting/)
  for (const action of [() => store.lookAtReport('message', 'msg-1'), () => store.askUrgentReports(), () => store.proposeHandoff(), () => store.confirmHandoff(true)]) assert.equal(action().code, 'POLICY_DENIED')
})

test('report text is escaped and the screen reads in Spanish with every message present', () => {
  const store = open({ language: 'es-US', locale: 'es-US' })
  store.lookAtReport('message', 'msg-1'); store.proposeHandoff(); store.askUrgentReports()
  const out = page(store)
  assert.match(out, /Publicaciones reportadas/)
  assert.match(out, /Solo el moderador de eventos cambia el umbral/)
  assert.match(out, /Umbral actual: 3 reportes sobre una publicación\./)
  assert.match(out, /1 publicación urgente está en espera, de 2 publicaciones\./)
  assert.doesNotMatch(out, /sa\.[a-z]+\.[a-z]|row\.line/)
  assert.deepEqual(Object.keys(MODERATION_MESSAGES['es-US']).sort(), Object.keys(MODERATION_MESSAGES['en-US']).sort())
})
