import { decisionRecord, schedulingKind } from './decision-record.js'
import { gateExceptionText, renderGateReview } from './gate-review.js'
import { scheduleReviewFor } from '../../../src/contracts/contextual-read.js'
import { numberText, percentText, schedulerMessage } from './copy.js'
import { html, statusPill } from '@highered/shared-ui'
import { renderApiRecord } from '@highered/ui-kernel'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { DEMAND_RANGE } from './data.js'
import { renderGateConnected } from './gate-view.js'
import { completeScenario, renderScenarioConnected } from './scenario-view.js'
import { renderSchedulerHome } from './home.js'

// Inventory before implementation: scenario/simulation are authorized reads;
// scenario approval, office decisions and handoff are governed proposals.
// Gate editing and publishing sections have no connected client operation.
const unit = key => GW_MCP_WORK_UNIT_REGISTRY.find(item => item.id === `highered.schedule-optimizer.${key}`)
const scenario = { id: 'scheduler-scenario', label: unit('scenario').label, path: unit('scenario').api.path }
const inbox = { id: 'scheduler-inbox', label: 'Schedule decisions', path: '/v1/platform/inbox' }
const gate = { id: 'scheduler-gate', label: 'Scenario gate', path: `${unit('scenario').api.path}?view=gate` }
const rooms = { id: 'scheduler-rooms', label: 'Rooms', path: `${unit('scenario').api.path}?view=rooms`, quiet: true }
const requests = { id: 'scheduler-requests', label: 'Schedule requests', path: '/v1/platform/proposals' }
export const schedulerResources = Object.freeze({ scenario, inbox, requests, gate, rooms })
const words = {
 en: { term: 'Term reference', demand: 'Demand percent', outage: 'Unavailable room reference (optional)', simulate: 'Read modeled scenario', reason: 'Reason', propose: 'Request scenario approval', approve: 'Approve', reject: 'Decline', handoff: 'Request review handoff', gate: 'Scenario gates are applied by the server. Reading or editing gate settings has no connected operation here.', noPublish: 'A proposal or approval does not publish sections, reserve rooms or enroll students. Handoffs are for review only.', modeled: 'Modeled scenario', observed: 'Observed scenario', empty: 'No schedule requests are available.', result: 'Server response' },
 es: { term: 'Referencia del período', demand: 'Porcentaje de demanda', outage: 'Referencia del aula no disponible (opcional)', simulate: 'Consultar escenario modelado', reason: 'Motivo', propose: 'Solicitar aprobación del escenario', approve: 'Aprobar', reject: 'Rechazar', handoff: 'Solicitar traspaso para revisión', gate: 'El servidor aplica las condiciones del escenario. Consultar o editar esas condiciones no tiene una operación conectada aquí.', noPublish: 'Una propuesta o aprobación no publica secciones, reserva aulas ni inscribe estudiantes. Los traspasos son solo para revisión.', modeled: 'Escenario modelado', observed: 'Escenario observado', empty: 'No hay solicitudes de horarios disponibles.', result: 'Respuesta del servidor' },
}
const copy = state => words[state.preferences?.language?.split('-')[0]] || words.en
const bodyOf = read => read?.data?.data ?? read?.data
const field = (form, name) => String(form.elements.namedItem(name)?.value || '').trim()
const scheduling = item => (item.workUnitIds || item.steps?.map(step => step.workUnitId) || []).some(id => ['scenario-approval', 'scheduler-handoff', 'planning-input'].some(key => id === unit(key).id))
const ready = (state, id) => state.identity.status === 'loaded' && state.resources[id]?.status === 'loaded' && !state.resources[id].stale && state.connection.online && !state.connection.needsRefresh && !state.connection.uncertain
const validScenario = data => data && typeof data.term === 'string' && data.term.trim().length > 0
 && Number.isInteger(data.sections) && data.sections > 0 && ['modeled', 'observed'].includes(data.basis)
 && Number.isFinite(data.unassignedPct) && data.unassignedPct >= 0 && data.unassignedPct <= 100
 && Number.isInteger(data.hardViolations) && data.hardViolations >= 0
 && (data.demandPct === undefined || Number.isInteger(data.demandPct) && data.demandPct >= DEMAND_RANGE.min && data.demandPct <= DEMAND_RANGE.max)
 && (data.roomOutage == null || typeof data.roomOutage === 'string' && data.roomOutage.length <= 80)
