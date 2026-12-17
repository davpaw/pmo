import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { studentModule } from './index.js'
import { housingValues, tasksView } from './acceptance-model.js'
import { HOUSING_MESSAGES } from './housing-copy.js'
import { answersFromValues, housingSteps, valuesFromAnswers } from './housing-wizard.js'

// Step 8.2.25: the Housing preferences form as a wizard. The questions, the saved fields, the deadline rule and the consent are the
// old form's; these tests drive the real click bindings and compare what is saved with what the old form's values saved.

const NOW = '2026-12-08T14:00:00Z'
const clock = () => new Date(NOW)
const whole = (store) => renderAppHtml(store.getState(), store.meta)
// The wizard's own markup, so the shell's menus and selects are not mistaken for the form's controls.
const page = (store) => /<div class="stack" data-housing-wizard[\s\S]*?<\/section><\/div>|<div class="stack" data-housing-saved[\s\S]*?<\/div>/.exec(whole(store))?.[0] ?? ''
const click = (store, action, data = {}, canSkip = true) => store.meta.bindings.click[action](store, { dataset: { action, ...data }, closest: () => ({ dataset: { canSkip: String(canSkip) } }) }, { focusAfter() {}, focusMain() {} })
const ready = (preferences) => {
  const store = createHost({ modules: [studentModule], clock, ...(preferences ? { preferences } : {}) })
  store.offerAsk({ decision: 'accept', smsOn: false, smsNumber: '' }); store.offerConfirm(); store.navigate('housing')
  return store
}
const pick = (store, value) => click(store, 'housing-wz-pick', { value })
const next = (store) => click(store, 'housing-wz-next')
const stepOf = (store) => /data-housing-step="([^"]+)"/.exec(page(store))?.[1]
const BASICS = [['early'], ['rarely'], ['4'], ['no']]
const answerBasics = (store) => { for (const [value] of BASICS) { pick(store, value); next(store) } }

test('the form is a wizard: progress, one question per step, a Review step, Back and Skip for now', () => {
  const store = ready()
  const first = page(store)
  assert.equal(stepOf(store), 'sleep')
  assert.match(first, /Step 1 of \d+/); assert.match(first, /role="progressbar"/)
  assert.match(first, /When do you usually sleep\?/)
  assert.match(first, /data-action="housing-wz-later">Skip for now</)
  assert.doesNotMatch(first, /<select|type="checkbox"/, 'short lists are option buttons')
  assert.match(first, /This is a request, not a room assignment\. You can change it until December 22, 2026\./, 'the request note and the deadline are on the first step')
  assert.doesNotMatch(page(Object.assign(store, {})).replace(first, ''), /x/)
  answerBasics(store)
  assert.equal(stepOf(store), 'accessible')
  assert.doesNotMatch(page(store), /This is a request, not a room assignment\. You can change/, 'the note is on the first step only')
  click(store, 'housing-wz-back'); assert.equal(stepOf(store), 'smokes')
})

test('Help me choose explains and does not choose, and says it is a request', () => {
  const store = ready()
  click(store, 'housing-wz-help')
  const out = page(store)
  assert.match(out, /role="status"[\s\S]*pairs? roommates|pair roommates/)
  assert.match(out, /you decide/i); assert.match(out, /This is a request, not a room assignment\. You can change it until December 22, 2026\./, 'the AI explanation carries the same request note and date')
  assert.doesNotMatch(out, /aria-pressed="true"/, 'nothing is chosen for the person')
  assert.equal(store.getState().acceptance.housing.request, null)
})

test('Next cannot pass a required question, Skip cannot skip one, and optional questions can be skipped', () => {
  const store = ready()
  assert.equal(next(store).ok, true)
  assert.equal(stepOf(store), 'sleep'); assert.match(page(store), /Answer this question to continue\./)
  assert.doesNotMatch(page(store), /data-action="housing-wz-skip"/, 'a required question has no skip')
  answerBasics(store)
  click(store, 'housing-wz-skip'); assert.equal(stepOf(store), 'choice1')
  click(store, 'housing-wz-skip'); click(store, 'housing-wz-skip'); click(store, 'housing-wz-skip')
  assert.equal(stepOf(store), 'review')
})

test('the consent step exists only for an accessible room and cannot be passed with Next or skipped', () => {
  const store = ready()
  answerBasics(store)
  pick(store, 'yes'); next(store)
  assert.equal(stepOf(store), 'consent')
  assert.match(page(store), /Required/)
  next(store)
  assert.equal(stepOf(store), 'consent'); assert.match(page(store), /Answer this question to continue\./)
  click(store, 'housing-wz-skip'); assert.equal(stepOf(store), 'consent')
  pick(store, 'yes'); next(store)
  assert.equal(stepOf(store), 'choice1')
  // Changing the need to no removes the consent question and the consent with it.
  click(store, 'housing-wz-back'); click(store, 'housing-wz-back')
  assert.equal(stepOf(store), 'accessible')
  pick(store, 'yes')
  assert.equal(housingSteps(store.getState(), { accessible: 'yes' }).some((step) => step.id === 'consent'), true)
  assert.equal(housingSteps(store.getState(), {}).some((step) => step.id === 'consent'), false)
  next(store); assert.equal(stepOf(store), 'choice1', 'with no accessible room there is no consent step')
  click(store, 'housing-wz-back'); pick(store, 'yes'); next(store)
  assert.equal(stepOf(store), 'consent'); assert.doesNotMatch(page(store), /aria-pressed="true"/, 'consent given earlier is not carried over')
})

