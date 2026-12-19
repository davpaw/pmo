import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { studentModule } from './index.js'
import { ACCEPTANCE_MESSAGES } from './acceptance-copy.js'
import { JOURNEY_MESSAGES } from './journey-copy.js'
import { choosePlan, initialAcceptance, requestIdCard, respond, saveHousing, SAMPLE_PHOTO_REF } from './acceptance-model.js'
import { FOCUS_STOPS, STOPS, focusOf, journeyModel } from './journey-model.js'
import { renderJourney } from './journey-view.js'

// Step 8.27.24: the accepted student's next steps as a checklist drawn as a journey.

const NOW = '2026-12-08T14:00:00Z', NOW_MS = Date.parse(NOW)
const GOOD = { sleep: 'early', guests: 'rarely', cleanliness: '4', smokes: 'no', needsAccessibleRoom: false, accessibleRoomConsent: false, ranks: ['oak-hall'] }
const open = () => initialAcceptance(NOW)
const accepted = () => respond(open(), { decision: 'accept' }, NOW_MS).acceptance
const stateOf = (acc, state = {}) => ({ scheduleNow: NOW, preferences: { language: 'en-US', locale: 'en-US', timeZone: 'UTC' }, acceptance: acc, ...state })
const render = (acc, ui = {}, state = {}, options = {}) => toHtml(renderJourney(stateOf(acc, state), acc, ui, options))
const states = (model) => Object.fromEntries(model.stops.map((stop) => [stop.id, stop.state]))

test('the journey lists the seven stops in order; before accepting they are a preview with no state', () => {
  assert.deepEqual(STOPS.map((stop) => stop.id), ['deposit', 'housing', 'meal-plan', 'student-id', 'parking', 'registration', 'aid'])
  const model = journeyModel(open(), NOW_MS)
  assert.equal(model.preview, true)
  assert.equal(model.next, null)
  assert.ok(model.stops.every((stop) => stop.state === 'preview'))
  const out = render(open())
  assert.match(out, /data-journey="preview"/)
  assert.match(out, /These open as soon as you accept your offer/)
  assert.doesNotMatch(out, /data-action=/, 'a preview offers no action')
  assert.equal(journeyModel(null, NOW_MS), null)
  assert.equal(journeyModel(respond(open(), { decision: 'decline' }, NOW_MS).acceptance, NOW_MS), null)
})

test('each stop has a state, the next stop is marked, and progress counts the stops that are tracked', () => {
  let acc = accepted()
  let model = journeyModel(acc, NOW_MS)
  assert.deepEqual(states(model), { deposit: 'todo', housing: 'todo', 'meal-plan': 'todo', 'student-id': 'todo', parking: 'todo', registration: 'todo', aid: 'todo' })
  assert.equal(model.next, 'deposit')
  assert.deepEqual([model.done, model.total], [0, 4])
  acc = saveHousing(acc, GOOD, NOW_MS).acceptance
  acc = requestIdCard(acc, { photoRef: SAMPLE_PHOTO_REF }, NOW_MS).acceptance
  acc = choosePlan(acc, { planId: 'block-120' }, NOW_MS).acceptance
  model = journeyModel(acc, NOW_MS)
  assert.deepEqual(states(model), { deposit: 'todo', housing: 'done', 'meal-plan': 'done', 'student-id': 'done', parking: 'todo', registration: 'todo', aid: 'todo' })
  assert.deepEqual([model.done, model.total, model.next, model.allDone], [3, 4, 'deposit', false])
  // a saved choice the owner has not confirmed is in progress, not done
  const partial = { ...accepted(), mealPlan: { planId: 'block-120' } }
  assert.equal(states(journeyModel(partial, NOW_MS))['meal-plan'], 'progress')
  // past the deadline an unfinished task is overdue
  const late = journeyModel(accepted(), Date.parse(accepted().deadline) + 1)
  assert.deepEqual(['deposit', 'housing', 'meal-plan', 'student-id'].map((id) => states(late)[id]), ['overdue', 'overdue', 'overdue', 'overdue'])
  // every tracked stop done
  const finished = { ...acc, tasks: { ...acc.tasks, deposit: { ...acc.tasks.deposit, status: 'completed' } } }
  const all = journeyModel(finished, NOW_MS)
  assert.deepEqual([all.allDone, all.next], [true, null])
})

