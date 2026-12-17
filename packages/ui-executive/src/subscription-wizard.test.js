import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { executiveModule } from './index.js'
import { SUBSCRIPTION_MESSAGES } from './subscription-copy.js'
import { DEFAULT_ANSWERS, buildSubscriptionWizard, invalidValues, nextSubscriptionWizard, subscriptionSteps, submitSubscriptionWizard, valuesFromAnswers } from './subscription-wizard.js'

const response = (body, status = 200) => ({ status, json: async () => body })
const rig = (routes = {}, preferences) => {
  const calls = []
  const store = createHost({ modules: [executiveModule], preferences, platform: { url: 'https://college.example', fetchImpl: async (url, options = {}) => {
    const path = new URL(url).pathname, method = options.method || 'GET'
    calls.push({ path, method, body: options.body && JSON.parse(options.body) })
    if (path === '/v1/platform/auth/session') return response({ actor: { id: 'server-executive', roles: ['executive'] } })
    const body = routes[method + ' ' + path] ?? routes[path] ?? (path === '/v1/platform/proposals' ? { proposals: [] } : { data: { found: true, title: 'Server enrollment', columns: [], rows: [], asOf: '2026-12-05' } })
    return Array.isArray(body) ? response(body[1], body[0]) : response(body)
  } } })
  return { store, writes: () => calls.filter((call) => call.method !== 'GET') }
}
const page = (store) => renderAppHtml(store.getState(), store.meta)
const open = async (store) => { await store.ready; store.navigate('report-subscriptions'); await new Promise((resolve) => setTimeout(resolve, 0)) }
// What a button press gives the binding: the wizard's section, a typed value in its one input, and the data attributes of the button.
const press = async (store, action, { value, typed, id } = {}) => {
  const input = typed === undefined ? null : { dataset: { wizardInput: store.getState().viewState.subscriptionWizard?.step }, value: typed }
  const root = { querySelector: (selector) => (selector === '[data-wizard-input]' ? input : null) }
  return store.meta.bindings.click[action](store, { dataset: { action, value, id }, closest: () => root }, { focusAfter() {}, focusMain() {} })
}
const stepOf = (store) => store.getState().viewState.subscriptionWizard?.step
const walk = async (store, { reportId, operation, channel, rationale }) => {
  await press(store, 'subscription-wizard-start')
  await press(store, 'subscription-wz-next', { typed: reportId })
  if (operation) await press(store, 'subscription-wz-pick', { value: operation })
  await press(store, 'subscription-wz-next')
  if (channel) await press(store, 'subscription-wz-pick', { value: channel })
  await press(store, 'subscription-wz-next')
  await press(store, 'subscription-wz-next', { typed: rationale })
}
const values = { reportId: 'published-report', operation: 'unsubscribe', channel: 'email', rationale: 'Stop the weekly email.' }
const formOf = (fields) => ({ dataset: {}, elements: { namedItem: (name) => ({ value: fields[name] || '' }) } })

test('the wizard asks four questions, one per step, with option buttons for the change and the channel and a Review step', () => {
  const state = { preferences: { language: 'en-US' }, actor: { id: 'a' } }
  const steps = subscriptionSteps(state)
  assert.deepEqual(steps.map((step) => [step.id, step.kind, step.required]), [['reportId', 'text', true], ['operation', 'choice', true], ['channel', 'choice', true], ['rationale', 'text', true]])
  assert.deepEqual(steps[1].options.map((option) => option.value), ['subscribe', 'unsubscribe'])
  assert.deepEqual(steps[2].options.map((option) => option.value), ['inbox', 'email'])
  assert.equal(steps[0].maxLength, 100); assert.equal(steps[3].maxLength, 2000)
  const wizard = buildSubscriptionWizard(state, null)
  assert.equal(wizard.total, 5)
  assert.deepEqual(wizard.answers, DEFAULT_ANSWERS)
})

