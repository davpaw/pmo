import test from 'node:test'
import assert from 'node:assert/strict'
import { MAX_ASKS, MAX_EXPLAIN_WORDS, asksFor, boxesFor, budgetViolations, createHost, measureScreen, renderAppHtml } from '@highered/ui-kernel'
import { STUDENT_ASKS, nextItem } from './asks.js'
import { STUDENT_ROUTES, studentModule } from './index.js'
import { nextMoveFor, interpret } from './logic.js'
import { CUT_MESSAGES } from './cut-copy.js'

// Step 8.2.38: the student screens are within the text budget in the default state, in en-US and es-US; each answer and change box
// draws from the module's own records; and what was cut from a screen is returned by About this page.
const routeLabelTexts = (label) => Object.values(label.messages)
const clock = () => new Date('2026-10-18T14:00:00Z')
const host = (language = 'en-US') => createHost({ modules: [studentModule], clock, preferences: { language, locale: language, timeZone: 'America/New_York' } })
const ROUTES = ['home', 'schedule', 'housing', 'registration', 'requests', 'progress', 'money', 'academic-support', 'trust', 'profile', 'preferences']

test('every student screen is within the text budget in the default state, in both languages', () => {
  for (const language of ['en-US', 'es-US']) {
    const store = host(language)
    assert.deepEqual(store.meta.routes.student.map((route) => route.id), ROUTES)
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

test('every screen declares an explanation of at most 80 words in both languages', () => {
  for (const id of ROUTES) {
    const route = STUDENT_ROUTES.find((item) => item.id === id)
    assert.ok(route.explain, id)
    for (const text of routeLabelTexts(route.explain)) assert.ok(text.split(/\s+/).length <= MAX_EXPLAIN_WORDS, `${id}: ${text.split(/\s+/).length} words`)
    assert.equal(routeLabelTexts(route.explain).length, 2, `${id} has en-US and es-US`)
  }
})

test('what each screen cut is returned by About this page, in English and Spanish', () => {
  const cut = {
    home: [/Show Today or Registration opens them here/, /Show Today o Inscripción|Ver Hoy o Inscripción/],
    schedule: [/Add to my calendar makes a file/, /Agregar a mi calendario crea un archivo/],
    housing: [/This is a request, not a room assignment/, /Es una solicitud, no una asignación/],
    registration: [/Compare options puts them side by side/, /Comparar opciones las pone lado a lado/],
    requests: [/A pending request can be withdrawn/, /Una solicitud pendiente se puede retirar/],
    progress: [/Courses you are taking now are not counted yet/, /Los cursos que toma ahora aún no se cuentan/],
    money: [/The balance is charges minus aid minus payments/, /El saldo son los cargos menos la ayuda/],
    'academic-support': [/Peer tutoring is help with one course/, /Tutoría es ayuda con un curso/],
    trust: [/Show details lists what each one releases/, /Ver detalles muestra lo que libera/],
    profile: [/Review the saved profile before editing/, /Revise el perfil guardado antes de editar/],
    preferences: [/Change preferences opens the whole form/, /Cambiar preferencias abre el formulario completo/],
  }
  for (const [index, [language, about]] of [['en-US', 'About this page'], ['es-US', 'Acerca de esta página']].entries()) {
    for (const id of ROUTES) {
      const store = host(language)
      store.navigate(id)
      assert.equal(store.ask(about).ok, true)
      const out = renderAppHtml(store.getState(), store.meta)
      assert.match(out, cut[id][index], `${language} ${id}`)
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
  for (const id of ['today', 'events', 'requests']) assert.match(out, new RegExp(`data-home-card="${id}"`))
})
