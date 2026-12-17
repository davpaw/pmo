import test from 'node:test'
import assert from 'node:assert/strict'
import { createWizard, wizardView, WIZARD_MESSAGES, WIZARD_KINDS } from './wizard.js'
import { toHtml } from './html.js'
import * as shared from './index.js'
import { FIXTURE_STEPS, FIXTURE_ANSWERS } from './wizard-fixture.js'

const fill = (w) => { for (const [id, v] of Object.entries(FIXTURE_ANSWERS)) w.answer(id, v) }
const render = (w, extra = {}) => toHtml(wizardView({ wizard: w, ...extra }))

test('shared-ui exports the wizard', () => {
  for (const name of ['createWizard', 'wizardView', 'WIZARD_MESSAGES']) assert.equal(typeof shared[name], name === 'WIZARD_MESSAGES' ? 'object' : 'function')
  assert.deepEqual([...WIZARD_KINDS], ['choice', 'scale', 'check'])
})

test('steps are validated when the wizard is made', () => {
  assert.throws(() => createWizard([]), TypeError)
  assert.throws(() => createWizard([{ id: 'a', kind: 'text', options: [{ value: 'x' }] }]), /unknown kind/)
  assert.throws(() => createWizard([FIXTURE_STEPS[0], FIXTURE_STEPS[0]]), /Duplicate/)
  assert.throws(() => createWizard([{ id: 'a', kind: 'choice', options: [] }]), /needs options/)
})

test('progress counts the steps plus Review', () => {
  const w = createWizard(FIXTURE_STEPS)
  assert.equal(w.total, 7)
  assert.deepEqual(w.progress(), { n: 1, total: 7 })
  assert.equal(w.current().id, 'sleep')
})

test('Next is blocked on a required step until it is answered; Skip is refused on a required step', () => {
  const w = createWizard(FIXTURE_STEPS)
  assert.deepEqual(w.next(), { ok: false, error: 'required' })
  assert.equal(w.index, 0)
  assert.deepEqual(w.skip(), { ok: false, error: 'required' })
  w.answer('sleep', 'late')
  assert.equal(w.next().ok, true)
  assert.equal(w.index, 1)
})

test('a consent step cannot be skipped or passed with Next, and withdrawing it blocks Submit', () => {
  const w = createWizard(FIXTURE_STEPS); fill(w)
  w.goTo('consent')
  assert.equal(w.current().required, true)
  assert.deepEqual(w.skip(), { ok: false, error: 'required' })
  assert.equal(w.current().id, 'consent')
  w.answer('consent', '')
  assert.deepEqual(w.next(), { ok: false, error: 'required' })
  w.goTo(w.total - 1)
  assert.equal(w.submit().error, 'missing')
  assert.deepEqual(w.missing(), [{ id: 'consent', error: 'required' }])
  assert.equal(w.submitted, false)
})

test('an optional step can be skipped and stays unanswered', () => {
  const w = createWizard(FIXTURE_STEPS)
  w.answer('accessible', 'yes'); w.goTo('accessible')
  assert.equal(w.skip().ok, true)
  assert.equal(w.current().id, 'consent')
  assert.equal(w.answers.accessible, undefined)
})

test('answers outside the options and unknown steps are ignored', () => {
  const w = createWizard(FIXTURE_STEPS)
  assert.equal(w.answer('sleep', 'never-an-option'), false)
  assert.equal(w.answer('nope', 'x'), false)
  assert.deepEqual(w.answers, {})
  assert.equal(w.answer('tidy', 4), true)
  assert.equal(w.answers.tidy, '4')
})

test('Back, Next and Edit keep answers; Back stops at the first step; unknown targets are ignored', () => {
  const w = createWizard(FIXTURE_STEPS)
  w.answer('sleep', 'mid'); w.next(); w.answer('tidy', '5'); w.next()
  assert.equal(w.back(), 1); assert.equal(w.answers.tidy, '5')
  w.back(); w.back(); assert.equal(w.index, 0)
  w.goTo('consent'); assert.equal(w.current().id, 'consent')
  w.goTo(99); w.goTo('nope'); assert.equal(w.current().id, 'consent')
})

test('steps in a group must differ', () => {
  const w = createWizard(FIXTURE_STEPS); fill(w)
  w.answer('choice2', 'Litchfield Towers'); w.goTo('choice2')
  assert.deepEqual(w.next(), { ok: false, error: 'distinct' })
  w.answer('choice2', 'Oakland Hall'); assert.equal(w.next().ok, true)
})