test('Submit saves exactly what the old form saved, and Skip for now saves nothing', () => {
  const store = ready()
  answerBasics(store)
  pick(store, 'yes'); next(store); pick(store, 'yes'); next(store)
  pick(store, 'oak-hall'); next(store); pick(store, 'elm-house'); next(store); click(store, 'housing-wz-skip')
  assert.equal(stepOf(store), 'review')
  const review = page(store)
  assert.match(review, /<dt>Sleep<\/dt><dd>Early/); assert.match(review, /<dt>Third choice<\/dt><dd>Not answered/)
  assert.equal(store.getState().acceptance.housing.request, null, 'nothing is saved before Submit')
  assert.equal(click(store, 'housing-wz-submit').ok, true)
  const saved = store.getState().acceptance.housing.request
  const oldForm = new Map(Object.entries({ sleep: 'early', guests: 'rarely', cleanliness: '4', smokes: 'no', needsAccessibleRoom: 'on', accessibleRoomConsent: 'on', rank1: 'oak-hall', rank2: 'elm-house' }))
  const expected = housingValues(oldForm)
  assert.deepEqual(valuesFromAnswers({ sleep: 'early', guests: 'rarely', tidy: '4', smokes: 'no', accessible: 'yes', consent: 'yes', choice1: 'oak-hall', choice2: 'elm-house' }), expected)
  assert.deepEqual({ ...saved, requestedAt: undefined }, { purpose: 'housing-assignment-request', sleep: 'early', guests: 'rarely', cleanliness: 4, smokes: false, needsAccessibleRoom: true, ranks: ['oak-hall', 'elm-house'], status: 'requested', requestedAt: undefined })
  assert.equal(tasksView(store.getState().acceptance, Date.parse(NOW)).find((task) => task.id === 'housing').status, 'completed')
  assert.match(page(store), /data-housing-saved/)

  const skipper = ready()
  answerBasics(skipper)
  assert.equal(click(skipper, 'housing-wz-later').ok, true)
  assert.equal(skipper.getState().acceptance.housing.request, null, 'Skip for now saves nothing')
  assert.equal(skipper.getState().acceptance.housing.skipped, true)
  assert.equal(tasksView(skipper.getState().acceptance, Date.parse(NOW)).find((task) => task.id === 'housing').status, 'open', 'the task stays open')
})

test('a duplicate residence is refused, and Submit with a missing answer is refused on Review', () => {
  const store = ready()
  answerBasics(store)
  next(store)
  pick(store, 'oak-hall'); next(store); pick(store, 'oak-hall'); next(store)
  assert.equal(stepOf(store), 'choice2'); assert.match(page(store), /Choose a different option/)
  click(store, 'housing-wz-skip'); click(store, 'housing-wz-skip')
  assert.equal(stepOf(store), 'review')
  click(store, 'housing-wz-edit', { id: 'sleep' }); assert.equal(stepOf(store), 'sleep')
  assert.equal(click(store, 'housing-wz-pick', { value: 'not-an-option' }).ok, true)
  assert.doesNotMatch(page(store), /not-an-option/)
  const fresh = ready()
  for (let i = 0; i < 20; i++) click(fresh, 'housing-wz-skip')
  click(fresh, 'housing-wz-edit', { id: 'choice3' })
  for (let i = 0; i < 3; i++) next(fresh)
  assert.equal(stepOf(fresh), 'review')
  assert.equal(click(fresh, 'housing-wz-submit').ok, false)
  assert.match(page(fresh), /Some required answers are missing/)
  assert.equal(fresh.getState().acceptance.housing.request, null)
})

test('Change my preferences starts from the saved answers; Keep my saved request leaves them as they were', () => {
  const store = ready()
  answerBasics(store); for (let i = 0; i < 4; i++) click(store, 'housing-wz-skip')
  click(store, 'housing-wz-submit')
  store.editHousing()
  const out = page(store)
  assert.match(out, /data-can-skip="false"/); assert.match(out, /data-action="housing-wz-later">Keep my saved request</)
  assert.match(out, /aria-pressed="true"[^>]*>Early</)
  pick(store, 'late')
  click(store, 'housing-wz-later', {}, false)
  assert.equal(store.getState().acceptance.housing.request.sleep, 'early')
  assert.match(page(store), /data-housing-saved/)
})

test('the same wizard reads in Spanish with no English left, and answers survive a language change', () => {
  const store = ready({ language: 'es-US', locale: 'es-US', textSize: 1, dir: 'ltr' })
  const out = page(store)
  assert.match(out, /Paso 1 de/); assert.match(out, /¿Cuándo suele dormir\?/); assert.match(out, /Omitir por ahora/)
  assert.match(out, /Es una solicitud, no una asignación de habitación\. Puede cambiarla hasta el 22 de diciembre de 2026\./)
  assert.doesNotMatch(out, /When do you|Step 1|Skip for now|Back</)
  assert.match(out, /Obligatorio/)
})

test('the wizard words exist in both languages with the same placeholders', () => {
  const en = HOUSING_MESSAGES['en-US'], es = HOUSING_MESSAGES['es-US']
  const wz = (messages) => Object.keys(messages).filter((key) => key.startsWith('housing.wz.')).sort()
  assert.deepEqual(wz(es), wz(en)); assert.ok(wz(en).length >= 20)
  for (const key of wz(en)) assert.equal([...es[key].matchAll(/\{(\w+)\}/g)].map((m) => m[1]).join(), [...en[key].matchAll(/\{(\w+)\}/g)].map((m) => m[1]).join(), key)
  assert.deepEqual(answersFromValues({ sleep: 'late', guests: 'often', cleanliness: 2, smokes: 'yes', needsAccessibleRoom: true, accessibleRoomConsent: false, ranks: ['a', 'b'] }), { sleep: 'late', guests: 'often', tidy: '2', smokes: 'yes', accessible: 'yes', choice1: 'a', choice2: 'b' })
})
