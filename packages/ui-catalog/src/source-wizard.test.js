import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { catalogManagerModule, registrarCatalogModule } from './index.js'
import { SOURCE_REVIEW_MESSAGES } from './source-review-copy.js'
import { argsFromAnswers, sourceSteps, submitSourceWizard } from './source-wizard.js'
import { wizardInfoFor } from './source-review-view.js'

// Step 8.2.33: the source-review decision form as a wizard. These tests drive the real click bindings and compare what is
// decided and recorded with what the old form's controls submitted.

const clock = () => new Date('2026-10-18T14:00:00Z')
const open = (preferences) => { const store = createHost({ modules: [catalogManagerModule, registrarCatalogModule], clock, ...(preferences ? { preferences } : {}) }); store.navigate('source-review'); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)
const ONE = 'one:CONF-1', BULK = 'bulk:credits|1'
const wizardHtml = (store, key = ONE) => new RegExp(`<div class="stack" data-source-wizard="${key.replace('|', '\\|')}"[\\s\\S]*?</section></div>`).exec(page(store))?.[0] ?? ''
const stepOf = (store, key = ONE) => /data-wizard-step="([^"]+)"/.exec(wizardHtml(store, key))?.[1]
let typed = null
const click = (store, action, data = {}, key = ONE) => store.meta.bindings.click[action](store, {
  dataset: { action, key, ...data },
  closest: () => ({ dataset: { sourceWizard: key }, querySelector: () => (typed ? { dataset: { wizardInput: typed.id }, value: typed.value } : null) }),
}, { focusAfter() {}, focusMain() {} })
const wz = (store, name, data, key) => click(store, `source-wz-${name}`, data, key)
const start = (store, key = ONE) => click(store, 'source-wizard-start', {}, key)
const typeNext = (store, value, key) => { typed = { id: stepOf(store, key), value }; const result = wz(store, 'next', {}, key); typed = null; return result }
const REGISTRAR = 'approve:Registrar import'

// A frozen copy of the old form's submit binding: it read the form's controls and called decideConflicts with these arguments.
const oldBinding = (store, data) => store.decideConflicts(data.getAll('conflict').map(String), String(data.get('choice') ?? ''), String(data.get('reason') ?? ''), data.get('confirm') === 'yes')
const formData = (ids, choice, reason, confirm) => ({ getAll: () => ids, get: (name) => ({ choice, reason, confirm: confirm ? 'yes' : null })[name] ?? null })
const records = (store) => ({ decisions: store.getState().sourceDecisions.map(({ at, ...rest }) => rest), ledger: store.getState().ledger.map((item) => item.action) })