test('Review lists every answer in order and Submit sends exactly those answers, only from Review', () => {
  const w = createWizard(FIXTURE_STEPS)
  w.answer('sleep', 'early'); w.answer('accessible', 'yes')
  const rows = w.review()
  assert.deepEqual(rows.map((r) => r.id), FIXTURE_STEPS.map((s) => s.id))
  assert.equal(rows.find((r) => r.id === 'accessible').value, 'yes')
  assert.equal(w.submit().error, 'not-review')
  w.goTo(w.total - 1); assert.ok(w.isReview())
  assert.equal(w.submit().error, 'missing')
  fill(w)
  const result = w.submit()
  assert.equal(result.ok, true)
  const reviewed = Object.fromEntries(w.review().filter((r) => r.value !== undefined).map((r) => [r.id, r.value]))
  assert.deepEqual(result.answers, reviewed)
  assert.deepEqual(result.answers, { ...FIXTURE_ANSWERS, accessible: 'yes' })
  assert.equal(w.submitted, true)
})

test('Save and finish later keeps answers and place in memory only', () => {
  const w = createWizard(FIXTURE_STEPS); fill(w)
  w.goTo('tidy'); w.saveForLater()
  assert.equal(w.saved, true); assert.equal(w.answers.sleep, 'early'); assert.equal(w.current().id, 'tidy')
  w.resume(); assert.equal(w.saved, false)
})

test('a step page shows progress, required marker, big option buttons and Back, Next, Help me choose', () => {
  const w = createWizard(FIXTURE_STEPS); w.answer('sleep', 'mid')
  const page = render(w, { heading: 'Housing preferences' })
  assert.match(page, /Step 1 of 7/)
  assert.match(page, /role="progressbar"[^>]*aria-valuenow="1"/)
  assert.match(page, /Required/)
  assert.match(page, /When do you usually sleep\?/)
  assert.equal((page.match(/data-action="wz-pick"/g) ?? []).length, 3)
  assert.match(page, /aria-pressed="true"[^>]*>Around midnight/)
  assert.match(page, /This is a request, not a room assignment/)
  for (const action of ['wz-back', 'wz-next', 'wz-help', 'wz-later']) assert.match(page, new RegExp(`data-action="${action}"`))
  assert.doesNotMatch(page, /data-action="wz-skip"/)
  assert.match(page, /data-action="wz-back" disabled/)
})

test('an optional step offers Skip; a step without help text offers no Help me choose', () => {
  const w = createWizard(FIXTURE_STEPS); w.goTo('accessible')
  const page = render(w)
  assert.match(page, /Optional/); assert.match(page, /data-action="wz-skip"/); assert.doesNotMatch(page, /wz-help"/)
})

test('the Review page lists each answer with an Edit link and flags what is missing', () => {
  const w = createWizard(FIXTURE_STEPS); w.answer('sleep', 'early'); w.goTo(w.total - 1)
  const page = render(w, { error: 'missing' })
  assert.equal((page.match(/data-action="wz-edit"/g) ?? []).length, 6)
  assert.match(page, /data-action="wz-edit" data-id="tidy" aria-label="Edit: Tidiness"/)
  assert.match(page, /Early, before 10 PM/)
  assert.match(page, /Not answered/)
  assert.match(page, /ds-wizard__needed/)
  assert.match(page, /role="alert">Some required answers are missing/)
  assert.match(page, /data-action="wz-submit"/)
})

test('es-US text is used for the chrome and the caller text', () => {
  const w = createWizard(FIXTURE_STEPS)
  const page = render(w, { locale: 'es-US' })
  assert.match(page, /Paso 1 de 7/); assert.match(page, /¿Cuándo suele dormir\?/); assert.match(page, /Siguiente/); assert.match(page, /Obligatorio/); assert.match(page, /Guardar y terminar después/)
  assert.deepEqual(Object.keys(WIZARD_MESSAGES['es-US']).sort(), Object.keys(WIZARD_MESSAGES['en-US']).sort())
})

test('help is shown only when the caller supplies it, and is escaped by the caller (html), not invented here', () => {
  const w = createWizard(FIXTURE_STEPS)
  assert.doesNotMatch(render(w), /ds-wizard__help"/)
  assert.match(render(w, { help: 'Pick the time you sleep on class days.' }), /ds-wizard__help"[^]*Pick the time/)
})

test('caller text is escaped', () => {
  const w = createWizard([{ id: 'a', kind: 'choice', required: true, question: '<img src=x onerror=alert(1)>', label: 'L', options: [{ value: 'x', label: '<b>bold</b>' }] }])
  const page = render(w, { heading: '<script>x</script>' })
  assert.doesNotMatch(page, /<img|<b>|<script>/)
  assert.match(page, /&lt;img/)
})

test('residence-style options already chosen in the group point at the error text', () => {
  const w = createWizard(FIXTURE_STEPS); fill(w); w.goTo('choice2')
  assert.match(render(w, { error: 'distinct' }), /aria-describedby="wz-error"[^>]*>Litchfield Towers/)
})

test('the sent page is shown when the wizard is submitted and a body is given', () => {
  const w = createWizard(FIXTURE_STEPS); fill(w); w.goTo(w.total - 1); w.submit()
  assert.match(render(w, { doneBody: '<h2 id="wz-title">Sent</h2>' }), /Sent/)
})