test('the checklist shows state in words and a glyph, marks the next stop, and gives each stop one action to the right area', () => {
  const out = render(accepted())
  assert.match(out, /0 of 4 steps done|No steps are done yet/)
  assert.match(out, /<li class="card" data-stop="deposit" data-task="deposit" data-state="todo" aria-current="step">/)
  assert.equal((out.match(/aria-current="step"/g) ?? []).length, 1)
  assert.match(out, /ds-pill[^>]*>To do</)
  assert.match(out, /aria-hidden="true"> ○/)
  assert.match(out, /The deposit holds your place in the class/)
  assert.match(out, /Due December 22, 2026/)
  // actions: Money, the housing section, Registration, an ask for parking
  assert.match(out, /data-action="navigate" data-route="money"[^>]*>Go to Money/)
  assert.match(out, /data-action="navigate" data-route="housing"/, 'housing opens its own screen')
  assert.match(out, /data-action="journey-go" data-stop="meal-plan"/)
  assert.match(out, /data-action="journey-go" data-stop="student-id"/)
  assert.match(out, /data-action="navigate" data-route="registration"/)
  assert.match(out, /data-action="ask-preset" data-text="How do I get a parking permit\?"/)
  assert.match(out, /Open Money for aid/)
  assert.doesNotMatch(out, /data-action="(housing-save|plan-choose|id-request|offer-confirm|task-finish)"/, 'a stop points; it never completes a task')
  // an ordered list, in the order the student should do them
  assert.match(out, /<ol class="plain stack" aria-label="Your steps, in order"/)
  const order = [...out.matchAll(/<li class="card" data-stop="([\w-]+)"/g)].map((m) => m[1])
  assert.deepEqual(order, ['deposit', 'housing', 'meal-plan', 'student-id', 'parking', 'registration', 'aid'])
})

test('overdue, in progress and done stops are told apart by words and glyphs, not colour', () => {
  const late = { ...accepted(), mealPlan: { planId: 'block-120' } }
  const out = render(late, {}, { scheduleNow: new Date(Date.parse(late.deadline) + 86400000).toISOString() })
  assert.match(out, /data-state="overdue"/)
  assert.match(out, /ds-pill[^>]*>Overdue</)
  assert.match(out, /aria-hidden="true"> !/)
  const done = saveHousing(accepted(), GOOD, NOW_MS).acceptance
  const view = render(done)
  assert.match(view, /data-stop="housing"[^>]*data-state="done"/)
  assert.match(view, /ds-pill[^>]*>Done</)
  assert.match(view, /aria-hidden="true"> ✓/)
  assert.match(view, /1 of 4 steps done/)
  assert.match(view, /data-action="navigate" data-route="housing"[^>]*>Review/)
})

test('the work for the focused stop opens first and the others wait in a list of other steps', () => {
  const acc = accepted()
  const details = { 'meal-plan': () => 'MEAL-SECTION', 'student-id': () => 'ID-SECTION' }
  const model = journeyModel(acc, NOW_MS)
  assert.equal(focusOf(model, {}), 'meal-plan', 'the first stop with a section on Home that is not done')
  assert.equal(focusOf(model, { focus: 'student-id' }), 'student-id')
  assert.equal(focusOf(model, { focus: 'parking' }), 'meal-plan', 'only stops with a section can be focused')
  assert.equal(focusOf(model, { focus: 'housing' }), 'meal-plan', 'housing has its own screen, not a section on Home')
  assert.equal(focusOf(journeyModel(open(), NOW_MS), {}), null)
  const out = render(acc, { focus: 'student-id' }, {}, { details })
  assert.match(out, /data-journey-detail="student-id"[^>]*>ID-SECTION/)
  assert.match(out, /<details data-journey-more>[\s\S]*MEAL-SECTION/)
  assert.deepEqual(FOCUS_STOPS, ['meal-plan', 'student-id'])
})

