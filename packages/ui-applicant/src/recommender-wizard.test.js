import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { toHtml } from '@highered/shared-ui'
import { applicantModule } from './index.js'
import { draftRequest } from './copy.js'
import { PROGRAM, TERM } from '@highered/ui-lifecycle'
import { REC_STEPS, defaultLanguage, nextRecommender, renderRecommenderWizard, requestValues, submitRecommender } from './recommender-wizard.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const standalone = (preferences) => createHost({ modules: [applicantModule], clock, preferences })
const click = applicantModule.bindings.click
const submitOld = applicantModule.bindings.submit['recommender-request']
// A button inside the wizard, with the typed values the page holds when it is pressed.
const press = (fields = {}, data = {}) => ({ dataset: data, closest: () => ({ querySelector: (selector) => { const name = /name="(\w+)"/.exec(selector)?.[1]; return name in fields ? { value: fields[name] } : null } }) })
const ui = { focusAfter: () => {}, focusMain: () => {} }
const act = (store, action, fields, data) => click[action](store, press(fields, data), ui)
const view = (store) => toHtml(renderRecommenderWizard(store.getState(), store.getState().recommenderUi))
const oldForm = (values) => ({ elements: { namedItem: (name) => ({ value: values[name] }) } })
const walk = (store, { name = 'Ana Ruiz', email = 'ana@example.org', language, message } = {}) => {
  act(store, 'rec-next', { name, email })
  if (language) act(store, 'rec-pick', {}, { value: language })
  act(store, 'rec-next', {})
  if (message !== undefined) return act(store, 'rec-next', { message })
  return act(store, 'rec-next', {})
}

test('the request starts on its first step of four, asks who, and shows no Send request yet', () => {
  const store = standalone()
  const html = page(store)
  assert.match(html, /data-form="recommender-request"/)
  assert.match(html, /data-rec-step="who"/)
  assert.match(html, /Step 1 of 4/)
  assert.match(html, /role="progressbar"[^>]*aria-valuenow="1"/)
  assert.match(html, /Who will write your letter\?/)
  assert.match(html, /name="name"[^>]*required/)
  assert.match(html, /name="email" type="email"/)
  const wizard = html.slice(html.indexOf('data-recommender-wizard'), html.indexOf('</form>', html.indexOf('data-recommender-wizard')))
  assert.doesNotMatch(wizard, /rec-submit/)
  assert.doesNotMatch(wizard, /<select|type="checkbox"/)
  assert.match(html, /data-action="rec-back" disabled/)
  assert.deepEqual([...REC_STEPS], ['who', 'language', 'message', 'review'])
})
const page = (store) => renderAppHtml(store.getState(), store.meta)