test('the decision is a wizard: a start card, then choice, reason, confirmation, Review and Submit; no old form is left', () => {
  const store = open()
  const before = page(store).slice(page(store).indexOf('data-source-review'))
  assert.doesNotMatch(before, /data-form="source-decision"|type="checkbox"|<textarea|type="radio"/)
  assert.match(before, /data-action="source-wizard-start" data-key="one:CONF-1">Decide this conflict</)
  assert.doesNotMatch(before, /Three short questions/, 'the intro moved to the page explanation (8.2.41)')
  start(store)
  assert.equal(stepOf(store), 'choice')
  const first = wizardHtml(store)
  assert.match(first, /Step 1 of 4/); assert.match(first, /role="progressbar"/)
  assert.match(first, /Approve the Registrar value \(3\)/); assert.match(first, /Approve the Department value \(4\)/); assert.match(first, /Send back to the department/)
  assert.match(first, /data-action="source-wz-later">Save and finish later</)
  assert.doesNotMatch(first, /data-action="wz-/, 'the buttons are namespaced')
  assert.doesNotMatch(first, /aria-pressed="true"/, 'the old form had no default choice')
})

test('a required question and the confirmation cannot be passed with Next or Skip', () => {
  const store = open(); start(store)
  wz(store, 'next'); assert.equal(stepOf(store), 'choice'); assert.match(wizardHtml(store), /Answer this question to continue\./)
  assert.doesNotMatch(wizardHtml(store), /data-action="source-wz-skip"/, 'a required question has no Skip')
  wz(store, 'pick', { value: REGISTRAR }); wz(store, 'next')
  assert.equal(stepOf(store), 'reason')
  assert.match(wizardHtml(store), /value="Approved the Registrar value \(3\) for NPHS1520/, 'the reason starts on the suggested words, as the old reason box did')
  typeNext(store, 'no')
  assert.equal(stepOf(store), 'reason', 'under 3 characters stops here, as the action requires')
  typeNext(store, 'Matches the record we hold')
  assert.equal(stepOf(store), 'confirm')
  wz(store, 'next'); assert.equal(stepOf(store), 'confirm', 'Next cannot pass the confirmation')
  assert.doesNotMatch(wizardHtml(store), /data-action="source-wz-skip"/, 'the confirmation has no Skip')
  assert.match(wizardHtml(store), /I confirm this decision\. It is recorded with my name and my reason\./)
  assert.equal(store.getState().sourceDecisions.length, 0)
  wz(store, 'pick', { value: 'yes' }); wz(store, 'next')
  assert.equal(stepOf(store), 'review')
  assert.match(wizardHtml(store), /Review your answers/); assert.match(wizardHtml(store), /Matches the record we hold/)
  assert.match(wizardHtml(store), /Submitting records this decision with your name and your reason\. The assistant decides nothing\./)
  assert.equal(store.getState().sourceDecisions.length, 0, 'nothing is recorded before Submit')
})

test('Submit needs the confirmation: an unconfirmed draft cannot be submitted, even from a stored Review state', () => {
  const store = open(); start(store)
  wz(store, 'pick', { value: 'send-back' }); wz(store, 'next'); wz(store, 'next')
  assert.equal(stepOf(store), 'confirm')
  assert.equal(wz(store, 'submit').ok, false, 'Submit from a step that is not Review does nothing')
  assert.equal(store.getState().sourceDecisions.length, 0)
  const info = wizardInfoFor(store.getState(), ONE)
  const stored = { open: true, step: 'review', answers: { choice: 'send-back', reason: 'Please confirm the credits' } }
  const refused = submitSourceWizard('en-US', info, stored)
  assert.equal(refused.ok, false); assert.equal(refused.wizard.error, 'missing')
  assert.equal(submitSourceWizard('en-US', info, { ...stored, answers: { ...stored.answers, confirm: 'yes' } }).ok, true)
})

for (const [label, choice, reason] of [['approve the registrar value', REGISTRAR, 'Matches the record we hold'], ['approve the department value', 'approve:Department submission', 'The department confirmed it in writing'], ['send back', 'send-back', 'Please confirm the credits']]) {
  test(`the single decision equals the old form's: ${label}`, () => {
    const store = open(); start(store)
    wz(store, 'pick', { value: choice }); wz(store, 'next')
    typeNext(store, reason)
    wz(store, 'pick', { value: 'yes' }); wz(store, 'next')
    const sent = wz(store, 'submit')
    const oldStore = open()
    const oldSent = oldBinding(oldStore, formData(['CONF-1'], choice, reason, true))
    assert.deepEqual(sent, oldSent)
    assert.deepEqual(records(store), records(oldStore), 'the decision record and the audit entries are the old form’s')
    assert.equal(verifyLedger(store.getState().ledger).ok, true)
    assert.deepEqual(store.getState().sourceWizards, {}, 'a decided conflict clears its draft')
    assert.match(page(store), /1 decided\./)
  })
}

test('the untouched suggested reason is submitted as the old form submitted it', () => {
  const store = open(); start(store)
  wz(store, 'pick', { value: REGISTRAR }); wz(store, 'next'); wz(store, 'next')
  wz(store, 'pick', { value: 'yes' }); wz(store, 'next')
  const suggestion = wizardInfoFor(store.getState(), ONE).defaultReason
  assert.equal(wz(store, 'submit').ok, true)
  const oldStore = open()
  oldBinding(oldStore, formData(['CONF-1'], REGISTRAR, suggestion, true))
  assert.deepEqual(records(store), records(oldStore))
  assert.match(suggestion, /^Approved the Registrar value \(3\) for NPHS1520 /)
})

test('the bulk decision equals the old bulk form’s, one record per conflict', () => {
  const store = open(); start(store, BULK)
  assert.equal(stepOf(store, BULK), 'choice')
  assert.match(wizardHtml(store, BULK), /Approve the Registrar value for each/); assert.match(wizardHtml(store, BULK), /Send each back to the department/)
  wz(store, 'pick', { value: REGISTRAR }, BULK); wz(store, 'next', {}, BULK)
  assert.equal(stepOf(store, BULK), 'reason')
  assert.doesNotMatch(wizardHtml(store, BULK), /value="Approved/, 'the bulk reason box started empty')
  typeNext(store, 'Registrar import matches the program', BULK)
  wz(store, 'next', {}, BULK); assert.equal(stepOf(store, BULK), 'confirm')
  assert.match(wizardHtml(store, BULK), /I confirm this applies to every conflict listed\./)
  wz(store, 'pick', { value: 'yes' }, BULK); wz(store, 'next', {}, BULK)
  assert.match(wizardHtml(store, BULK), /data-action="source-wz-submit">Record 3 decisions</)
  const sent = wz(store, 'submit', {}, BULK)
  const oldStore = open()
  const oldSent = oldBinding(oldStore, formData(['CONF-1', 'CONF-2', 'CONF-3'], REGISTRAR, 'Registrar import matches the program', true))
  assert.deepEqual(sent, oldSent); assert.deepEqual(sent, { ok: true, decided: 3 })
  assert.deepEqual(records(store), records(oldStore))
  assert.match(page(store), /None waiting\./)
})

test('the arguments for the unchanged action are the old controls’ values', () => {
  assert.deepEqual(argsFromAnswers(['CONF-1'], { choice: 'send-back', reason: 'r', confirm: 'yes' }), [['CONF-1'], 'send-back', 'r', true])
  assert.deepEqual(argsFromAnswers(['CONF-1'], { choice: 'send-back', reason: 'r' }), [['CONF-1'], 'send-back', 'r', false])
  const info = wizardInfoFor(open().getState(), ONE)
  assert.deepEqual(sourceSteps('en-US', info).map((step) => [step.id, step.kind, step.required]), [['choice', 'choice', true], ['reason', 'text', true], ['confirm', 'check', true]])
  assert.equal(wizardInfoFor(open().getState(), 'one:nope'), null)
  assert.equal(wizardInfoFor(open().getState(), 'bulk:credits|9'), null)
})

test('Save and finish later keeps the answers in memory per conflict; a role change clears them', () => {
  const store = open(); start(store)
  wz(store, 'pick', { value: REGISTRAR }); wz(store, 'later')
  assert.match(page(store), /data-source-draft-kept/); assert.match(page(store), /Continue your decision/)
  start(store)
  assert.equal(stepOf(store), 'choice'); assert.match(wizardHtml(store), /aria-pressed="true"[^>]*>Approve the Registrar value/)
  store.setRole('registrar'); store.setRole('catalog-manager')
  assert.deepEqual(store.getState().sourceWizards, {}, 'a draft does not outlive the role')
})

test('Help me choose explains the question and picks nothing (G-037)', () => {
  const store = open(); start(store)
  const before = JSON.stringify(store.getState().sourceWizards[ONE].answers)
  wz(store, 'help')
  assert.match(wizardHtml(store), /Approving a value makes the draft release use it/)
  assert.equal(JSON.stringify(store.getState().sourceWizards[ONE].answers), before)
  assert.equal(store.getState().sourceDecisions.length, 0)
  wz(store, 'help-close'); assert.doesNotMatch(wizardHtml(store), /ds-wizard__help-body/)
})

test('Spanish: the questions, buttons, Review and help are in es-US, and the decision is the same', () => {
  const store = open({ language: 'es-US', locale: 'es-US', dir: 'ltr' }); start(store)
  const first = wizardHtml(store)
  assert.match(first, /¿Qué valor aprueba, o lo devuelve\?/); assert.match(first, /Paso 1 de/); assert.match(first, /Aprobar el Valor del registrador \(3\)/)
  assert.doesNotMatch(first, /Which value|Step 1 of/)
  wz(store, 'help'); assert.match(wizardHtml(store), /Aprobar un valor hace que el borrador lo use/)
  wz(store, 'help-close'); wz(store, 'pick', { value: 'send-back' }); wz(store, 'next')
  typeNext(store, 'Confirme los créditos por escrito')
  assert.match(wizardHtml(store), /Confirmo esta decisión/)
  wz(store, 'pick', { value: 'yes' }); wz(store, 'next')
  assert.match(wizardHtml(store), /Revise sus respuestas/); assert.match(wizardHtml(store), /Registrar decisión/); assert.match(wizardHtml(store), /Editar/)
  assert.equal(wz(store, 'submit').ok, true)
  assert.equal(store.getState().sourceDecisions[0].reason, 'Confirme los créditos por escrito')
  assert.doesNotMatch(page(store), /\{|\[object|undefined|[ >]wz\.[a-z]/)
})

test('only the catalog manager has a wizard, and a registrar cannot drive it', () => {
  const store = open(); store.setRole('registrar')
  assert.doesNotMatch(page(store), /data-source-wizard/)
  assert.equal(store.sourceWizard({ key: ONE, type: 'start' }).ok, false)
  assert.deepEqual(store.getState().sourceWizards, {})
})

test('every wizard message exists in both languages, and the markup is logical CSS only', () => {
  const keys = (locale) => Object.keys(SOURCE_REVIEW_MESSAGES[locale]).filter((key) => key.startsWith('wz.')).sort()
  assert.ok(keys('en-US').length > 20)
  assert.deepEqual(keys('es-US'), keys('en-US'))
  const store = open(); start(store)
  assert.doesNotMatch(wizardHtml(store), /(margin|padding)-(left|right)|text-align:\s*(left|right)|width:\s*\d+px|#[0-9a-fA-F]{3,8}\b/)
})
