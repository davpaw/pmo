import { html } from '@highered/shared-ui'
import { renderApiRecord } from '@highered/ui-kernel'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'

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
 en: { gaps: 'Forecast assumptions and capacity interventions have no connected operation for this account. These are server enrollment aggregates, with their reported basis and freshness.', subscription: 'Request a report subscription change', report: 'Published report reference', action: 'Change', subscribe: 'Subscribe', unsubscribe: 'Unsubscribe', channel: 'Delivery channel', inbox: 'In-app inbox', email: 'Email', reason: 'Reason', submit: 'Submit request', explanation: 'The server verifies that the report is published and the delivery channel is permitted when the approved request executes. Approval alone does not start delivery.', limits: 'Published report discovery and delivery-schedule editing are unavailable here. Use a report reference supplied by its owner. A request status does not confirm a message was delivered.', execute: 'Execute approved request', execution: 'Execution requires current server authorization and a verified second factor. Refresh to inspect the recorded outcome.', empty: 'No report subscription requests are available.', result: 'Server response', hidden: 'Hidden', request: 'Request', status: 'Status' },
 es: { gaps: 'Esta cuenta no tiene una operación conectada para ajustar previsiones o capacidad. Se muestran agregados de inscripción del servidor con su base y vigencia.', subscription: 'Solicitar cambio de suscripción a informe', report: 'Referencia del informe publicado', action: 'Cambio', subscribe: 'Suscribirse', unsubscribe: 'Cancelar suscripción', channel: 'Canal de entrega', inbox: 'Bandeja de la aplicación', email: 'Correo electrónico', reason: 'Motivo', submit: 'Enviar solicitud', explanation: 'El servidor comprueba que el informe esté publicado y que el canal esté permitido al ejecutar la solicitud aprobada. La aprobación por sí sola no inicia la entrega.', limits: 'La búsqueda de informes publicados y la edición de horarios no están disponibles aquí. Use una referencia proporcionada por el responsable. El estado de una solicitud no confirma la entrega de un mensaje.', execute: 'Ejecutar solicitud aprobada', execution: 'La ejecución requiere autorización vigente y un segundo factor verificado. Actualice para consultar el resultado registrado.', empty: 'No hay solicitudes de suscripción a informes.', result: 'Respuesta del servidor', hidden: 'Oculto', request: 'Solicitud', status: 'Estado' },
}
const copy = state => words[state.preferences?.language?.split('-')[0]] || words.en
const bodyOf = read => read?.data?.data ?? read?.data
const ready = (state, id) => state.actor?.roles?.includes('executive') && state.identity.status === 'loaded' && state.resources[id]?.status === 'loaded' && !state.resources[id].stale && state.connection.online && !state.connection.needsRefresh && !state.connection.uncertain
const relevant = proposal => (proposal.workUnitIds || proposal.steps?.map(step => step.workUnitId) || []).includes(subscription.id)
const requests = state => (bodyOf(state.resources[executiveResources.requests.id])?.proposals || []).filter(relevant)
const field = (form, name) => String(form.elements.namedItem(name)?.value || '').trim()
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
const aggregate = (body, state) => {
 const t = copy(state), data = body.data ?? body
 const columns = (data.columns || []).filter(column => column.kind === 'metric')
 const rows = (data.rows || []).map(row => ({ term: typeof row.dims?.term === 'string' ? row.dims.term : '', metrics: Object.fromEntries(columns.map(column => [column.label || column.id, row.suppressed?.[column.id] || row.values?.[column.id] == null ? t.hidden : typeof row.values[column.id] === 'number' ? new Intl.NumberFormat(state.preferences.locale).format(row.values[column.id]) : t.hidden])), basis: Object.fromEntries(columns.map(column => [column.id, ['observed', 'modeled'].includes(row.basis?.[column.id]) ? row.basis[column.id] : 'unknown'])) }))
 return { title: data.title, asOf: data.asOf && Number.isFinite(Date.parse(data.asOf)) ? new Intl.DateTimeFormat(state.preferences.locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(data.asOf)) : undefined, stale: data.stale, rows }
}
export const executiveApi = Object.freeze({
 allows(path, method) { return method === 'POST' && (path === subscription.api.path || /^\/v1\/platform\/proposals\/[A-Za-z0-9_-]+\/execute$/.test(path)) },
 render(id, body, state) {
  const t = copy(state), result = outcomes.get(state.actor)
  if (id === executiveResources.forecast.id) return html`${renderApiRecord(aggregate(body, state), 0, state.preferences)}<p role="status">${t.gaps}</p>`
  if (id !== executiveResources.requests.id) return undefined
  const items = (body.proposals || []).filter(relevant)
  return html`<p>${t.limits}</p><p>${t.explanation}</p>
   ${ready(state, id) && Array.isArray(body.proposals) ? html`<form class="card" data-form="executive-subscription"><h3>${t.subscription}</h3><label>${t.report}<input name="reportId" required maxlength="100" /></label><label>${t.action}<select name="operation"><option value="subscribe">${t.subscribe}</option><option value="unsubscribe">${t.unsubscribe}</option></select></label><label>${t.channel}<select name="channel"><option value="inbox">${t.inbox}</option><option value="email">${t.email}</option></select></label><label>${t.reason}<textarea name="rationale" required minlength="3" maxlength="2000"></textarea></label><button class="btn">${t.submit}</button></form>` : ''}
   ${items.length ? items.map(item => html`<article class="card"><h3>${t.request}: ${item.id}</h3><p>${t.status}: ${item.status}</p>${renderApiRecord({ delivery: item.delivery, execution: item.execution, effects: item.effects }, 0, state.preferences)}${ready(state, id) && item.status === 'approved' && item.revision ? html`<form data-form="executive-execute" data-id="${item.id}" data-revision="${item.revision}"><p>${t.execution}</p><button class="btn">${t.execute}</button></form>` : ''}</article>`) : html`<p>${t.empty}</p>`}
   ${result ? html`<section role="status"><h3>${t.result}</h3>${renderApiRecord(result.body?.proposal ? { id: result.body.proposal.id, status: result.body.proposal.status } : { code: result.body?.error?.code || result.code || 'NOT_CONFIRMED' }, 0, state.preferences)}</section>` : ''}`
 },
 bindings: { submit: {
  'executive-subscription': (store, form) => {
   const state = store.getState()
   if (!ready(state, executiveResources.requests.id) || !Array.isArray(bodyOf(state.resources[executiveResources.requests.id])?.proposals)) return { ok: false, code: 'NOT_READY' }
   const reportId = field(form, 'reportId'), action = field(form, 'operation'), channel = field(form, 'channel'), rationale = field(form, 'rationale')
   if (!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,99}$/.test(reportId) || !['subscribe', 'unsubscribe'].includes(action) || !['inbox', 'email'].includes(channel) || rationale.length < 3) return { ok: false, code: 'INVALID_INPUT' }
   return once(store, subscription.api.path, { rationale, payload: { reportId, action, channel } })
  },
  'executive-execute': (store, form) => {
   const state = store.getState(), item = requests(state).find(item => item.id === form.dataset.id)
   if (!ready(state, executiveResources.requests.id) || !item || item.status !== 'approved' || !item.revision || item.revision !== form.dataset.revision) return { ok: false, code: 'PROPOSAL_CHANGED' }
   return once(store, `/v1/platform/proposals/${encodeURIComponent(item.id)}/execute`, { baseRevision: item.revision })
  },
 } },
})
export const executivePlatform = Object.freeze({ roles: ['executive'], routes: { forecast: [executiveResources.forecast], 'report-subscriptions': [executiveResources.requests] }, domain: executiveApi })
