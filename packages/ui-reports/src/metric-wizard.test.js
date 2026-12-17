import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { dataStewardModule, institutionalResearchModule, metricProposalFromForm } from './index.js'
import { METRIC_DEFAULTS, metricSteps, proposalFromAnswers } from './metric-wizard.js'

// Step 8.2.30: the metric proposal form as a wizard. The questions and the proposal are the old form's; these tests drive the
// real click bindings and compare what is proposed with what the old form's fields proposed.

const clock = () => new Date('2026-10-18T14:00:00Z')
const standalone = (preferences) => createHost({ modules: [institutionalResearchModule, dataStewardModule], clock, ...(preferences ? { preferences } : {}) })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const wizardHtml = (store) => /<div class="stack" data-metric-wizard[\s\S]*?<\/section><\/div>/.exec(page(store))?.[0] ?? ''
const metricsHtml = (store) => /<section aria-labelledby="metrics-h">[\s\S]*?<\/main>/.exec(page(store))?.[0] ?? ''
const stepOf = (store) => /data-wizard-step="([^"]+)"/.exec(wizardHtml(store))?.[1]
let typed = null
const click = (store, action, data = {}) => store.meta.bindings.click[action](store, {
  dataset: { action, ...data },
  closest: () => ({ querySelector: () => (typed ? { dataset: { wizardInput: typed.id }, value: typed.value } : null) }),
}, { focusAfter() {}, focusMain() {} })
const wz = (store, name, data) => click(store, `metric-wz-${name}`, data)
const type = (store, value) => { typed = { id: stepOf(store), value }; return typed }
const typeNext = (store, value) => { type(store, value); const result = wz(store, 'next'); typed = null; return result }
const ready = (preferences) => { const store = standalone(preferences); store.navigate('metrics'); click(store, 'metric-wizard-start'); return store }

// The old form's field values for a metric, and the same answers given to the wizard.
const OLD = { id: 'housing.accessible_rooms', label: 'Accessible rooms', measure: 'count', table: 'housingRooms', 'where-field': 'accessible', 'where-op': 'eq', 'where-value': 'true', synonyms: 'accessible rooms, ADA rooms', rationale: 'Housing wants to see how many accessible rooms are free.' }
const OLD_DIMENSIONS = ['room_type']
const answerAll = (store) => {
  typeNext(store, OLD.id); typeNext(store, OLD.label)
  wz(store, 'pick', { value: 'count' }); wz(store, 'next')
  wz(store, 'pick', { value: OLD.table }); wz(store, 'next')
  typeNext(store, OLD['where-field'])
  assert.equal(stepOf(store), 'where-op', 'a named field asks for the test')
  wz(store, 'pick', { value: 'eq' }); wz(store, 'next')
  typeNext(store, OLD['where-value'])
  for (const id of OLD_DIMENSIONS) wz(store, 'pick', { value: id })
  wz(store, 'next')
  typeNext(store, OLD.synonyms); typeNext(store, OLD.rationale)
}

