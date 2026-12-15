import { html } from '@highered/shared-ui'
import { renderApiRecord } from '@highered/ui-kernel'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { DEMAND_RANGE } from './data.js'
import { renderGateConnected } from './gate-view.js'
import { completeScenario, renderScenarioConnected } from './scenario-view.js'

// Inventory before implementation: scenario/simulation are authorized reads;
// scenario approval, office decisions and handoff are governed proposals.
// Gate editing and publishing sections have no connected client operation.
const unit = key => GW_MCP_WORK_UNIT_REGISTRY.find(item => item.id === `highered.schedule-optimizer.${key}`)
const scenario = { id: 'scheduler-scenario', label: unit('scenario').label, path: unit('scenario').api.path }
const inbox = { id: 'scheduler-inbox', label: 'Schedule decisions', path: '/v1/platform/inbox' }
const gate = { id: 'scheduler-gate', label: 'Scenario gate', path: '/v1/platform/inbox' }
const requests = { id: 'scheduler-requests', label: 'Schedule requests', path: '/v1/platform/proposals' }
export const schedulerResources = Object.freeze({ scenario, inbox, requests, gate })
const words = {
 en: { term: 'Term reference', demand: 'Demand percent', outage: 'Unavailable room reference (optional)', simulate: 'Read modeled scenario', reason: 'Reason', propose: 'Request scenario approval', approve: 'Approve', reject: 'Decline', handoff: 'Request review handoff', gate: 'Scenario gates are applied by the server. Reading or editing gate settings has no connected operation here.', noPublish: 'A proposal or approval does not publish sections, reserve rooms or enroll students. Handoffs are for review only.', modeled: 'Modeled scenario', observed: 'Observed scenario', empty: 'No schedule requests are available.', result: 'Server response' },
 es: { term: 'Referencia del período', demand: 'Porcentaje de demanda', outage: 'Referencia del aula no disponible (opcional)', simulate: 'Consultar escenario modelado', reason: 'Motivo', propose: 'Solicitar aprobación del escenario', approve: 'Aprobar', reject: 'Rechazar', handoff: 'Solicitar traspaso para revisión', gate: 'El servidor aplica las condiciones del escenario. Consultar o editar esas condiciones no tiene una operación conectada aquí.', noPublish: 'Una propuesta o aprobación no publica secciones, reserva aulas ni inscribe estudiantes. Los traspasos son solo para revisión.', modeled: 'Escenario modelado', observed: 'Escenario observado', empty: 'No hay solicitudes de horarios disponibles.', result: 'Respuesta del servidor' },
}
const copy = state => words[state.preferences?.language?.split('-')[0]] || words.en
const bodyOf = read => read?.data?.data ?? read?.data
const field = (form, name) => String(form.elements.namedItem(name)?.value || '').trim()
const scheduling = item => (item.workUnitIds || item.steps?.map(step => step.workUnitId) || []).some(id => ['scenario-approval', 'scheduler-handoff', 'planning-input'].some(key => id === unit(key).id))
const ready = (state, id) => state.identity.status === 'loaded' && state.resources[id]?.status === 'loaded' && !state.resources[id].stale && state.connection.online && !state.connection.needsRefresh && !state.connection.uncertain
const validScenario = data => data && typeof data.term === 'string' && Number.isInteger(data.sections) && data.sections > 0 && ['modeled', 'observed'].includes(data.basis)
const selected = state => state.detail ? state.detail.status === 'loaded' && !state.detail.stale && validScenario(bodyOf(state.detail)) ? bodyOf(state.detail) : null : validScenario(bodyOf(state.resources[scenario.id])) ? bodyOf(state.resources[scenario.id]) : null
const assumptions = data => ({ term: data.term, demandPct: data.demandPct ?? 100, roomOutage: data.roomOutage ?? null })
const snapshot = data => JSON.stringify(assumptions(data))
const rows = state => { const data = bodyOf(state.resources[inbox.id]); return [...(data?.queue || []), ...(data?.recent || [])].filter(scheduling) }
const display = (value, preferences) => {
 if (typeof value === 'number' && Number.isFinite(value)) return new Intl.NumberFormat(preferences.locale).format(value)
 if (Array.isArray(value)) return value.map(item => display(item, preferences))
 if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, display(item, preferences)]))
 return value
}
const held = new WeakMap(), outcomes = new WeakMap()
const once = (store, path, body) => {
 const actor = store.getState().actor, key = JSON.stringify([actor.id, store.getState().role, path, body])
 let calls = held.get(store)
 if (!calls) { calls = new Map(); held.set(store, calls) }
 if (!calls.has(key)) calls.set(key, Promise.resolve(store.change(path, body)).then(async response => {
  if (store.getState().actor === actor) { outcomes.set(actor, response); await store.load() }
  if (response?.status >= 400 && response.status < 500) calls.delete(key)
  return response
 }))
 return calls.get(key)
}
const outcome = state => { const response = outcomes.get(state.actor); return response ? html`<section role="status"><h3>${copy(state).result}</h3>${renderApiRecord(response.body?.proposal ? { id: response.body.proposal.id, status: response.body.proposal.status } : { code: response.body?.error?.code || response.code || 'NOT_CONFIRMED' }, 0, state.preferences)}</section>` : '' }
const approvalForm = (data, state) => html`<form data-form="scheduler-propose" data-snapshot="${snapshot(data)}"><label>${copy(state).reason}<textarea name="rationale" required minlength="3" maxlength="2000"></textarea></label><button class="btn" type="submit">${copy(state).propose}</button></form>`
const card = (item, state, decision) => {
 const t = copy(state), registrar = state.actor?.roles?.includes('registrar')
 return html`<article class="card"><h3>${item.id}</h3>${renderApiRecord({ status: item.status, decision: item.decision, workUnitIds: item.workUnitIds }, 0, state.preferences)}
  ${decision && item.status === 'awaiting_approval' && item.revision ? html`<form data-form="scheduler-decision" data-id="${item.id}" data-revision="${item.revision}"><label>${t.reason}<textarea name="rationale" required minlength="3" maxlength="2000"></textarea></label><button class="btn" name="decision" value="approve">${t.approve}</button><button class="btn" name="decision" value="reject">${t.reject}</button></form>` : ''}
  ${decision && registrar && item.status === 'approved' && item.revision && item.steps?.some(step => step.workUnitId === unit('scenario-approval').id && typeof step.payload?.term === 'string') ? html`<form data-form="scheduler-handoff" data-id="${item.id}" data-revision="${item.revision}"><label>${t.reason}<textarea name="rationale" required minlength="3" maxlength="2000"></textarea></label><button class="btn" type="submit">${t.handoff}</button></form>` : ''}
 </article>`
}
export const schedulerApi = Object.freeze({
 allows(path, method) {
  if (method === 'GET') return /^\/v1\/schedule-optimizer\/simulation\?term=[^&#]+&demandPct=\d+&roomOutage=[^&#]*$/.test(path)
  return method === 'POST' && ([unit('scenario-approval').api.path, unit('scheduler-handoff').api.path].includes(path) || /^\/v1\/platform\/proposals\/[^/?#]+\/(approve|reject)$/.test(path))
 },
 render(id, body, state) {
  const t = copy(state), data = body.data ?? body
  if (id === scenario.id || id === 'detail') return html`${outcome(state)}<h3>${data.basis === 'modeled' ? t.modeled : t.observed}</h3>${id === scenario.id && completeScenario(data) ? renderScenarioConnected(state, data, state.detail?.status === 'loaded' && !state.detail.stale ? bodyOf(state.detail) : null) : renderApiRecord(display(data, state.preferences), 0, state.preferences)}<p>${t.noPublish}</p>
   ${state.actor?.roles?.includes('scheduler') && ready(state, scenario.id) && validScenario(data) ? html`${id === scenario.id ? html`<form data-form="scheduler-simulate"><label>${t.term}<input name="term" value="${data.term}" readonly /></label><label>${t.demand}<input name="demandPct" type="number" min="${DEMAND_RANGE.min}" max="${DEMAND_RANGE.max}" step="1" value="100" required /></label><label>${t.outage}<input name="roomOutage" maxlength="80" /></label><button class="btn" type="submit">${t.simulate}</button></form>` : ''}${selected(state) && snapshot(selected(state)) === snapshot(data) ? approvalForm(data, state) : ''}` : ''}`
  if (id === gate.id) return renderGateConnected(state, rows({ resources: { [inbox.id]: { data: body } } }))
  if (id === requests.id) return html`${outcome(state)}${(Array.isArray(data.proposals) ? data.proposals : []).filter(scheduling).map(item => card(item, state, false))}<p>${t.noPublish}</p>`
  if (id === inbox.id) return html`${outcome(state)}<p>${t.gate}</p><p>${t.noPublish}</p>${rows(state).length ? rows(state).map(item => card(item, state, ready(state, inbox.id))) : html`<p>${t.empty}</p>`}`
 },
 bindings: { submit: {
  'scheduler-simulate': (store, form) => {
   const state = store.getState(), demand = Number(field(form, 'demandPct')), term = field(form, 'term'), room = field(form, 'roomOutage')
   if (!state.actor?.roles?.includes('scheduler') || !ready(state, scenario.id)) return { ok: false, code: 'NOT_READY' }
   if (term !== bodyOf(state.resources[scenario.id])?.term || !Number.isInteger(demand) || demand < DEMAND_RANGE.min || demand > DEMAND_RANGE.max || room.length > 80) return { ok: false, code: 'INVALID_ASSUMPTIONS' }
   return store.loadDetail(`${unit('simulation').api.path}?${new URLSearchParams({ term, demandPct: String(demand), roomOutage: room })}`)
  },
  'scheduler-propose': (store, form) => {
   const state = store.getState(), data = selected(state), rationale = field(form, 'rationale')
   if (!state.actor?.roles?.includes('scheduler') || !ready(state, scenario.id) || !data) return { ok: false, code: 'NOT_READY' }
   if (form.dataset.snapshot !== snapshot(data)) return { ok: false, code: 'SCENARIO_CHANGED' }
   if (rationale.length < 3 || rationale.length > 2000) return { ok: false, code: 'RATIONALE_REQUIRED' }
   return once(store, unit('scenario-approval').api.path, { rationale, payload: assumptions(data) })
  },
  'scheduler-decision': (store, form, event) => {
   const state = store.getState(), action = event.submitter?.value, rationale = field(form, 'rationale')
   if (!['scheduler', 'registrar'].some(role => state.actor?.roles?.includes(role)) || !ready(state, inbox.id)) return { ok: false, code: 'NOT_READY' }
   const item = rows(state).find(item => item.id === form.dataset.id && item.revision === form.dataset.revision && item.status === 'awaiting_approval')
   if (!item) return { ok: false, code: 'PROPOSAL_CHANGED' }
   if (!['approve', 'reject'].includes(action) || rationale.length < 3 || rationale.length > 2000) return { ok: false, code: 'INVALID_INPUT' }
   return once(store, `/v1/platform/proposals/${encodeURIComponent(item.id)}/${action}`, { rationale, baseRevision: item.revision })
  },
  'scheduler-handoff': (store, form) => {
   const state = store.getState(), rationale = field(form, 'rationale')
   if (!state.actor?.roles?.includes('registrar') || !ready(state, inbox.id)) return { ok: false, code: 'NOT_READY' }
   const item = rows(state).find(item => item.id === form.dataset.id && item.revision === form.dataset.revision && item.status === 'approved'), step = item?.steps?.find(step => step.workUnitId === unit('scenario-approval').id)
   if (!step || !step.payload?.term) return { ok: false, code: 'PROPOSAL_CHANGED' }
   if (rationale.length < 3 || rationale.length > 2000) return { ok: false, code: 'RATIONALE_REQUIRED' }
   return once(store, unit('scheduler-handoff').api.path, { rationale, payload: { ...assumptions(step.payload), scenarioProposalId: item.id, scenarioRevision: item.revision } })
  },
 } },
})
export const schedulerPlatform = role => Object.freeze({ roles: [role], domain: schedulerApi, routes: role === 'scheduler' ? { scenario: [scenario, requests], inbox: [inbox], 'scenario-gate': [gate] } : { inbox: [inbox], 'scenario-gate': [gate] } })
