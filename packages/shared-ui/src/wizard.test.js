import test from 'node:test'
import assert from 'node:assert/strict'
import { createWizard, wizardView, WIZARD_MESSAGES, WIZARD_KINDS } from './wizard.js'
import { html, toHtml } from './html.js'
import * as shared from './index.js'
import { FIXTURE_STEPS, FIXTURE_ANSWERS } from './wizard-fixture.js'

const fill = (w) => { for (const [id, v] of Object.entries(FIXTURE_ANSWERS)) w.answer(id, v) }
const render = (w, extra = {}) => toHtml(wizardView({ wizard: w, ...extra }))

test('shared-ui exports the wizard', () => {
  for (const name of ['createWizard', 'wizardView', 'WIZARD_MESSAGES']) assert.equal(typeof shared[name], name === 'WIZARD_MESSAGES' ? 'object' : 'function')
  assert.deepEqual([...WIZARD_KINDS], ['choice', 'scale', 'check', 'text', 'multi'])
})

test('steps are validated when the wizard is made', () => {
  assert.throws(() => createWizard([]), TypeError)
  assert.throws(() => createWizard([{ id: 'a', kind: 'slider', options: [{ value: 'x' }] }]), /unknown kind/)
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

const TEXT_STEPS = [
  { id: 'name', kind: 'text', required: true, label: 'Name', question: 'What name do you use?', hint: 'Leave blank to use your legal name.', maxLength: 10, autocomplete: 'nickname' },
  { id: 'sets', kind: 'multi', required: false, label: 'Sets', question: 'Which do you use?', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }, { value: 'c', label: 'C' }] },
]

test('a text step takes trimmed words, needs no options, honours maxLength and the required rule', () => {
  const w = createWizard(TEXT_STEPS)
  assert.deepEqual(w.next(), { ok: false, error: 'required' })
  assert.equal(w.answer('name', '   '), true)
  assert.equal(w.answers.name, undefined)
  assert.equal(w.answer('name', 'x'.repeat(11)), false)
  assert.equal(w.answer('name', '  Zoe  '), true)
  assert.equal(w.answers.name, 'Zoe')
  assert.equal(w.next().ok, true)
  assert.equal(w.answer('name', ''), true)
  assert.equal(w.answers.name, undefined)
})

test('a multi step keeps the chosen options in option order; toggle adds and removes; other values are refused', () => {
  const w = createWizard(TEXT_STEPS)
  assert.equal(w.toggle('sets', 'c'), true); assert.equal(w.toggle('sets', 'a'), true)
  assert.equal(w.answers.sets, 'a,c'); assert.deepEqual(w.values('sets'), ['a', 'c'])
  assert.equal(w.toggle('sets', 'z'), false); assert.equal(w.toggle('name', 'a'), false)
  assert.equal(w.toggle('sets', 'a'), true); assert.equal(w.answers.sets, 'c')
  assert.equal(w.answer('sets', 'a,z'), false); assert.equal(w.answers.sets, 'c')
  assert.equal(w.answer('sets', ['b', 'a']), true); assert.equal(w.answers.sets, 'a,b')
  assert.equal(w.toggle('sets', 'a'), true); assert.equal(w.toggle('sets', 'b'), true); assert.equal(w.answers.sets, undefined)
})

test('a text step renders a labelled escaped input with its hint; a multi step renders pressed option buttons', () => {
  const w = createWizard(TEXT_STEPS)
  w.answer('name', '<b>Zoe</b>')
  const page = render(w)
  assert.match(page, /<input class="ds-wizard__input" type="text" id="wz-input" name="name" data-wizard-input="name" value="&lt;b&gt;Zoe&lt;\/b&gt;" maxlength="10" autocomplete="nickname" aria-labelledby="wz-title"/)
  assert.doesNotMatch(page, /<b>Zoe/)
  assert.match(page, /id="wz-hint"[^>]*>Leave blank/); assert.match(page, /aria-describedby="wz-hint wz-error"/)
  assert.doesNotMatch(page, /data-action="wz-pick"/)
  w.goTo('sets'); w.toggle('sets', 'b')
  const multi = render(w)
  assert.match(multi, /data-value="a" aria-pressed="false"/); assert.match(multi, /data-value="b" aria-pressed="true"/)
})

test('Review shows typed text and the chosen labels, and a review note above Submit', () => {
  const w = createWizard(TEXT_STEPS)
  w.answer('name', 'Zoe'); w.toggle('sets', 'a'); w.toggle('sets', 'c'); w.goTo(2)
  const page = render(w, { reviewNote: html`<p>Shared with: you</p>` })
  assert.match(page, /<dt>Name<\/dt><dd>Zoe/); assert.match(page, /<dt>Sets<\/dt><dd>A, C/)
  assert.match(page, /data-wizard-review-note[^>]*><p>Shared with: you<\/p>/)
  assert.ok(page.indexOf('data-wizard-review-note') < page.indexOf('data-action="wz-submit"'))
  assert.deepEqual(w.submit().answers, { name: 'Zoe', sets: 'a,c' })
  assert.doesNotMatch(render(w, {}), /data-wizard-review-note/)
})