test('Next cannot pass a missing or malformed report reference or reason, and nothing is skipped', () => {
  const state = { preferences: { language: 'en-US' }, actor: { id: 'a' } }
  let kept = nextSubscriptionWizard(state, null, { type: 'start' })
  assert.equal(kept.step, 'reportId')
  kept = nextSubscriptionWizard(state, kept, { type: 'next', text: { id: 'reportId', value: '' } })
  assert.equal(kept.step, 'reportId'); assert.equal(kept.error, 'required'); assert.equal(kept.errorKey, null)
  kept = nextSubscriptionWizard(state, kept, { type: 'next', text: { id: 'reportId', value: '-bad id' } })
  assert.equal(kept.step, 'reportId'); assert.equal(kept.errorKey, 'errReport')
  kept = nextSubscriptionWizard(state, kept, { type: 'skip' })
  assert.equal(kept.step, 'reportId'); assert.equal(kept.error, 'required')
  kept = nextSubscriptionWizard(state, kept, { type: 'next', text: { id: 'reportId', value: 'good.report-1' } })
  assert.equal(kept.step, 'operation')
  kept = nextSubscriptionWizard(state, kept, { type: 'edit', id: 'rationale' })
  kept = nextSubscriptionWizard(state, kept, { type: 'next', text: { id: 'rationale', value: 'ab' } })
  assert.equal(kept.step, 'rationale'); assert.equal(kept.errorKey, 'errReason')
  const refused = submitSubscriptionWizard(state, { ...kept, step: 'review' })
  assert.equal(refused.ok, false); assert.equal(refused.wizard.step, 'rationale')
})

test('Help me choose explains and never answers: the kept answers are unchanged by it', () => {
  const state = { preferences: { language: 'en-US' }, actor: { id: 'a' } }
  let kept = nextSubscriptionWizard(state, null, { type: 'start' })
  kept = nextSubscriptionWizard(state, kept, { type: 'edit', id: 'operation' })
  const before = kept.answers
  kept = nextSubscriptionWizard(state, kept, { type: 'help' })
  assert.equal(kept.help, true); assert.deepEqual(kept.answers, before)
  assert.equal(nextSubscriptionWizard(state, kept, { type: 'help-close' }).help, false)
})

test('valuesFromAnswers matches what the old form read, and invalidValues is the old form check, for every combination', () => {
  // A frozen copy of the old form's reader and check (api.js before 8.2.31).
  const oldCheck = ({ reportId, operation, channel, rationale }) => !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,99}$/.test(reportId) || !['subscribe', 'unsubscribe'].includes(operation) || !['inbox', 'email'].includes(channel) || rationale.length < 3
  let count = 0
  for (const reportId of ['published-report', 'a', ' spaced ', '', '-x', 'x'.repeat(100), 'bad id']) for (const operation of ['subscribe', 'unsubscribe', undefined]) for (const channel of ['inbox', 'email', undefined]) for (const rationale of ['Follow it.', 'ab', '  abc  ', '']) {
    const answers = { reportId, rationale, ...(operation ? { operation } : {}), ...(channel ? { channel } : {}) }
    const fromForm = { reportId: reportId.trim(), operation: operation ?? 'subscribe', channel: channel ?? 'inbox', rationale: rationale.trim() }
    assert.deepEqual(valuesFromAnswers(answers), fromForm)
    assert.equal(invalidValues(valuesFromAnswers(answers)), oldCheck(fromForm)); count += 1
  }
  assert.equal(count, 7 * 3 * 3 * 4)
})

test('Submit from the wizard sends exactly the request the old form sent, once, and clears the draft', async () => {
  const old = rig({ 'POST /v1/reports/report-subscription': [202, { proposal: { id: 'p1', status: 'awaiting_approval' } }] }); await open(old.store)
  const oldResult = await old.store.meta.bindings.submit['executive-subscription'](old.store, formOf(values))
  const next = rig({ 'POST /v1/reports/report-subscription': [202, { proposal: { id: 'p1', status: 'awaiting_approval' } }] }); await open(next.store)
  await walk(next.store, values)
  assert.equal(stepOf(next.store), 'review'); assert.equal(next.writes().length, 0)
  assert.match(page(next.store), /Stop the weekly email\./)
  const sent = await press(next.store, 'subscription-wz-submit')
  assert.equal(next.writes().length, 1)
  assert.deepEqual(next.writes()[0], old.writes()[0])
  assert.deepEqual(next.writes()[0].body, { rationale: 'Stop the weekly email.', payload: { reportId: 'published-report', action: 'unsubscribe', channel: 'email' } })
  assert.equal(sent.status, oldResult.status)
  assert.equal(next.store.getState().viewState.subscriptionWizard, null)
  assert.match(page(next.store), /p1|awaiting_approval/); assert.match(page(next.store), /data-action="subscription-wizard-start"/)
  assert.match(page(next.store), /does not confirm a message was delivered/)
})