const selected = state => state.detail ? state.detail.status === 'loaded' && !state.detail.stale && validScenario(bodyOf(state.detail)) ? bodyOf(state.detail) : null : validScenario(bodyOf(state.resources[scenario.id])) ? bodyOf(state.resources[scenario.id]) : null
const assumptions = data => ({ term: data.term, demandPct: data.demandPct ?? 100, roomOutage: data.roomOutage ?? null })
export const scenarioSnapshot = data => JSON.stringify({ ...assumptions(data), basis: data.basis, sections: data.sections, unassignedPct: data.unassignedPct, hardViolations: data.hardViolations, seatsShort: data.seatsShort ?? null, revision: data.revision ?? null })
const snapshot = scenarioSnapshot
const rows = state => { const data = bodyOf(state.resources[inbox.id]); return [...(data?.queue || []), ...(data?.recent || [])].filter(scheduling) }
const display = (value, preferences) => {
 if (typeof value === 'number' && Number.isFinite(value)) return new Intl.NumberFormat(preferences.locale).format(value)
 if (Array.isArray(value)) return value.map(item => display(item, preferences))
 if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, display(item, preferences)]))
 return value
}
const validGate = data => data?.found === true && data.gate?.maxHardViolations === 0 && Number.isFinite(data.gate.maxUnassignedPct) && data.gate.maxUnassignedPct >= 0 && data.gate.maxUnassignedPct <= 100
 && Array.isArray(data.policyVersions) && data.policyVersions.length > 0
 && data.policyVersions.every(item => typeof item?.id === 'string' && item.id.length > 0 && Number.isInteger(item.version) && item.version > 0)
