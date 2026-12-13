import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { studentModule } from './index.js'
import { answerFor } from './logic.js'
import { DAY_MS, DUE_SOON_DAYS, dueNotices, initialAcceptance, respond, saveHousing, requestIdCard, choosePlan, SAMPLE_PHOTO_REF } from './acceptance-model.js'
import { renderDueBanner, renderDueNotices } from './due-view.js'
import { renderRegistration } from './schedule-screen.js'

// Step 8.27.4: pending offer, deposit, housing, ID and meal plan due dates in Registration and important events.

const NOW = '2026-12-08T14:00:00Z', NOW_MS = Date.parse(NOW)
const clock = () => new Date(NOW)
const host = () => createHost({ modules: [studentModule], clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const EN = { preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York' } }
const ES = { preferences: { language: 'es-US', locale: 'es-US', timeZone: 'America/New_York' } }
const GOOD = { sleep: 'early', guests: 'rarely', cleanliness: '4', smokes: 'no', needsAccessibleRoom: false, accessibleRoomConsent: false, ranks: [] }
const at = (days, from = NOW_MS) => from + days * DAY_MS
const withDeadline = (days) => ({ ...initialAcceptance(NOW), deadline: new Date(at(days)).toISOString() })
const accepted = (days = 14) => respond(withDeadline(days), { decision: 'accept' }, NOW_MS).acceptance

test('the window edges: later beyond seven days, soon at seven, overdue at the date; the offer is listed first', () => {
  assert.equal(DUE_SOON_DAYS, 7)
  const level = (days) => dueNotices(withDeadline(days), NOW_MS)[0].level
  assert.equal(level(14), 'later'); assert.equal(level(8), 'later')
  assert.equal(level(7), 'soon'); assert.equal(level(1), 'soon')
  const open = dueNotices(withDeadline(7), NOW_MS)
  assert.deepEqual(open.map((notice) => [notice.id, notice.days]), [['offer', 7]])
  const acc = accepted(3)
  assert.deepEqual(dueNotices(acc, NOW_MS).map((notice) => [notice.id, notice.level]), [['deposit', 'soon'], ['housing', 'soon'], ['student-id', 'soon'], ['meal-plan', 'soon']])
  const late = dueNotices(acc, at(3))
  assert.ok(late.every((notice) => notice.level === 'overdue'), 'at the due instant a task is overdue')
  assert.equal(late[0].days, 0)
  assert.equal(dueNotices(acc, at(5))[0].days, -2)
})

test('finished and declined items leave the list; an expired offer stays as one marked line; no offer gives nothing', () => {
  let acc = accepted()
  acc = saveHousing(acc, GOOD, NOW_MS).acceptance
  acc = requestIdCard(acc, { photoRef: SAMPLE_PHOTO_REF }, NOW_MS).acceptance
  assert.deepEqual(dueNotices(acc, NOW_MS).map((notice) => notice.id), ['deposit', 'meal-plan'])
  acc = choosePlan(acc, { planId: 'unlimited' }, NOW_MS).acceptance
  assert.deepEqual(dueNotices(acc, NOW_MS).map((notice) => notice.id), ['deposit'])
  assert.deepEqual(dueNotices(respond(withDeadline(5), { decision: 'decline' }, NOW_MS).acceptance, NOW_MS), [])
  assert.deepEqual(dueNotices(withDeadline(-1), NOW_MS).map((notice) => [notice.id, notice.level]), [['offer', 'expired']])
  assert.deepEqual(dueNotices(null, NOW_MS), [])
})

test('the widget and the Registration route list the dates with days left; level shows in words and a glyph, not colour alone', () => {
  const store = host()
  const state = { ...store.getState(), ...EN, scheduleNow: NOW }
  const open = toHtml(renderRegistration(state, { compact: true }))
  assert.match(open, /data-due-item="offer"/); assert.match(open, /Answer your offer of admission/)
  assert.match(open, /Due December 22, 2026 · 14 days left/)
  assert.match(open, /Upcoming/)
  store.offerAsk({ decision: 'accept', smsOn: false, smsNumber: '' }); store.offerConfirm()
  const soon = { ...store.getState(), ...EN, scheduleNow: new Date(at(9)).toISOString() }
  const full = toHtml(renderRegistration(soon))
  for (const id of ['deposit', 'housing', 'student-id', 'meal-plan']) assert.match(full, new RegExp(`data-due-item="${id}" data-level="soon"`))
  assert.match(full, /Due soon/); assert.match(full, /5 days left/); assert.match(full, /▲/)
  const late = toHtml(renderDueNotices({ ...soon, scheduleNow: new Date(at(16)).toISOString() }))
  assert.match(late, /data-level="overdue"/); assert.match(late, /Overdue/); assert.match(late, /2 days overdue/); assert.match(late, /■/)
  assert.match(late, /data-action="navigate" data-route="home"/)
  assert.equal((late.match(/ds-pill--danger/g) || []).length, 4)
})

test('Home shows a one-line notice only when something is due soon or overdue; the page carries both', () => {
  const store = host()
  const state = store.getState()
  assert.equal(toHtml(renderDueBanner({ ...state, ...EN, scheduleNow: NOW })), '', 'fourteen days out is not urgent')
  const soon = toHtml(renderDueBanner({ ...state, ...EN, scheduleNow: new Date(at(10)).toISOString() }))
  assert.match(soon, /data-due-banner="soon"/); assert.match(soon, /Next due: Answer your offer of admission, December 22, 2026\./)
  const expired = toHtml(renderDueBanner({ ...state, ...EN, scheduleNow: new Date(at(15)).toISOString() }))
  assert.equal(expired, '', 'an unanswered offer past its date is expired, not overdue')
  store.offerAsk({ decision: 'accept', smsOn: false, smsNumber: '' }); store.offerConfirm()
  const late = toHtml(renderDueBanner({ ...store.getState(), ...EN, scheduleNow: new Date(at(15)).toISOString() }))
  assert.match(late, /data-due-banner="overdue"/); assert.match(late, /Overdue: Pay your enrollment deposit \(\$500\.00\), was due December 22, 2026\. 1 day overdue/)
  const opened = createHost({ modules: [studentModule], clock }); opened.toggleHomeCard('events')
  assert.match(page(opened), /data-due-item="offer"/, 'the Home widget lists it once the student opens it')
  assert.equal(toHtml(renderDueBanner({ ...state, acceptance: null })), '')
  assert.equal(toHtml(renderDueNotices({ ...state, acceptance: null })), '')
})

test('dates and counts follow the language and locale, with no English left in Spanish', () => {
  const store = host()
  store.offerAsk({ decision: 'accept', smsOn: false, smsNumber: '' }); store.offerConfirm()
  const es = toHtml(renderDueNotices({ ...store.getState(), ...ES, scheduleNow: new Date(at(9)).toISOString() }))
  assert.match(es, /Qué vence/); assert.match(es, /Vence pronto/); assert.match(es, /Vence el 22 de diciembre de 2026 · Quedan 5 días/)
  assert.match(es, /Obtenga su identificación estudiantil/)
  assert.doesNotMatch(es, /Due soon|days left|What is due/)
})

test('the assistant answers what is due from the same data, and says so when nothing is', () => {
  const store = host()
  store.ask('What is due?')
  let answer = store.getState().answer
  assert.equal(answer.title, 'What is due')
  assert.match(answer.lines.join(' '), /Answer your offer of admission: December 22, 2026 \(14 days left\)/)
  assert.equal(answer.action.route, 'registration')
  store.offerAsk({ decision: 'accept', smsOn: false, smsNumber: '' }); store.offerConfirm()
  store.ask('what do I still need to finish')
  answer = store.getState().answer
  assert.equal(answer.lines.length, 4)
  assert.match(answer.lines[0], /Pay your enrollment deposit \(\$500\.00\): December 22, 2026 \(14 days left\)/)
  store.ask('What do I owe?')
  assert.doesNotMatch(store.getState().answer.title ?? '', /What is due/)
  const none = answerFor({ get: () => ({ ...store.getState(), acceptance: null, consent: { 'ai-context:guidance': true } }), nowIso: () => NOW, degraded: () => false, newId: () => 'x' }, 'due', 'what is due')
  assert.deepEqual(none.answer.lines, ['Nothing is due right now.'])
  assert.equal(none.answer.action, undefined)
})
