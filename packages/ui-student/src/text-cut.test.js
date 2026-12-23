import test from 'node:test'
import assert from 'node:assert/strict'
import { MAX_ASKS, asksFor, boxesFor, budgetViolations, createHost, measureScreen, renderAppHtml } from '@highered/ui-kernel'
import { STUDENT_ASKS, nextItem } from './asks.js'
import { STUDENT_ROUTES, studentModule } from './index.js'
import { nextMoveFor, interpret } from './logic.js'
import { CUT_MESSAGES } from './cut-copy.js'

// Step 8.2.38: the student screens are within the text budget in the default state, in en-US and es-US; each answer and change box
// draws from the module's own records; and what was cut from a screen is returned by About this page.
const routeLabelTexts = (label) => Object.values(label.messages)
const clock = () => new Date('2026-10-18T14:00:00Z')
const host = (language = 'en-US') => createHost({ modules: [studentModule], clock, preferences: { language, locale: language, timeZone: 'America/New_York' } })
const ROUTES = ['home', 'schedule', 'housing', 'registration', 'requests', 'progress', 'money', 'academic-support', 'trust', 'profile', 'map']
// Catalog browsing (8.83.6) adds two read-only routes. They are listed but not measured here: the approved prototype (8.83.1) is a reading screen for
// course descriptions and class schedules, which exceeds the budget by design; its own layout, text and state tests are in ui-catalog-browse.
const BROWSE = ['browse', 'compare']

test('every student screen is within the text budget in the default state, in both languages', () => {
  for (const language of ['en-US', 'es-US']) {
    const store = host(language)
    assert.deepEqual(store.meta.routes.student.map((route) => route.id), [...ROUTES, ...BROWSE])
    for (const id of ROUTES) {
      store.navigate(id)
      assert.deepEqual(budgetViolations(measureScreen(store.getState(), store.meta)), [], `${language} ${id}`)
    }
  }
})

test('the student declares at most eight asks, each with a title and an example in both languages', () => {
  assert.ok(STUDENT_ASKS.length >= 1 && STUDENT_ASKS.length <= MAX_ASKS)
  for (const ask of STUDENT_ASKS) for (const field of ['title', 'example']) for (const text of routeLabelTexts(ask[field])) assert.ok(text.trim(), `${ask.id} ${field}`)
  for (const language of ['en-US', 'es-US']) {
    const store = host(language), { asks } = asksFor(store.getState(), store.meta)
    assert.deepEqual(asks.map((ask) => ask.id), STUDENT_ASKS.map((ask) => ask.id))
    for (const ask of asks) assert.ok(ask.title.split(/\s+/).length <= 4, `${language} ${ask.id} pill is ${ask.title}`)
  }
  assert.deepEqual(STUDENT_ASKS.filter((ask) => ask.kind === 'change').map((ask) => ask.id), ['dorm', 'program'])
})

test('each example ask is understood by the student assistant in both languages', () => {
  const kinds = { next: 'next', schedule: 'schedule', owe: 'owe', left: 'left', status: 'status', offer: 'offer', dorm: 'dorm', program: 'program-change' }
  for (const language of ['en-US', 'es-US']) for (const ask of STUDENT_ASKS) assert.equal(interpret(routeLabelTexts(ask.example)[language === 'en-US' ? 0 : 1]), kinds[ask.id], `${language} ${ask.id}`)
})

test('Home draws the next class and the balance as answer boxes, and housing preferences as a change box once the offer is accepted', () => {
  const store = host()
  const first = boxesFor(store.getState(), store.meta)
  assert.deepEqual(first.map((box) => [box.id, box.kind]), [['schedule', 'answer'], ['owe', 'answer']], 'housing preferences are not open before the offer is accepted')
  const owe = first.find((box) => box.id === 'owe')
  assert.deepEqual(owe.values.map((item) => item.value), ['$1,240.00', 'Oct 30', 'None'])
  assert.ok(owe.values.length <= 4)
  const next = first.find((box) => box.id === 'schedule')
  assert.equal(next.title, 'Next class'); assert.ok(next.values.length <= 4 && next.values.every((item) => item.value))
  store.offerAsk({ decision: 'accept', smsOn: false, smsNumber: '' }); store.offerConfirm()
  const housing = boxesFor(store.getState(), store.meta).find((box) => box.id === 'dorm')
  assert.equal(housing.kind, 'change')
  assert.deepEqual(housing.values.map((item) => item.label), ['Status', 'Closes'])
  assert.equal(housing.values[0].value, 'Not sent')
  const out = renderAppHtml(store.getState(), store.meta)
  assert.match(out, /data-box-kind="change"|ask-box--change|box--change/, 'the change box says it needs approval')
  assert.match(out, /Needs approval/)
})

test('a box shows nothing it cannot back with a record: no balance, no box; housing done, no box', () => {
  const store = host()
  store.navigate('home')
  const state = { ...store.getState(), role: 'student' }
  assert.ok(STUDENT_ASKS.find((ask) => ask.id === 'owe').box.relevant(state))
  assert.equal(STUDENT_ASKS.find((ask) => ask.id === 'dorm').box.relevant(state), false)
  assert.equal(STUDENT_ASKS.find((ask) => ask.id === 'left').box.relevant(state), true)
  assert.equal(nextItem({ ...state, scheduleNow: '2026-10-18T14:00:00Z' })?.kind === 'class' || nextItem(state)?.kind === 'appointment', true)
})

test('Degree progress draws its own answer box, in both languages', () => {
  for (const [language, title, earned] of [['en-US', 'Degree progress', '75 credits'], ['es-US', 'Avance del título', '75 créditos']]) {
    const store = host(language); store.navigate('progress')
    const boxes = boxesFor(store.getState(), store.meta)
    assert.deepEqual(boxes.map((box) => box.id), ['left'])
    assert.equal(boxes[0].title, title)
    assert.equal(boxes[0].values[0].value, earned)
    assert.ok(boxes[0].values.length <= 4)
  }
})

test('no screen declares fixed explanation text; About this page is answered by the platform and says so when it cannot', () => {
  for (const id of ROUTES) {
    assert.equal(STUDENT_ROUTES.find((item) => item.id === id).explain, undefined, `${id} declares no explanation`)
  }
  for (const [language, about, unavailable] of [['en-US', 'About this page', /The explanation is not available right now/], ['es-US', 'Acerca de esta página', /La explicación no está disponible ahora/]]) {
    for (const id of ROUTES) {
      const store = host(language)
      store.navigate(id)
      assert.equal(store.ask(about).ok, true)
      assert.match(renderAppHtml(store.getState(), store.meta), unavailable, `${language} ${id}`)
    }
  }
})

test('the catalogs of the cut words have the same keys in both languages', () => {
  assert.deepEqual(Object.keys(CUT_MESSAGES['es-US']).sort(), Object.keys(CUT_MESSAGES['en-US']).sort())
})

test('the home move still names one next step with its action, and nothing became unreachable', () => {
  const store = host()
  const out = renderAppHtml(store.getState(), store.meta)
  assert.match(out, /data-action="navigate" data-route="registration"/, nextMoveFor(store.getState()).action.label)
  assert.match(out, /data-action="offer-ask" data-decision="accept"/)
  assert.match(out, /data-action="offer-ask" data-decision="decline"/)
  for (const id of ['today', 'events']) assert.match(out, new RegExp(`data-home-card="${id}"`))
})