const gateOf = state => bodyOf(state.resources[gate.id])
const roomRows = state => {
 const data = bodyOf(state.resources[rooms.id])
 return ready(state, rooms.id) && Array.isArray(data?.rooms) && data.rooms.every(item => typeof item?.id === 'string' && item.id.length > 0 && item.id.length <= 80) ? data.rooms : null
}
const scenarioReady = state => {
 const data = selected(state), descriptor = gateOf(state), availableRooms = roomRows(state)
 return !state.viewState?.schedulerReturnedDraft && ready(state, scenario.id) && ready(state, gate.id) && validGate(descriptor) && availableRooms !== null
  && data && Number.isFinite(data.unassignedPct) && data.unassignedPct <= descriptor.gate.maxUnassignedPct
  && Number.isInteger(data.hardViolations) && data.hardViolations >= 0 && data.hardViolations <= descriptor.gate.maxHardViolations
  && (!data.roomOutage || availableRooms.some(room => room.id === data.roomOutage))
}
const say = (state, id, values) => schedulerMessage(state, id, values)
const gateNote = state => ready(state, gate.id) && validGate(gateOf(state)) ? html`<p data-connected-gate>${say(state, 'read.gate', { limit: percentText(state, gateOf(state).gate.maxUnassignedPct), hard: numberText(state, gateOf(state).gate.maxHardViolations) })}</p>` : html`<p>${copy(state).gate}</p>`
const roomPicker = state => {
 const list = roomRows(state)
 if (list === null) return html`<p>${say(state, 'read.roomUnavailable')}</p><input type="hidden" name="roomOutage" value="" />`
 const draft = state.viewState?.schedulerAssumptions ?? {}, search = String(state.viewState?.schedulerRoomSearch ?? '')
 const shown = list.filter(item => item.id === draft.roomOutage || `${item.id} ${item.building ?? ''}`.toLocaleLowerCase().includes(search.toLocaleLowerCase()))
 return html`<label>${say(state, 'read.search')}<input name="roomSearch" data-change="scheduler-room-search" type="search" maxlength="80" value="${search}" /></label>
 <label>${say(state, 'read.room')}<select name="roomOutage"><option value="">${say(state, 'read.none')}</option>${shown.map(item => html`<option value="${item.id}" ${item.id === draft.roomOutage ? 'selected' : ''}>${say(state, 'read.roomOption', { room: item.id, building: typeof item.building === 'string' && item.building ? item.building : say(state, 'read.missing'), capacity: Number.isFinite(item.capacity) ? numberText(state, item.capacity) : say(state, 'read.missing') })}</option>`)}</select></label><p class="muted">${say(state, 'read.single')}</p>`
}
const confirmation = state => {
 const pending = state.viewState?.schedulerSend, data = selected(state)
 return pending && data && scenarioReady(state) && pending.snapshot === snapshot(data) && pending.gateSnapshot === JSON.stringify(gateOf(state)) ? html`<section class="card" role="group" aria-labelledby="scheduler-confirm"><h3 id="scheduler-confirm">${say(state, 'read.confirm')}</h3><p>${say(state, 'read.effect')}</p><p>${say(state, 'read.result', { pct: percentText(state, data.unassignedPct), hard: numberText(state, data.hardViolations), limit: percentText(state, gateOf(state).gate.maxUnassignedPct) })}</p><form data-form="scheduler-confirm" data-snapshot="${pending.snapshot}"><input name="rationale" type="hidden" value="${pending.rationale}" /><button class="btn" type="submit">${say(state, 'read.yes')}</button><button class="btn" type="button" data-action="scheduler-cancel">${say(state, 'read.cancel')}</button></form></section>` : ''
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
const approvalForm = (data, state) => html`<form data-form="scheduler-propose" data-snapshot="${snapshot(data)}"><label>${copy(state).reason}<textarea name="rationale" required minlength="3" maxlength="2000"></textarea></label><button class="btn" type="submit">${say(state, 'read.send')}</button></form>`
const card = (item, state, decision) => {
 const t = copy(state), registrar = state.actor?.roles?.includes('registrar')
 const payload = item.steps?.find(step => step.workUnitId === unit('scenario-approval').id || step.workUnitId === unit('scheduler-handoff').id)?.payload
 const returned = schedulingKind(item) === 'returned'
 return html`<article class="card"><h3>${say(state, `decisions.kind.${schedulingKind(item)}`)}</h3>${statusPill({ label: say(state, `connected.status.${['awaiting_approval', 'approved', 'executed', 'rejected', 'expired', 'observed', 'rolled_back'].includes(item.status) ? item.status : 'other'}`), tone: item.status === 'rejected' ? 'warn' : 'neutral' })}${decisionRecord(state, { item, reference: payload?.scenarioProposalId ?? payload?.term, reason: item.rationale, comment: item.approvals?.at(-1)?.rationale, evidence: scheduleReviewFor(item), draft: returned && state.role === 'scheduler' && ready(state, inbox.id) })}
  ${decision && item.status === 'awaiting_approval' && item.revision ? html`<form data-form="scheduler-decision" data-id="${item.id}" data-revision="${item.revision}"><label>${t.reason}<textarea name="rationale" required minlength="3" maxlength="2000"></textarea></label><button class="btn" name="decision" value="approve">${t.approve}</button><button class="btn" name="decision" value="reject">${t.reject}</button></form>` : ''}
  ${decision && registrar && item.status === 'approved' && item.revision && item.steps?.some(step => step.workUnitId === unit('scenario-approval').id && typeof step.payload?.term === 'string') ? html`<form data-form="scheduler-handoff" data-id="${item.id}" data-revision="${item.revision}"><label>${t.reason}<textarea name="rationale" required minlength="3" maxlength="2000"></textarea></label><button class="btn" type="submit">${t.handoff}</button></form>` : ''}
 </article>`
}
export const schedulerApi = Object.freeze({
 viewState: true,
 readPath(resource, state) {
  const draft = state.viewState?.schedulerGateAssumptions
  if (resource.id !== scenario.id || state.route !== 'scenario-gate' || state.role !== 'scheduler' || !draft || typeof draft.term !== 'string' || !draft.term.trim() || !Number.isInteger(draft.demandPct) || draft.demandPct < DEMAND_RANGE.min || draft.demandPct > DEMAND_RANGE.max || !(draft.roomOutage == null || typeof draft.roomOutage === 'string' && draft.roomOutage.length <= 80)) return resource.path
  return `${unit('simulation').api.path}?${new URLSearchParams({ term: draft.term, demandPct: String(draft.demandPct), roomOutage: draft.roomOutage ?? '' })}`
 },
 allows(path, method) {
  if (method === 'GET') return /^\/v1\/schedule-optimizer\/simulation\?term=[^&#]+&demandPct=\d+&roomOutage=[^&#]*$/.test(path)
  return method === 'POST' && ([unit('scenario-approval').api.path, unit('scheduler-handoff').api.path].includes(path) || /^\/v1\/platform\/proposals\/[^/?#]+\/(approve|reject)$/.test(path))
 },
 render(id, body, state) {
  const t = copy(state), data = body.data ?? body
  if (id === rooms.id) return ''
  if ((id === scenario.id || id === 'detail') && !validScenario(data)) return html`<p>${say(state, 'read.scenarioUnavailable')}</p>`
  if (id === scenario.id || id === 'detail') return html`${outcome(state)}<h3>${data.basis === 'modeled' ? t.modeled : t.observed}</h3>${id === scenario.id && completeScenario(data) ? renderScenarioConnected(state, data, state.detail?.status === 'loaded' && !state.detail.stale && validScenario(bodyOf(state.detail)) ? bodyOf(state.detail) : null) : renderApiRecord(display(data, state.preferences), 0, state.preferences)}<p>${t.noPublish}</p>${id === scenario.id ? html`${gateNote(state)}${state.viewState?.schedulerReturnedDraft ? html`<p role="status" data-returned-draft>${say(state, 'decisions.drafted')}</p>` : ''}${confirmation(state)}` : ''}
   ${state.actor?.roles?.includes('scheduler') && ready(state, scenario.id) && validScenario(data) ? html`${id === scenario.id ? html`<form data-form="scheduler-simulate"><label>${t.term}<input name="term" value="${data.term}" readonly /></label><label>${t.demand}<input name="demandPct" type="number" min="${DEMAND_RANGE.min}" max="${DEMAND_RANGE.max}" step="1" value="${state.viewState?.schedulerAssumptions?.demandPct ?? 100}" required /></label>${roomPicker(state)}<button class="btn" type="submit">${t.simulate}</button></form>` : ''}${scenarioReady(state) && selected(state) && snapshot(selected(state)) === snapshot(data) ? approvalForm(data, state) : ''}` : ''}`
  if (id === gate.id) return html`${gateNote(state)}${renderGateConnected(state, rows(state), validGate(data) ? data : null)}`
  if (id === requests.id) return html`${outcome(state)}${(Array.isArray(data.proposals) ? data.proposals : []).filter(scheduling).map(item => card(item, state, false))}<p>${t.noPublish}</p>`
  if (id === inbox.id) return html`${outcome(state)}${gateNote(state)}<p>${t.noPublish}</p>${rows(state).length ? rows(state).map(item => card(item, state, ready(state, inbox.id) && (bodyOf(state.resources[inbox.id])?.queue ?? []).some(queued => queued.id === item.id && queued.revision === item.revision) || ready(state, inbox.id) && state.role === 'registrar' && item.status === 'approved')) : html`<p>${say(state, 'decisions.empty')}</p>`}<footer>${say(state, 'decisions.privacy')}</footer>`
 },
 bindings: {
 click: { 'scheduler-return-draft': async (store, el) => {
   const state = store.getState(), actor = state.actor
   if (state.role !== 'scheduler' || !actor?.roles?.includes('scheduler') || !ready(state, inbox.id)) return { ok: false, code: 'NOT_READY' }
   const item = rows(state).find(item => item.id === el.dataset.id && item.revision === el.dataset.revision && schedulingKind(item) === 'returned')
   const payload = item?.steps?.find(step => step.workUnitId === unit('scenario-approval').id)?.payload
   if (!payload || typeof payload.term !== 'string' || !Number.isInteger(payload.demandPct) || payload.demandPct < DEMAND_RANGE.min || payload.demandPct > DEMAND_RANGE.max || !(payload.roomOutage == null || typeof payload.roomOutage === 'string' && payload.roomOutage.length <= 80)) return { ok: false, code: 'INVALID_ASSUMPTIONS' }
   store.navigate('scenario')
   await store.load()
   const current = store.getState()
   if (current.actor !== actor || current.role !== 'scheduler' || !ready(current, scenario.id) || !roomRows(current) || bodyOf(current.resources[scenario.id])?.term !== payload.term) return { ok: false, code: 'NOT_READY' }
   return store.setViewState({ schedulerSend: null, schedulerReturnedDraft: true, schedulerAssumptions: { demandPct: '100', roomOutage: '' } })
  }, 'scheduler-gate-exception': store => {
   const state = store.getState(), data = selected(state), descriptor = gateOf(state)
   if (state.role !== 'scheduler' || !state.actor?.roles?.includes('scheduler') || !ready(state, scenario.id) || !ready(state, gate.id) || !validGate(descriptor)) return { ok: false, code: 'NOT_READY' }
   const draft = gateExceptionText(state, data, descriptor.gate)
   return draft === null ? { ok: false, code: 'NOT_READY' } : store.setViewState({ schedulerExceptionDraft: draft })
  }, 'scheduler-cancel': store => store.setViewState({ schedulerSend: null }) },
 change: { 'scheduler-gate-exception-edit': (store, el) => {
   const state = store.getState()
   if (state.role !== 'scheduler' || !state.actor?.roles?.includes('scheduler') || typeof state.viewState?.schedulerExceptionDraft !== 'string' || typeof el.value !== 'string' || el.value.length > 2000) return { ok: false, code: 'NOT_READY' }
   return store.setViewState({ schedulerExceptionDraft: el.value })
  }, 'scheduler-room-search': (store, el) => { const form = el.closest('form'); return store.setViewState({ schedulerRoomSearch: String(el.value).slice(0, 80), schedulerAssumptions: { demandPct: field(form, 'demandPct'), roomOutage: field(form, 'roomOutage') }, schedulerSend: null }) } },
 submit: {
  'scheduler-simulate': (store, form) => {
   const state = store.getState(), demand = Number(field(form, 'demandPct')), term = field(form, 'term'), room = field(form, 'roomOutage')
   if (!state.actor?.roles?.includes('scheduler') || !ready(state, scenario.id)) return { ok: false, code: 'NOT_READY' }
   if ((room && !roomRows(state)?.some(item => item.id === room)) || term !== bodyOf(state.resources[scenario.id])?.term || !Number.isInteger(demand) || demand < DEMAND_RANGE.min || demand > DEMAND_RANGE.max || room.length > 80) return { ok: false, code: 'INVALID_ASSUMPTIONS' }
   store.setViewState({ schedulerSend: null, schedulerReturnedDraft: false, schedulerGateAssumptions: { term, demandPct: demand, roomOutage: room || null }, schedulerAssumptions: { demandPct: String(demand), roomOutage: room } })
   return store.loadDetail(`${unit('simulation').api.path}?${new URLSearchParams({ term, demandPct: String(demand), roomOutage: room })}`)
  },
  'scheduler-propose': (store, form) => {
   const state = store.getState(), data = selected(state), rationale = field(form, 'rationale')
   if (!state.actor?.roles?.includes('scheduler') || !scenarioReady(state) || !data) return { ok: false, code: 'NOT_READY' }
   if (form.dataset.snapshot !== snapshot(data)) return { ok: false, code: 'SCENARIO_CHANGED' }
   if (rationale.length < 3 || rationale.length > 2000) return { ok: false, code: 'RATIONALE_REQUIRED' }
   return store.setViewState({ schedulerSend: { snapshot: snapshot(data), gateSnapshot: JSON.stringify(gateOf(state)), rationale } })
  },
  'scheduler-confirm': (store, form) => {
   const state = store.getState(), data = selected(state), pending = state.viewState?.schedulerSend
   if (!state.actor?.roles?.includes('scheduler') || !scenarioReady(state) || !data || !pending) return { ok: false, code: 'NOT_READY' }
   if (form.dataset.snapshot !== snapshot(data) || pending.snapshot !== snapshot(data) || pending.gateSnapshot !== JSON.stringify(gateOf(state))) return { ok: false, code: 'SCENARIO_CHANGED' }
   const actor = state.actor
   const result = once(store, unit('scenario-approval').api.path, { rationale: pending.rationale, payload: assumptions(data) })
   const clear = () => { if (store.getState().actor === actor) store.setViewState({ schedulerSend: null }) }
   result.then(clear, clear)
   return result
  },
  'scheduler-decision': (store, form, event) => {
   const state = store.getState(), action = event.submitter?.value, rationale = field(form, 'rationale')
   if (!['scheduler', 'registrar'].some(role => state.actor?.roles?.includes(role)) || !ready(state, inbox.id)) return { ok: false, code: 'NOT_READY' }
   const item = (bodyOf(state.resources[inbox.id])?.queue ?? []).filter(scheduling).find(item => item.id === form.dataset.id && item.revision === form.dataset.revision && item.status === 'awaiting_approval')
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
export const schedulerPlatform = role => Object.freeze({ roles: [role], domain: schedulerApi,
 sections: { ...(role === 'scheduler' ? { 'scheduler-home': { render: renderSchedulerHome } } : {}), 'scenario-gate': { render: state => html`<section class="card"><h2>${say(state, 'gate.title')}</h2>${state.role === 'scheduler' ? renderGateReview(state, { result: ready(state, scenario.id) ? selected(state) : null, gate: ready(state, gate.id) && validGate(gateOf(state)) ? gateOf(state).gate : null, canSend: scenarioReady(state), draft: state.viewState?.schedulerExceptionDraft }) : gateNote(state)}${ready(state, inbox.id) ? renderGateConnected(state, rows(state), ready(state, gate.id) && validGate(gateOf(state)) ? gateOf(state) : null) : html`<p>${say(state, 'read.requestsUnavailable')}</p>`}</section>` } },
 // Keep existing target/resource discovery order; Home quietly loads their existing authorized evidence.
 routes: role === 'scheduler' ? { scenario: [scenario, { ...gate, quiet: true }, rooms, requests], inbox: [inbox, { ...gate, quiet: true }], 'scenario-gate': [{ ...gate, quiet: true }, { ...inbox, quiet: true }, { ...scenario, quiet: true }, rooms], 'scheduler-home': [scenario, gate, rooms, requests, inbox].map(read => ({ ...read, quiet: true })) } : { inbox: [inbox, { ...gate, quiet: true }], 'scenario-gate': [{ ...gate, quiet: true }, { ...inbox, quiet: true }] } })