test('the form is a wizard: a start card, progress, one question per step, Back, Skip and a Review step', () => {
  const store = standalone(); store.navigate('metrics')
  assert.match(page(store), /Propose a metric/)
  assert.match(page(store), /data-action="metric-wizard-start"[^>]*>Start a proposal</)
  assert.doesNotMatch(metricsHtml(store), /data-form="metric-propose"|<select|type="checkbox"/)
  click(store, 'metric-wizard-start')
  const first = wizardHtml(store)
  assert.equal(stepOf(store), 'id')
  assert.match(first, /Step 1 of \d+/); assert.match(first, /role="progressbar"/)
  assert.match(first, /What is the metric id\?/)
  assert.match(first, /data-action="metric-wz-later">Save and finish later</)
  assert.doesNotMatch(first, /data-action="wz-/, 'the buttons are namespaced')
  assert.match(page(store), /What a metric can read/)
})

test('a required question cannot be passed with Next, and only an optional one can be skipped', () => {
  const store = ready()
  wz(store, 'next')
  assert.equal(stepOf(store), 'id'); assert.match(wizardHtml(store), /Answer this question to continue\./)
  wz(store, 'skip')
  assert.equal(stepOf(store), 'id', 'a required question has no Skip')
  assert.doesNotMatch(wizardHtml(store), /data-action="metric-wz-skip"/)
  typeNext(store, 'a.b'); typeNext(store, 'L')
  assert.equal(stepOf(store), 'measure')
  assert.match(wizardHtml(store), /Count rows/); assert.match(wizardHtml(store), /aria-pressed="true"[^>]*>Count rows</, 'the old form’s default is chosen')
  wz(store, 'next'); wz(store, 'next')
  assert.equal(stepOf(store), 'where-field')
  assert.match(wizardHtml(store), /data-action="metric-wz-skip">Skip for now</)
  wz(store, 'skip')
  assert.equal(stepOf(store), 'dimensions')
  wz(store, 'back'); assert.equal(stepOf(store), 'where-field')
})

test('the proposal sent equals what the old form’s fields proposed, and waits for a data steward', () => {
  const store = ready()
  answerAll(store)
  assert.equal(stepOf(store), 'review')
  const review = wizardHtml(store)
  assert.match(review, /Review your answers/); assert.match(review, /housing\.accessible_rooms/); assert.match(review, /Room type/)
  assert.match(review, /data-action="metric-wz-submit">Send to the data steward</)
  assert.match(review, /you cannot approve your own/)
  const sent = wz(store, 'submit')
  assert.equal(sent.ok, true)
  const oldStore = standalone()
  const oldSent = oldStore.proposeMetric(metricProposalFromForm((name) => OLD[name], (name) => (name === 'dimensions' ? OLD_DIMENSIONS : [])))
  assert.equal(oldSent.ok, true)
  const record = (host) => host.getState().metricRegistry.proposals[0]
  assert.deepEqual(record(store).proposal, record(oldStore).proposal)
  assert.equal(record(store).state, 'pending')
  const request = (host, result) => { const { id, createdAt, ...rest } = host.getState().proposals.find((item) => item.id === result.proposalId); return rest }
  assert.deepEqual(request(store, sent), request(oldStore, oldSent))
  assert.equal(store.getState().metricWizard, null, 'a sent proposal clears the draft')
  assert.match(page(store), /Awaiting the data steward/)
})

test('the answers read through the old form’s own function, with its defaults', () => {
  const answers = { ...METRIC_DEFAULTS, id: 'a.b', label: 'L', rationale: 'Because.', dimensions: 'term,status' }
  assert.deepEqual(proposalFromAnswers(answers), metricProposalFromForm((name) => ({ measure: 'count', table: METRIC_DEFAULTS.table, id: 'a.b', label: 'L', rationale: 'Because.' })[name], (name) => (name === 'dimensions' ? ['term', 'status'] : [])))
  assert.deepEqual(proposalFromAnswers(answers).source.where, [])
})

test('the number field is asked only to add up, and the rate’s condition only for a rate', () => {
  const ids = (answers) => metricSteps('en-US', answers).map((step) => step.id)
  assert.deepEqual(ids({ measure: 'count' }), ['id', 'label', 'measure', 'table', 'where-field', 'dimensions', 'synonyms', 'rationale'])
  assert.ok(ids({ measure: 'sum' }).includes('valueField')); assert.ok(!ids({ measure: 'sum' }).includes('numerator-field'))
  assert.ok(ids({ measure: 'ratio' }).includes('numerator-field')); assert.ok(!ids({ measure: 'ratio' }).includes('valueField'))
  assert.ok(ids({ measure: 'ratio', 'numerator-field': 'status' }).includes('numerator-value'))
  const store = ready()
  typeNext(store, 'safety.open_share'); typeNext(store, 'L')
  wz(store, 'pick', { value: 'ratio' }); wz(store, 'next'); wz(store, 'next')
  typeNext(store, 'severity'); wz(store, 'next'); typeNext(store, 'high')
  assert.equal(stepOf(store), 'numerator-field')
  typeNext(store, 'status'); wz(store, 'next'); typeNext(store, 'open')
  wz(store, 'pick', { value: 'status' }); wz(store, 'next'); typeNext(store, ''); typeNext(store, 'Open share.')
    const res = wz(store, 'submit'); assert.equal(res.ok, true, JSON.stringify([res, store.getState().metricWizard, store.getState().reportErrors]))
  const proposal = store.getState().metricRegistry.proposals[0].proposal
  assert.equal(proposal.measure, 'ratio')
  assert.deepEqual(proposal.source.numeratorWhere, [{ field: 'status', op: 'eq', values: ['open'] }])
})

test('a proposal the registry refuses keeps the draft on Review with the reason', () => {
  const store = ready()
  typeNext(store, 'a.b'); typeNext(store, 'L')
  wz(store, 'next'); wz(store, 'pick', { value: 'incidents' }); wz(store, 'next'); wz(store, 'skip')
  wz(store, 'next'); wz(store, 'skip'); typeNext(store, 'Because.')
  wz(store, 'pick', { value: 'eq' })
  const refused = wz(store, 'submit')
  assert.equal(refused.ok, false)
  assert.ok(store.getState().metricWizard.answers.id, 'the draft is kept')
  assert.ok(store.getState().reportErrors.length > 0)
  assert.match(page(store), /Metric not allowed|role="alert"/)
})

test('Save and finish later keeps the answers in memory, and Continue resumes on the same step', () => {
  const store = ready()
  typeNext(store, 'a.b'); type(store, 'half'); wz(store, 'later'); typed = null
  assert.match(page(store), /data-metric-draft-kept/)
  assert.match(page(store), /Continue your proposal/)
  click(store, 'metric-wizard-start')
  assert.equal(stepOf(store), 'label')
  assert.equal(store.getState().metricWizard.answers.id, 'a.b')
  store.setRole('data-steward'); assert.equal(store.getState().metricWizard, null, 'a draft does not outlive the role')
})

test('Help me choose explains the question and picks nothing (G-037)', () => {
  const store = ready()
  const before = JSON.stringify(store.getState().metricWizard.answers)
  wz(store, 'help')
  assert.match(wizardHtml(store), /permanent name of the metric|permanent name in the catalog/)
  assert.equal(JSON.stringify(store.getState().metricWizard.answers), before)
  assert.equal(stepOf(store), 'id'); assert.equal(store.getState().metricWizard.step, 'id')
  wz(store, 'help-close'); assert.doesNotMatch(wizardHtml(store), /ds-wizard__help-body/)
})

test('Spanish: the questions, buttons, Review and help are in es-US, and the proposal is the same', () => {
  const store = ready({ language: 'es-US', locale: 'es-US', dir: 'ltr' })
  const first = wizardHtml(store)
  assert.match(first, /¿Cuál es el id de la métrica\?/); assert.match(first, /Paso 1 de/); assert.match(first, /Guardar y terminar después/)
  assert.doesNotMatch(first, /What is the metric id|Step 1 of/)
  wz(store, 'help'); assert.match(wizardHtml(store), /El id es el nombre permanente/)
  typeNext(store, 'safety.open_count'); typeNext(store, 'L')
  assert.match(wizardHtml(store), /Contar filas/)
  wz(store, 'help')
  answerSpanish(store)
})
const answerSpanish = (store) => {
  wz(store, 'help-close'); wz(store, 'next'); wz(store, 'next'); wz(store, 'skip')
  assert.equal(stepOf(store), 'dimensions'); assert.match(wizardHtml(store), /Periodo/); assert.match(wizardHtml(store), /Tipo de habitación/)
  wz(store, 'skip'); wz(store, 'skip'); typeNext(store, 'Porque sí.')
  assert.match(wizardHtml(store), /Revise sus respuestas/); assert.match(wizardHtml(store), /Enviar al administrador de datos/); assert.match(wizardHtml(store), /Editar/)
  assert.equal(wz(store, 'submit').ok, true)
  assert.equal(store.getState().metricRegistry.proposals[0].proposal.rationale, 'Porque sí.')
}

test('a data steward has no proposal wizard and cannot drive it', () => {
  const store = standalone(); store.setRole('data-steward'); store.navigate('metrics')
  assert.doesNotMatch(page(store), /data-metric-wizard/)
  assert.equal(store.metricWizard({ type: 'start' }).ok, false)
  assert.equal(store.getState().metricWizard, null)
})

test('the wizard markup is logical CSS and tokens only: no physical sides, no fixed widths', () => {
  const store = ready()
  assert.doesNotMatch(wizardHtml(store), /(margin|padding)-(left|right)|text-align:\s*(left|right)|width:\s*\d+px/)
})
