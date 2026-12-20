import { WIZARD_MESSAGES, button, decisionCard, html, wizardActionType, wizardView } from '@highered/shared-ui'
import { renderApiRecord } from '@highered/ui-kernel'
import { renderForecast } from './forecast-view.js'
import { forecastModel } from './forecast-view.js'
import { connectedForecastFigure, renderProvostHome } from './provost-home.js'
import { POLICY_CHANGE_PATHS, renderPolicyChange, requestBody } from './policy-change.js'
import { isScenarioResource, renderSaved, renderScenario, scenarioAllows, scenarioBindings, scenarioReadPath, scenarioResources } from './connected-forecast.js'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { subscriptionLocale, subscriptionText } from './subscription-copy.js'
import { SUBSCRIPTION_NAMESPACE, SUBSCRIPTION_WIZARD_ACTIONS, SUBSCRIPTION_WIZARD_ID, buildSubscriptionWizard, helpKeyOf, invalidValues, keptSubscriptionWizard, nextSubscriptionWizard, submitSubscriptionWizard, valuesFromAnswers } from './subscription-wizard.js'

// Inventory: reports.dashboard supplies authorized enrollment aggregates; the
// executive has no enrollment-scenario grant. Forecast tuning/interventions,
// published report discovery and editing delivery schedules are unavailable.
// Report subscriptions use governed requests and server execution outcomes.
const subscription = GW_MCP_WORK_UNIT_REGISTRY.find(unit => unit.id === 'highered.reports.report-subscription')
const resource = (id, label, path) => Object.freeze({ id, label, path })
export const executiveResources = Object.freeze({
 forecast: resource('executive-forecast', 'Authorized enrollment aggregates', '/v1/reports/dashboard?name=enrollment'),
 requests: resource('executive-requests', 'Report subscription requests', '/v1/platform/proposals'),
})
const words = {
 en: { basis_observed: 'Observed', basis_modeled: 'Modeled', basis_unknown: 'Basis not stated', asOf: 'As of', stale: 'These figures are out of date.', change: 'Change from', trend: 'Trend', trendLabel: 'Trend of {metric}: from {from} to {to}', tableLabel: 'Enrollment by term', term: 'Term', basis: 'Basis', empty_forecast: 'The server returned no terms.', gaps: 'Forecast assumptions and capacity interventions have no connected operation for this account. These are server enrollment aggregates, with their reported basis and freshness.', subscription: 'Request a report subscription change', report: 'Published report reference', action: 'Change', subscribe: 'Subscribe', unsubscribe: 'Unsubscribe', channel: 'Delivery channel', inbox: 'In-app inbox', email: 'Email', reason: 'Reason', submit: 'Submit request', explanation: 'The server verifies that the report is published and the delivery channel is permitted when the approved request executes. Approval alone does not start delivery.', limits: 'Published report discovery and delivery-schedule editing are unavailable here. Use a report reference supplied by its owner. A request status does not confirm a message was delivered.', execute: 'Execute approved request', execution: 'Execution requires current server authorization and a verified second factor. Refresh to inspect the recorded outcome.', empty: 'No report subscription requests are available.', result: 'Server response', hidden: 'Hidden', request: 'Request', status: 'Status' },
 es: { basis_observed: 'Observado', basis_modeled: 'Modelado', basis_unknown: 'Base no indicada', asOf: 'Al', stale: 'Estas cifras no están al día.', change: 'Cambio desde', trend: 'Tendencia', trendLabel: 'Tendencia de {metric}: de {from} a {to}', tableLabel: 'Inscripción por periodo', term: 'Periodo', basis: 'Base', empty_forecast: 'El servidor no devolvió periodos.', gaps: 'Esta cuenta no tiene una operación conectada para ajustar previsiones o capacidad. Se muestran agregados de inscripción del servidor con su base y vigencia.', subscription: 'Solicitar cambio de suscripción a informe', report: 'Referencia del informe publicado', action: 'Cambio', subscribe: 'Suscribirse', unsubscribe: 'Cancelar suscripción', channel: 'Canal de entrega', inbox: 'Bandeja de la aplicación', email: 'Correo electrónico', reason: 'Motivo', submit: 'Enviar solicitud', explanation: 'El servidor comprueba que el informe esté publicado y que el canal esté permitido al ejecutar la solicitud aprobada. La aprobación por sí sola no inicia la entrega.', limits: 'La búsqueda de informes publicados y la edición de horarios no están disponibles aquí. Use una referencia proporcionada por el responsable. El estado de una solicitud no confirma la entrega de un mensaje.', execute: 'Ejecutar solicitud aprobada', execution: 'La ejecución requiere autorización vigente y un segundo factor verificado. Actualice para consultar el resultado registrado.', empty: 'No hay solicitudes de suscripción a informes.', result: 'Respuesta del servidor', hidden: 'Oculto', request: 'Solicitud', status: 'Estado' },
}
const copy = state => words[state.preferences?.language?.split('-')[0]] || words.en
const bodyOf = read => read?.data?.data ?? read?.data
const ready = (state, id) => state.actor?.roles?.includes('executive') && state.identity.status === 'loaded' && state.resources[id]?.status === 'loaded' && !state.resources[id].stale && state.connection.online && !state.connection.needsRefresh && !state.connection.uncertain
const relevant = proposal => (proposal.workUnitIds || proposal.steps?.map(step => step.workUnitId) || []).includes(subscription.id)
const requests = state => (bodyOf(state.resources[executiveResources.requests.id])?.proposals || []).filter(relevant)
const field = (form, name) => String(form.elements.namedItem(name)?.value || '').trim()
const storedWizard = state => keptSubscriptionWizard(state, state.viewState?.subscriptionWizard)
const wizardPage = (state, stored) => {
 const locale = subscriptionLocale(state), wizard = buildSubscriptionWizard(state, stored), step = wizard.current()
 const text = key => subscriptionText(state, key)
 const messages = { ...WIZARD_MESSAGES[locale], ...(stored.errorKey ? { errRequired: text(stored.errorKey) } : {}) }
 const help = stored.help && step ? html`<p>${text(helpKeyOf(step.id))}</p>` : ''
 const reviewNote = wizard.isReview() ? html`<p role="note">${text('reviewNote')}</p>${invalidValues(valuesFromAnswers(wizard.answers)) ? html`<p role="alert">${text('invalidReview')}</p>` : ''}` : ''
 return wizardView({ wizard, locale, messages, heading: text('heading'), error: stored.error, help, id: SUBSCRIPTION_WIZARD_ID, headingLevel: 3, reviewNote })
}
// Before and after the wizard, a short card says what it is for and starts or continues it; the answers kept so far are not shown until it is open.
const subscriptionPanel = state => {
 const stored = storedWizard(state), text = key => subscriptionText(state, key)
 return html`<section data-subscription-wizard style="--space-5:var(--space-1);--space-3:var(--space-1)" aria-labelledby="subscription-intro-title"><h3 id="subscription-intro-title">${text('title')}</h3>${stored?.open ? html`<div data-subscription-wizard-open>${wizardPage(state, stored)}</div>` : html`<p>${text('intro')}</p>${stored ? html`<p class="muted" data-subscription-draft-kept>${text('kept')}</p>` : ''}<div class="row">${button({ label: text(stored ? 'continue' : 'start'), kind: 'primary', data: { action: 'subscription-wizard-start' } })}</div>`}</section>`
}
const panelOf = store => store.getState().viewState?.policyChange ?? {}
const setPanel = (store, patch) => store.setViewState({ policyChange: { ...panelOf(store), ...patch } })
// The server's own projection for the named change; a refusal is shown in words and keeps what was typed.
const runPolicyChange = async (store, form) => {
  const entered = { course: String(form.course).slice(0, 30), prerequisite: String(form.prerequisite).slice(0, 30) }
  const query = new URLSearchParams({ kind: 'add_prerequisite', course: entered.course, prerequisite: entered.prerequisite })
  await store.loadDetail(`${POLICY_CHANGE_PATHS.impact}?${query}`)
  const detail = store.getState().detail
  const result = bodyOf(detail)
  if (detail?.status === 'loaded' && result?.change) return setPanel(store, { form: entered, result, error: null, sent: false, refused: null })
  return setPanel(store, { form: entered, result: null, error: detail?.code || 'UNAVAILABLE', sent: false, refused: null })
}
// Filing the request sends only the change; the server recomputes the projection, and nothing changes until the registrar decides.
const sendPolicyChange = async store => {
  const panel = panelOf(store)
  if (!panel.result || !panel.form) return { ok: false, code: 'NOT_READY' }
  const response = await store.change(POLICY_CHANGE_PATHS.request, requestBody(panel.form))
  if (response?.status === 202) return setPanel(store, { sent: true, refused: null })
  return setPanel(store, { sent: false, refused: response?.body?.error?.code || response?.code || 'UNAVAILABLE' })
}
const held = new WeakMap(), outcomes = new WeakMap()
const once = (store, path, body) => {
 const actor = store.getState().actor
 let calls = held.get(store)
 if (!calls) { calls = new Map(); held.set(store, calls) }
 const key = JSON.stringify([actor.id, path, body])
 if (!calls.has(key)) calls.set(key, Promise.resolve(store.change(path, body)).then(async response => {
  if (store.getState().actor === actor) { outcomes.set(actor, response); await store.load() }
  return response
 }))
 return calls.get(key)
}
// The governed request, exactly as the old form sent it: the same readiness and input checks, the same payload, and one call per distinct request.
const requestSubscription = (store, values) => {
 const state = store.getState()
 if (!ready(state, executiveResources.requests.id) || !Array.isArray(bodyOf(state.resources[executiveResources.requests.id])?.proposals)) return { ok: false, code: 'NOT_READY' }
 const { reportId, operation: action, channel, rationale } = values
 if (!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,99}$/.test(reportId) || !['subscribe', 'unsubscribe'].includes(action) || !['inbox', 'email'].includes(channel) || rationale.length < 3) return { ok: false, code: 'INVALID_INPUT' }
 return once(store, subscription.api.path, { rationale, payload: { reportId, action, channel } })
}
const FOCUS_AFTER = ['start', 'next', 'back', 'skip', 'edit']
// A wizard button: it changes only the wizard's own view state. Nothing is sent until Submit on Review, and then through requestSubscription.
const wizardClick = async (store, el, ui) => {
 const state = store.getState(), root = el.closest('[data-subscription-wizard]')
 if (!root || !ready(state, executiveResources.requests.id)) return { ok: false, code: 'NOT_READY' }
 const type = el.dataset.action === 'subscription-wizard-start' ? 'start' : wizardActionType(el.dataset.action, SUBSCRIPTION_NAMESPACE)
 const stored = storedWizard(state), input = root.querySelector('[data-wizard-input]')
 const text = input ? { id: input.dataset.wizardInput, value: input.value } : undefined
 if (type === 'submit') {
  const submitted = submitSubscriptionWizard(state, stored)
  if (!submitted.ok) { store.setViewState({ subscriptionWizard: submitted.wizard }); return { ok: false, code: 'INVALID_INPUT' } }
  ui?.focusMain?.()
  const response = await requestSubscription(store, submitted.values)
  if (response?.status >= 200 && response.status < 300) store.setViewState({ subscriptionWizard: null })
  return response
 }
 if (FOCUS_AFTER.includes(type)) ui?.focusAfter?.(`#${SUBSCRIPTION_WIZARD_ID}-title`)
 return store.setViewState({ subscriptionWizard: nextSubscriptionWizard(state, stored, { type, value: el.dataset.value, id: el.dataset.id, text }) })
}
export const executiveApi = Object.freeze({
 viewState: true,
 allows(path, method) { return scenarioAllows(path, method) || (method === 'GET' && String(path).split('?')[0] === POLICY_CHANGE_PATHS.impact) || (method === 'POST' && path === POLICY_CHANGE_PATHS.request) || (method === 'POST' && (path === subscription.api.path || /^\/v1\/platform\/proposals\/[A-Za-z0-9_-]+\/execute$/.test(path))) },
 readPath(item, state) { return isScenarioResource(item.id) ? scenarioReadPath(item, state) : undefined },
 render(id, body, state) {
  const t = copy(state), result = outcomes.get(state.actor)
  if (id === scenarioResources.forecast.id) return renderScenario(body, state)
  if (id === scenarioResources.saved.id) return renderSaved(body, state)
  if (id === executiveResources.forecast.id) return html`${renderProvostHome(state, { forecast: connectedForecastFigure(forecastModel(body)) })}${renderPolicyChange(state, { ...(state.viewState?.policyChange ?? {}), live: true })}${renderForecast(body, state, t)}<p role="status">${t.gaps}</p>`
  if (id !== executiveResources.requests.id) return undefined
  const items = (body.proposals || []).filter(relevant)
  return html`<p>${t.limits}</p><p>${t.explanation}</p>
   ${ready(state, id) && Array.isArray(body.proposals) ? subscriptionPanel(state) : ''}
   ${items.length ? items.map(item => decisionCard({
     id: item.id, title: `${t.request}: ${item.id}`, headingLevel: 3, withForm: false,
     body: html`<p>${t.status}: ${item.status}</p>${renderApiRecord({ delivery: item.delivery, execution: item.execution, effects: item.effects }, 0, state.preferences)}${ready(state, id) && item.status === 'approved' && item.revision ? html`<form data-form="executive-execute" data-id="${item.id}" data-revision="${item.revision}"><p>${t.execution}</p>${button({ label: t.execute, type: 'submit' })}</form>` : ''}`,
   })) : html`<p>${t.empty}</p>`}
   ${result ? html`<section role="status"><h3>${t.result}</h3>${renderApiRecord(result.body?.proposal ? { id: result.body.proposal.id, status: result.body.proposal.status } : { code: result.body?.error?.code || result.code || 'NOT_CONFIRMED' }, 0, state.preferences)}</section>` : ''}`
 },
 bindings: { change: scenarioBindings.change, click: { ...scenarioBindings.click, 'policy-change-send-live': sendPolicyChange, ...Object.fromEntries(SUBSCRIPTION_WIZARD_ACTIONS.map(action => [action, wizardClick])) }, submit: {
  ...scenarioBindings.submit,
  'policy-change-live': (store, form) => runPolicyChange(store, { course: field(form, 'course'), prerequisite: field(form, 'prerequisite') }),
  'executive-subscription': (store, form) => requestSubscription(store, { reportId: field(form, 'reportId'), operation: field(form, 'operation'), channel: field(form, 'channel'), rationale: field(form, 'rationale') }),
  'executive-execute': (store, form) => {
   const state = store.getState(), item = requests(state).find(item => item.id === form.dataset.id)
   if (!ready(state, executiveResources.requests.id) || !item || item.status !== 'approved' || !item.revision || item.revision !== form.dataset.revision) return { ok: false, code: 'PROPOSAL_CHANGED' }
   return once(store, `/v1/platform/proposals/${encodeURIComponent(item.id)}/execute`, { baseRevision: item.revision })
  },
 } },
})
export const executivePlatform = Object.freeze({ roles: ['executive'], routes: { forecast: [executiveResources.forecast, scenarioResources.forecast, scenarioResources.saved], 'report-subscriptions': [executiveResources.requests] }, domain: executiveApi })
