import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, measureScreen, budgetViolations, renderAppHtml } from '@highered/ui-kernel'
import { registrarModule } from './index.js'
import { QUESTIONS, answerFor } from './questions-model.js'
import { QUESTION_MESSAGES } from './questions-copy.js'

// Step 8.23.21: the ten operational questions. Owner approved the prototype on 2026-12-20; the screen is built to match.
const clock = () => new Date('2026-10-18T14:00:00Z')
const registrar = (preferences) => { const store = createHost({ modules: [registrarModule], clock, preferences }); assert.equal(store.setRole('registrar').ok, true); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)
const words = (text) => String(text).split(/\s+/).filter(Boolean).length
const CAPACITY = { inputs: { seats: 'available', forecast: 'available', graduating: 'available' }, forecast: { model: { id: 'm', version: '1' }, dataAsOf: '2026-10-01' }, rows: [
  { courseId: 'BIO301', seats: 80, available: 10, forecastDemand: 99, gap: -19, graduatingNeed: 19 },
  { courseId: 'ENG202', seats: 120, available: 5, forecastDemand: 134, gap: -14, graduatingNeed: 6 },
  { courseId: 'CS310', seats: 90, available: 20, forecastDemand: 84, gap: 6, graduatingNeed: 0 },
] }
const withCapacity = (store, data) => ({ ...store.getState(), remote: true, resources: { 'course-capacity': { data: { data } } } })

test('there are ten questions, each a button of four words or fewer, in both languages', () => {
  assert.equal(QUESTIONS.length, 10)
  for (const [language, catalog] of Object.entries(QUESTION_MESSAGES)) for (const { id } of QUESTIONS) assert.ok(words(catalog[`q.${id}`]) <= 4, `${language} ${id}`)
  assert.deepEqual(Object.keys(QUESTION_MESSAGES['en-US']).sort(), Object.keys(QUESTION_MESSAGES['es-US']).sort())
})

test('a question with no governed source says so and names the step that would add one; nothing is invented', () => {
  const store = registrar()
  for (const [id, step] of [['credential', '8.23.28'], ['exceptions', '8.23.28'], ['changed', '8.23.24']]) {
    assert.deepEqual(answerFor(store.getState(), id), { id, outcome: 'unavailable', step })
    store.askQuestion(id); store.navigate('questions')
    const out = page(store)
    assert.match(out, /data-outcome="unavailable"/); assert.match(out, new RegExp(`Step ${step.replaceAll('.', '\\.')} adds it`))
    assert.doesNotMatch(out, /<dl class="stats">/)
  }
})

test('the capacity questions count first from the course-capacity read, and say what they could not use', () => {
  const store = registrar(), state = (data) => withCapacity(store, data)
  assert.deepEqual([answerFor(state(CAPACITY), 'add').count, answerFor(state(CAPACITY), 'add').items.map((i) => i.value)], [2, [-19, -14]])
  assert.equal(answerFor(state(CAPACITY), 'add').projection, true)
  assert.deepEqual(answerFor(state(CAPACITY), 'late').count, 25)
  assert.deepEqual(answerFor(state(CAPACITY), 'cancel').items, [{ label: 'CS310', value: 6 }])
  assert.equal(answerFor(state({ ...CAPACITY, inputs: { ...CAPACITY.inputs, forecast: 'none' } }), 'add').outcome, 'no-forecast')
  assert.equal(answerFor(state({ ...CAPACITY, inputs: { ...CAPACITY.inputs, graduating: 'none' } }), 'cancel').outcome, 'no-need')
  assert.equal(answerFor(state({ ...CAPACITY, inputs: { ...CAPACITY.inputs, seats: 'none' }, rows: [] }), 'add').outcome, 'no-seats')
  assert.equal(answerFor({ ...store.getState(), remote: true, resources: {} }, 'add').outcome, 'not-loaded', 'not read is not zero')
})

test('connected, holds are not loaded until the platform serves the pipeline, and the calendar is not invented', () => {
  const state = { ...registrar().getState(), remote: true, resources: {} }
  assert.deepEqual(answerFor(state, 'blocks'), { id: 'blocks', route: 'enrollment', outcome: 'not-loaded', stepNote: '8.23.14' })
  assert.equal(answerFor(state, 'ninety').outcome, 'not-loaded')
  assert.equal(answerFor(state, 'week').outcome, 'not-loaded')
  assert.equal(answerFor({ ...state, academicCalendar: { term: 'x', termStart: '2026-12-01', termEnd: '2026-11-01' } }, 'ninety').outcome, 'unreadable')
})

test('the demonstration answers holds, decisions and recorded dates from its own records', () => {
  const state = registrar().getState()
  assert.equal(answerFor(state, 'blocks').outcome, 'answered')
  assert.ok(answerFor(state, 'blocks').count >= 1)
  assert.equal(answerFor(state, 'week').count, state.proposals.filter((p) => p.approverRole === 'registrar' && p.status === 'pending').length)
  assert.ok(answerFor(state, 'ninety').dates.length >= 1)
  assert.equal(answerFor(state, 'prereq').count, 1)
})

test('asking changes only what is shown; the screen is within the text budget with every answer, in both languages', () => {
  for (const preferences of [{ language: 'en-US', locale: 'en-US' }, { language: 'es-US', locale: 'es-US' }]) {
    const store = registrar(preferences), before = JSON.stringify([store.getState().proposals, store.getState().applications])
    store.navigate('questions')
    assert.equal((page(store).match(/data-action="question-ask"/g) ?? []).length, 10)
    for (const { id } of QUESTIONS) {
      assert.equal(store.askQuestion(id).ok, true)
      assert.match(page(store), new RegExp(`data-question-answer="${id}"`))
      assert.deepEqual(budgetViolations(measureScreen(store.getState(), store.meta)), [], `${preferences.language} ${id}`)
      assert.ok(measureScreen(store.getState(), store.meta).totalWords <= 120, `${preferences.language} ${id}`)
    }
    assert.equal(JSON.stringify([store.getState().proposals, store.getState().applications]), before)
    assert.equal(store.askQuestion('nope').ok, false)
  }
})

test('the assistant answers a typed question from the same read, in both languages', () => {
  const store = registrar()
  for (const [text, id] of [['Which courses should we add?', 'add'], ['who can earn another credential', 'credential'], ['what changed since yesterday', 'changed'], ['what is due this week', 'week'], ['What is the next 90 days', 'ninety'], ['¿Qué cambió desde ayer?', 'changed'], ['¿Próximos 90 días?', 'ninety']]) {
    assert.equal(store.ask(text).ok, true, text)
    const answer = store.getState().answer
    assert.equal(answer.action.route, 'questions', text)
    assert.ok(answer.lines.length >= 1, text)
    if (id === 'credential') assert.match(answer.lines[0], /8\.23\.28/)
  }
})