test('each page names its step so a caller and a test can tell where the wizard is', () => {
  const w = createWizard(TEXT_STEPS)
  assert.match(render(w), /<section class="ds-wizard" data-wizard data-wizard-step="name"/)
  w.goTo(2)
  assert.match(render(w), /data-wizard-step="review"/)
})

test('a namespace prefixes every click action the view emits; without one the old wz-* names stay (step 8.2.58)', () => {
  const steps = [{ id: 'a', kind: 'choice', required: false, label: 'A', question: 'A?', help: 'h', options: [{ value: 'x', label: 'X' }] }]
  const plain = createWizard(steps)
  assert.equal(plain.namespace, '')
  const old = render(plain, { help: 'Because.', heading: 'H' })
  for (const name of ['wz-pick', 'wz-next', 'wz-back', 'wz-skip', 'wz-later', 'wz-help', 'wz-help-close']) assert.match(old, new RegExp(`data-action="${name}"`))
  const named = createWizard(steps, { namespace: 'alpha' })
  const page = render(named, { help: 'Because.', heading: 'H' })
  for (const name of ['pick', 'next', 'back', 'skip', 'later', 'help', 'help-close']) assert.match(page, new RegExp(`data-action="alpha-wz-${name}"`))
  assert.doesNotMatch(page, /data-action="wz-/)
  named.answer('a', 'x'); named.goTo(1)
  const review = render(named, { previewLabel: 'Check' })
  for (const name of ['edit', 'back', 'preview', 'submit']) assert.match(review, new RegExp(`data-action="alpha-wz-${name}"`))
  assert.match(render(plain, { namespace: 'beta' }), /data-action="beta-wz-next"/, 'the view can take the namespace itself')
  assert.deepEqual([...shared.wizardActions('alpha')], ['pick', 'next', 'back', 'skip', 'later', 'help', 'help-close', 'edit', 'submit'].map((name) => `alpha-wz-${name}`))
  assert.deepEqual([...shared.wizardActions()].slice(0, 2), ['wz-pick', 'wz-next'])
  assert.equal(shared.wizardActionType('alpha-wz-help-close', 'alpha'), 'help-close')
  assert.equal(shared.wizardActionType('beta-wz-next', 'alpha'), '')
  assert.equal(shared.wizardActionType('wz-next'), 'next')
  assert.throws(() => createWizard(steps, { namespace: 'Bad Name' }), TypeError)
})

test('form settings: a separator for values with commas, verbatim multiline text, empty option lists, scroll and layout switches (step 8.2.58)', () => {
  const options = [{ value: 'Accounting, BSBA', label: 'Accounting, BSBA' }, { value: 'Art', label: 'Art' }, { value: 'Music', label: 'Music' }]
  assert.throws(() => createWizard([{ id: 'm', kind: 'multi', options }]), /separator/)
  const w = createWizard([
    { id: 'm', kind: 'multi', separator: '\u001f', conjunction: true, scroll: true, options, label: 'Majors', question: 'Which?', hint: 'Pick any.' },
    { id: 't', kind: 'text', verbatim: true, multiline: true, form: true, maxLength: 5, rows: 3, label: 'Note', question: 'Note?' },
    { id: 'c', kind: 'choice', required: true, label: 'Cohort', question: 'Cohort?', options: [], emptyNote: 'No cohort yet.' },
  ], { namespace: 'form' })
  assert.equal(w.toggle('m', 'Music'), true); assert.equal(w.toggle('m', 'Accounting, BSBA'), true)
  assert.deepEqual(w.values('m'), ['Accounting, BSBA', 'Music'], 'option order, commas kept')
  assert.equal(w.answer('t', '  abcdefgh '), true); assert.equal(w.answers.t, '  abc', 'verbatim keeps the spaces and cuts at the limit')
  assert.equal(w.answer('t', '   '), true); assert.equal(w.answers.t, '   ', 'blank text is still an answer')
  const first = render(w, { hintBelow: true, formKey: 'k1' })
  assert.match(first, /data-form-wizard="k1"/); assert.match(first, /tabindex="0" style="max-block-size:min\(24rem,60vh\)/); assert.match(first, /aria-pressed="true"[^>]*>Music/)
  assert.ok(first.indexOf('data-wizard-options') < first.indexOf('Pick any.'), 'the hint can sit under the field')
  assert.ok(render(w).indexOf('Pick any.') < render(w).indexOf('data-wizard-options'), 'and sits above it by default')
  w.goTo(1)
  const typed = render(w)
  assert.match(typed, /<div class="field field--grow"><textarea id="wz-input" name="t" data-wizard-input="t" dir="auto" rows="3" maxlength="5" aria-labelledby="wz-title" aria-label="Note\?"/)
  w.goTo(2)
  assert.match(render(w), /No cohort yet\./); assert.doesNotMatch(render(w), /data-wizard-options/)
  w.goTo(3)
  const review = render(w, { reviewNote: html`<p>Note</p>`, reviewNoteFirst: true })
  assert.match(review, /Accounting, BSBA and Music/, 'conjunction lists')
  assert.ok(review.indexOf('data-wizard-review-note') < review.indexOf('data-wizard-review>'), 'the note can come first')
  assert.match(review, /white-space:pre-wrap/)
})
