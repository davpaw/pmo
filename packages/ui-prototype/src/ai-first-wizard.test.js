import test from 'node:test'
import assert from 'node:assert/strict'
import { createWizard, HOUSING_STEPS, RESIDENCES } from './ai-first-wizard.js'
import { LANGS } from './ai-first-content.js'

const fill = (w) => { for (const [id, v] of Object.entries({ sleep: 'early', guests: 'never', tidy: '3', smoke: 'no', consent: 'yes', choice1: RESIDENCES[0] })) w.answer(id, v) }

test('the housing form asks the questions in the owner order, then Review', () => {
  assert.deepEqual(HOUSING_STEPS.map((s) => s.id), ['sleep', 'guests', 'tidy', 'smoke', 'accessible', 'consent', 'choice1', 'choice2', 'choice3'])
  const w = createWizard()
  assert.equal(w.total, 10)
  assert.deepEqual(w.progress(), { n: 1, total: 10 })
  assert.equal(w.current().id, 'sleep')
  assert.deepEqual(HOUSING_STEPS.find((s) => s.id === 'tidy').options.map((o) => o.value), ['1', '2', '3', '4', '5'])
})

test('required steps block Next; optional steps can be skipped; required cannot', () => {
  const w = createWizard()
  assert.deepEqual(w.next(), { ok: false, error: 'required' })
  assert.equal(w.index, 0)
  assert.deepEqual(w.skip(), { ok: false, error: 'required' })
  w.answer('sleep', 'late'); assert.equal(w.next().ok, true)
  w.goTo('accessible'); assert.equal(w.current().required, false)
  assert.equal(w.skip().ok, true)
  assert.equal(w.current().id, 'consent')
  assert.equal(w.answers.accessible, undefined)
})

test('back, next and edit keep answers and move to the right step', () => {
  const w = createWizard()
  w.answer('sleep', 'mid'); w.next(); w.answer('guests', 'often'); w.next()
  assert.equal(w.back(), 1); assert.equal(w.answers.guests, 'often')
  w.back(); w.back(); assert.equal(w.index, 0, 'back stops at the first step')
  w.goTo('smoke'); assert.equal(w.current().id, 'smoke')
  w.goTo(99); assert.equal(w.current().id, 'smoke', 'unknown targets are ignored')
})

test('consent must be given, and residence choices must differ', () => {
  const w = createWizard(); fill(w)
  w.answer('consent', false); w.goTo('consent'); assert.equal(w.next().error, 'required')
  w.answer('consent', 'yes')
  w.answer('choice2', RESIDENCES[0]); w.goTo('choice2'); assert.deepEqual(w.next(), { ok: false, error: 'distinct' })
  w.answer('choice2', RESIDENCES[1]); assert.equal(w.next().ok, true)
  w.answer('choice3', RESIDENCES[1]); w.goTo('choice3'); assert.equal(w.next().error, 'distinct')
})

test('review lists every answer in order and flags missing required ones; submit needs a clean review', () => {
  const w = createWizard()
  w.answer('sleep', 'early'); w.answer('accessible', 'yes')
  const rows = w.review()
  assert.equal(rows.length, 9)
  assert.deepEqual(rows.map((r) => r.id), HOUSING_STEPS.map((s) => s.id))
  assert.equal(rows.find((r) => r.id === 'accessible').value, 'yes')
  assert.deepEqual(w.missing().map((m) => m.id), ['guests', 'tidy', 'smoke', 'consent', 'choice1'])
  w.goTo(9); assert.ok(w.isReview())
  const bad = w.submit(); assert.equal(bad.ok, false); assert.equal(bad.error, 'missing'); assert.equal(w.submitted, false)
  fill(w); w.goTo(9)
  assert.equal(w.canSubmit(), true)
  assert.equal(w.submit().ok, true); assert.equal(w.submitted, true)
})

test('submit works only from Review; save for later keeps answers for the session', () => {
  const w = createWizard(); fill(w)
  assert.equal(w.submit().error, 'not-review')
  w.goTo('guests'); w.saveForLater()
  assert.equal(w.saved, true); assert.equal(w.answers.sleep, 'early'); assert.equal(w.current().id, 'guests')
  w.resume(); assert.equal(w.saved, false)
})

test('every step has en-US and es-US text, help for the AI helper, and only the first step has the request note', () => {
  for (const s of HOUSING_STEPS) for (const lang of LANGS) {
    assert.ok(s.question[lang] && s.label[lang] && s.help[lang], `${s.id} ${lang}`)
    for (const o of s.options) assert.ok(o.label[lang])
  }
  assert.deepEqual(HOUSING_STEPS.filter((s) => s.note).map((s) => s.id), ['sleep'])
  assert.match(HOUSING_STEPS[0].note.en, /request, not a room assignment.*December 30, 2026/)
})