test('the Home card replaces the bullet list with the journey and keeps the sections reachable', () => {
  const store = createHost({ modules: [studentModule], clock: () => new Date(NOW) })
  const before = renderAppHtml(store.getState(), store.meta)
  assert.doesNotMatch(before, /<ul class="plain"><li>Pay your enrollment deposit/)
  assert.match(before, /data-journey="preview"/)
  assert.doesNotMatch(before, /Your next steps are listed below/, 'the hint is in the page explanation (8.2.38); the preview lists the steps by name')
  store.offerAsk({ decision: 'accept', smsOn: false, smsNumber: '' }); store.offerConfirm()
  const out = renderAppHtml(store.getState(), store.meta)
  assert.match(out, /data-journey="active"/)
  assert.match(out, /data-journey-detail="meal-plan"/)
  assert.match(out, /data-section="student-id"/); assert.match(out, /data-section="meal-plan"/)
  // choosing a stop opens its section and completes nothing
  assert.equal(store.journeyGo('meal-plan').ok, true)
  const after = renderAppHtml(store.getState(), store.meta)
  assert.match(after, /data-journey-detail="meal-plan"/)
  assert.match(after, /data-stop="meal-plan"[^>]*data-state="todo"/)
  assert.deepEqual(store.journeyGo('parking'), { ok: false, code: 'UNKNOWN_STOP' })
})

test('asking what to do next answers from the checklist, names the next step and completes nothing', () => {
  const store = createHost({ modules: [studentModule], clock: () => new Date(NOW) })
  store.offerAsk({ decision: 'accept', smsOn: false, smsNumber: '' }); store.offerConfirm()
  store.ask('What should I do next?')
  const answer = store.getState().answer
  assert.equal(answer.title, 'Your next steps')
  assert.match(answer.lines[0], /Next: Pay your enrollment deposit/)
  assert.match(answer.lines.join(' '), /0 of 4 steps are done/)
  assert.match(answer.lines.join(' '), /I do not finish steps for you/)
  assert.equal(answer.action.route, 'registration')
  assert.equal(store.getState().acceptance.tasks.deposit.status, 'open')
})

test('English and Spanish have the same journey keys and placeholders, and Spanish renders without English', () => {
  const en = JOURNEY_MESSAGES['en-US'], es = JOURNEY_MESSAGES['es-US']
  assert.deepEqual(Object.keys(es).sort(), Object.keys(en).sort())
  const holes = (text) => [...text.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]).sort().join(',')
  for (const key of Object.keys(en)) assert.equal(holes(es[key]), holes(en[key]), key)
  for (const key of Object.keys(en)) assert.ok(key in ACCEPTANCE_MESSAGES['en-US'] && key in ACCEPTANCE_MESSAGES['es-US'], key)
  const out = render(accepted(), {}, { preferences: { language: 'es-US', locale: 'es-US', timeZone: 'UTC' } })
  assert.match(out, /Sus pasos, en orden/)
  assert.match(out, /Pendiente/)
  assert.match(out, /0 de 4 pasos listos|Todavía no hay pasos listos/)
  assert.match(out, /Ir a Dinero/)
  assert.doesNotMatch(out, /Your next steps|To do|Go to Money|steps done/)
  assert.match(out, /22 de diciembre de 2026/)
})

// Step 8.27.56: the offer card drops three lines but the list keeps an accessible name.
test('the offer card no longer shows What is due, Your next steps or the intro line, in English and Spanish, and keeps a hidden name for the list', () => {
  for (const [language, gone, name] of [['en-US', /What is due|Your next steps|Here is everything to do/, 'Your steps, in order'], ['es-US', /Qué vence|Sus próximos pasos|Aquí está todo lo que debe hacer/, 'Sus pasos, en orden']]) {
    const out = render(accepted(), {}, { preferences: { language, locale: language, timeZone: 'UTC' } })
    assert.doesNotMatch(out, gone, language)
    assert.match(out, new RegExp(`<h3 id="journey-title" class="sr-only">${name}</h3>`), language)
    assert.match(out, /<ol class="plain stack" aria-label="[^"]+" data-journey-list>/)
  }
})