test('the defaults are the old form defaults and a refused or failed submit sends nothing new and keeps the draft', async () => {
  const { store, writes } = rig({ 'POST /v1/reports/report-subscription': [403, { error: { code: 'FORBIDDEN' } }] }); await open(store)
  await walk(store, { reportId: 'r1', rationale: 'Because it helps.' })
  await press(store, 'subscription-wz-submit')
  assert.deepEqual(writes()[0].body.payload, { reportId: 'r1', action: 'subscribe', channel: 'inbox' })
  assert.equal(stepOf(store), 'review'); assert.ok(store.getState().viewState.subscriptionWizard)
  assert.match(page(store), /FORBIDDEN/)
})

test('Save and finish later keeps the answers in memory and sends nothing; Continue returns to the same place', async () => {
  const { store, writes } = rig(); await open(store)
  await press(store, 'subscription-wizard-start'); await press(store, 'subscription-wz-next', { typed: 'keep-me' })
  await press(store, 'subscription-wz-later')
  assert.equal(store.getState().viewState.subscriptionWizard.open, false)
  assert.match(page(store), /Your answers are kept in this session only/); assert.match(page(store), /Continue the request/)
  await press(store, 'subscription-wizard-start')
  assert.equal(stepOf(store), 'operation'); assert.equal(store.getState().viewState.subscriptionWizard.answers.reportId, 'keep-me')
  assert.equal(writes().length, 0)
})

test('the wizard buttons do nothing when the page is not ready, and an unsubmitted answer never reaches storage', async () => {
  const { store, writes } = rig({ '/v1/platform/proposals': [503, { error: { code: 'UNAVAILABLE' } }] }); await open(store)
  assert.equal((await press(store, 'subscription-wizard-start')).code, 'NOT_READY')
  assert.equal(writes().length, 0); assert.deepEqual(store.getState().viewState, {})
})

test('es-US shows the wizard in Spanish with message keys for every English key', async () => {
  assert.deepEqual(Object.keys(SUBSCRIPTION_MESSAGES['es-US']).sort(), Object.keys(SUBSCRIPTION_MESSAGES['en-US']).sort())
  const { store } = rig({}, { language: 'es-US', locale: 'es-US', dir: 'ltr' }); await open(store)
  assert.match(page(store), /Solicitar cambio de suscripción a informe/); assert.match(page(store), /Iniciar la solicitud/)
  await press(store, 'subscription-wizard-start')
  assert.match(page(store), /¿De qué informe publicado se trata\?/); assert.match(page(store), /Paso 1 de 5/)
  assert.doesNotMatch(page(store), /Which published report/)
  await press(store, 'subscription-wz-next', { typed: '' })
  assert.match(page(store), /Responda esta pregunta para continuar/)
  await press(store, 'subscription-wz-next', { typed: '-mal' })
  assert.match(page(store), /Escriba una referencia válida/)
  await press(store, 'subscription-wz-help'); assert.match(page(store), /no elige un informe por usted/)
})

test('execution of an approved request keeps its own confirmation form', async () => {
  const item = { id: 'approved-subscription', status: 'approved', revision: 'server-r1', workUnitIds: ['highered.reports.report-subscription'] }
  const { store } = rig({ '/v1/platform/proposals': { proposals: [item] } }); await open(store)
  assert.match(page(store), /data-form="executive-execute"/); assert.match(page(store), /Execute approved request/)
})