test('Next cannot pass a missing name, a bad email or an empty message, and says which', () => {
  const store = standalone()
  act(store, 'rec-next', { name: '  ', email: 'ana@example.org' })
  assert.equal(store.getState().recommenderUi.step, 'who')
  assert.equal(store.getState().recommenderUi.error, 'name')
  assert.match(view(store), /Enter the recommender&#39;s name to continue\.|Enter the recommender's name to continue\./)
  assert.match(view(store), /name="name"[^>]*aria-invalid="true"/)
  act(store, 'rec-next', { name: 'Ana', email: 'ana-at-example' })
  assert.equal(store.getState().recommenderUi.error, 'email')
  act(store, 'rec-next', { name: 'Ana', email: 'ana@example.org' })
  assert.equal(store.getState().recommenderUi.step, 'language')
  act(store, 'rec-next', {})
  assert.equal(store.getState().recommenderUi.step, 'message')
  act(store, 'rec-next', { message: '   ' })
  assert.equal(store.getState().recommenderUi.step, 'message')
  assert.equal(store.getState().recommenderUi.error, 'message')
})

test('typed answers survive Back, Next and Edit, and the language follows the preference at the start', () => {
  const es = standalone({ language: 'es-US', locale: 'es-US' })
  assert.equal(defaultLanguage(es.getState()), 'es')
  assert.equal(defaultLanguage({ preferences: { language: 'fr' } }), 'en')
  const store = standalone()
  act(store, 'rec-next', { name: 'Ana', email: 'ana@example.org' })
  act(store, 'rec-back', {})
  assert.match(view(store), /value="Ana"/)
  assert.match(view(store), /value="ana@example.org"/)
  act(store, 'rec-pick', {}, { value: 'xx' })
  act(store, 'rec-next', { name: 'Ana', email: 'ana@example.org' })
  act(store, 'rec-pick', {}, { value: 'xx' })
  assert.match(view(store), /data-value="en" aria-pressed="true"/, 'an unknown language is ignored')
  act(store, 'rec-pick', {}, { value: 'es' })
  assert.match(view(store), /data-value="es" aria-pressed="true"/)
})

test('the message is drafted with the recommender\'s name and language, and a message the person typed is never replaced', () => {
  const store = standalone()
  walk(store, { language: 'es' })
  const state = store.getState()
  const draft = draftRequest({ language: 'es', name: 'Ana Ruiz', program: PROGRAM, term: TERM, applicant: state.applications.find((app) => app.isYou).name })
  assert.equal(state.recommenderUi.values.message, draft)
  assert.match(draft, /^Hola Ana Ruiz:/)
  act(store, 'rec-back', { message: 'My own words.' })
  act(store, 'rec-back', {})
  act(store, 'rec-pick', {}, { value: 'en' })
  act(store, 'rec-next', {})
  act(store, 'rec-next', { message: 'My own words.' })
  assert.equal(store.getState().recommenderUi.values.message, 'My own words.')
  assert.equal(store.getState().recommenderUi.step, 'review')
})

test('a draft nobody edited is drafted again when the language changes before Review', () => {
  const store = standalone()
  walk(store, { language: 'es' })
  act(store, 'rec-back', {})
  act(store, 'rec-back', {})
  act(store, 'rec-pick', {}, { value: 'en' })
  act(store, 'rec-next', {})
  assert.match(store.getState().recommenderUi.values.message, /^Hello Ana Ruiz,/)
})

test('Review shows exactly the four values that will be sent, escaped, with an Edit link for each answer', () => {
  const store = standalone()
  walk(store, { name: ' <b>Ana</b> "Q" ', email: ' ana@example.org ', language: 'es', message: '  Hola <script>x</script>\nGracias  ' })
  const html = view(store)
  assert.match(html, /data-rec-step="review"/)
  assert.match(html, /Review what will be sent/)
  assert.doesNotMatch(html, /<b>Ana<\/b>|<script>/)
  assert.match(html, /&lt;b&gt;Ana&lt;\/b&gt; &quot;Q&quot;|&lt;b&gt;Ana&lt;\/b&gt; &#34;Q&#34;/)
  assert.equal((html.match(/data-action="rec-edit"/g) || []).length, 4)
  assert.match(html, /data-action="rec-submit"/)
  assert.match(html, /does not contact anyone/)
  const sent = requestValues(store.getState().recommenderUi.values)
  assert.deepEqual(sent, { name: '<b>Ana</b> "Q"', email: 'ana@example.org', language: 'es', message: 'Hola <script>x</script>\nGracias' })
  act(store, 'rec-edit', {}, { id: 'message' })
  assert.equal(store.getState().recommenderUi.step, 'message')
  act(store, 'rec-edit', {}, { id: 'review' })
  assert.equal(store.getState().recommenderUi.step, 'message', 'Review is not an editable step')
})

test('nothing is sent until Send request on Review, and then the old form\'s exact values are sent once', () => {
  const store = standalone()
  const sent = []
  const spy = Object.assign(Object.create(store), { requestRecommendation: (values) => (sent.push(values), { ok: true }) })
  const values = { name: ' 李 ', email: ' a@b.cn ', language: 'en', message: ' Hi there ' }
  act(spy, 'rec-next', values)
  act(spy, 'rec-next', {})
  act(spy, 'rec-next', values)
  assert.equal(sent.length, 0, 'no step sends')
  assert.equal(store.getState().recommenderUi.step, 'review')
  const result = act(spy, 'rec-submit', values)
  assert.equal(result.ok, true)
  assert.equal(sent.length, 1)
  const old = []
  submitOld({ requestRecommendation: (v) => (old.push(v), { ok: true }) }, oldForm(values))
  assert.deepEqual(sent, old, 'the wizard sends what the old form sent for the same answers')
  assert.deepEqual(sent[0], { name: '李', email: 'a@b.cn', language: 'en', message: 'Hi there' })
  assert.equal(store.getState().recommenderUi.step, 'who', 'a sent request starts the wizard over')
})

test('with no server unit the wizard sends nothing and the answers stay for another try, as the old form returned NOT_AVAILABLE', () => {
  const store = standalone()
  const values = { name: 'Ana', email: 'ana@example.org', language: 'es', message: 'Hola' }
  walk(store, { ...values })
  act(store, 'rec-back', {})
  act(store, 'rec-next', { message: 'Hola' })
  const wizard = act(store, 'rec-submit', { ...values })
  assert.equal(wizard.code, 'NOT_AVAILABLE')
  assert.equal(submitOld(store, oldForm(values)).code, wizard.code)
  assert.equal(store.getState().recommenderUi.step, 'review')
  assert.equal(store.getState().recommenderUi.values.message, 'Hola')
})

test('Send request validates like the old form and returns the person to the step to fix', () => {
  const store = standalone()
  for (const bad of [{ name: '', email: 'x', message: 'm' }, { name: 'Ana', email: 'ana', message: 'm' }, { name: 'Ana', email: 'a@b.c', message: ' ' }]) {
    assert.equal(submitOld(store, oldForm({ ...bad, language: 'en' })).code, 'INVALID')
    const result = act(store, 'rec-submit', { ...bad, language: 'en' })
    assert.equal(result.code, 'INVALID')
  }
  assert.equal(store.getState().recommenderUi.step, 'message')
  assert.equal(store.getState().recommenderUi.error, 'message')
  const found = submitRecommender(store.getState(), null, { name: '', email: 'a@b.c', message: 'm' })
  assert.equal(found.ui.step, 'who')
})

test('Help me choose explains the question and never answers it or picks the person (G-037)', () => {
  const store = standalone()
  act(store, 'rec-help', {})
  const html = view(store)
  assert.match(html, /role="status"[^>]*>.*I cannot pick the person for you/s)
  assert.equal(store.getState().recommenderUi.step, 'who')
  assert.equal(store.getState().recommenderUi.values?.name ?? '', '')
  act(store, 'rec-help-close', {})
  assert.doesNotMatch(view(store), /ds-wizard__help"/)
  const next = nextRecommender(store.getState(), store.getState().recommenderUi, { type: 'help' })
  assert.deepEqual(next.values, store.getState().recommenderUi.values)
})

test('every step reads in Spanish with no English left, and the English words come from the same keys', () => {
  const store = standalone({ language: 'es-US', locale: 'es-US' })
  const html = view(store)
  assert.match(html, /Paso 1 de 4/)
  assert.match(html, /¿Quién escribirá su carta\?/)
  assert.match(html, /Ayúdeme a elegir/)
  act(store, 'rec-next', { name: 'Ana', email: 'ana@example.org' })
  assert.match(view(store), /¿En qué idioma debe estar la solicitud\?/)
  assert.match(view(store), /data-value="es" aria-pressed="true"/)
  act(store, 'rec-next', {})
  act(store, 'rec-next', {})
  const review = view(store)
  assert.match(review, /Revise lo que se enviará/)
  assert.match(review, /Enviar solicitud/)
  assert.match(review, /Paso 4 de 4/)
  assert.doesNotMatch(review, /Review what|Send request|Step \d/)
})

test('the file screen shows the wizard only while the recommendation is missing and the file can change', () => {
  const store = standalone()
  assert.match(page(store), /data-recommender-wizard/)
  store.uploadItem('recommendation')
  assert.doesNotMatch(page(store), /data-recommender-wizard/)
})

test('the wizard sets no colours or fixed sides of its own', () => {
  const html = view(standalone())
  assert.doesNotMatch(html, /#[0-9a-f]{3,8}\b|margin-left|margin-right|padding-left|padding-right|text-align:\s*(left|right)/i)
})
