import { decisionCard, html } from '@highered/shared-ui'
import { renderApiRecord } from '@highered/ui-kernel'

// Inventory: pipeline/targets read authorized cohorts; campaign requests and
// decisions use governed proposals. Target rules, draft editing and sending
// have no connected operation here and never call the demonstration actions.
const resource = (id, label, path) => Object.freeze({ id, label, path })
const cohort = resource('recruiting-cohort', 'Consent-aware pipeline', '/v1/recruiting/cohort')
/** The one platform read behind the pipeline, the targets and the connected Cohorts screen: the prospects the server holds, counted by stage. */
export const recruitingCohortRead = cohort
const proposals = resource('recruiting-proposals', 'Your campaign proposals', '/v1/platform/proposals')
const inbox = resource('recruiting-inbox', 'Decisions', '/v1/platform/inbox')
export const recruitingResources = Object.freeze({
  recruiter: { pipeline: [cohort], campaigns: [proposals], targets: [cohort] },
  'enrollment-manager': { inbox: [inbox], targets: [inbox] },
  'talent-lead': { inbox: [inbox], targets: [inbox] },
})
const text = {
 en: { counts: 'Audience counts come from the server. Duplicate and unconsented contacts are excluded there.', target: 'Target kind reference', channel: 'Channel', inspect: 'Inspect authorized audience', limits: 'Target filters, channels and approval limits cannot be edited through the connected API.', authority: 'Only the server determines the audience and its approval route.', goal: 'Campaign goal', propose: 'Propose a campaign', submit: 'Submit proposal', noSend: 'Message editing and direct sending have no connected operation. A proposal does not send a message.', decisions: 'The server assigns campaign decisions to this office and checks the audience again at approval.', empty: 'No campaign decisions are waiting.', recent: 'Decided', reason: 'Reason for decision', approve: 'Approve request', reject: 'Reject request', result: 'Server response', separate: 'Approval and sending are separate.' },
 es: { counts: 'Los recuentos de audiencia provienen del servidor. Allí se excluyen contactos duplicados o sin consentimiento.', target: 'Referencia del tipo de destinatario', channel: 'Canal', inspect: 'Consultar audiencia autorizada', limits: 'Los filtros, canales y límites de aprobación no se pueden editar mediante la API conectada.', authority: 'Solo el servidor determina la audiencia y quién debe aprobarla.', goal: 'Objetivo de la campaña', propose: 'Proponer una campaña', submit: 'Enviar propuesta', noSend: 'La edición y el envío directo no tienen una operación conectada. Una propuesta no envía ningún mensaje.', decisions: 'El servidor asigna las decisiones a esta oficina y vuelve a comprobar la audiencia al aprobar.', empty: 'No hay decisiones de campañas pendientes.', recent: 'Decididas', reason: 'Motivo de la decisión', approve: 'Aprobar solicitud', reject: 'Rechazar solicitud', result: 'Respuesta del servidor', separate: 'La aprobación y el envío son pasos separados.' },
}
const copy = state => text[state.preferences?.language?.split('-')[0]] || text.en
const units = item => Array.isArray(item?.workUnitIds) ? item.workUnitIds : (item?.steps || []).map(step => step.workUnitId)
const campaign = item => units(item).includes('highered.recruiting.campaign')
const field = (form, name) => String(form.elements.namedItem(name)?.value ?? '').trim()
const dataOf = read => read?.data?.data ?? read?.data
const displayCounts = (value, preferences) => {
 if (typeof value === 'number' && Number.isFinite(value)) return new Intl.NumberFormat(preferences.locale).format(value)
 if (Array.isArray(value)) return value.map(item => displayCounts(item, preferences))
 if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, displayCounts(item, preferences)]))
 return value
}
const ready = (state, id) => {
 const read = state.resources[id], body = dataOf(read)
 const shape = id === proposals.id ? Array.isArray(body?.proposals) : id === inbox.id ? Array.isArray(body?.queue) : body?.found === true
 return shape && state.identity.status === 'loaded' && read?.status === 'loaded' && !read.stale && state.connection.online && !state.connection.needsRefresh && !state.connection.uncertain
}
const outcomes = new WeakMap(), held = new WeakMap()
const once = (store, path, body) => {
 const actor = store.getState().actor
 let calls = held.get(store)
 if (!calls) { calls = new Map(); held.set(store, calls) }
 const key = JSON.stringify([actor?.id, store.getState().role, path, body])
 if (!calls.has(key)) calls.set(key, Promise.resolve(store.change(path, body)).then(async response => {
  if (store.getState().actor === actor) { outcomes.set(actor, response); await store.load() }
  if (response?.status >= 400 && response.status < 500) calls.delete(key)
  return response
 }))
 return calls.get(key)
}
const outcome = state => {
 const response = outcomes.get(state.actor), t = copy(state)
 return response ? html`<section role="status"><h3>${t.result}</h3>${renderApiRecord(response.body?.proposal ? { id: response.body.proposal.id, status: response.body.proposal.status } : { code: response.body?.error?.code || response.code || 'NOT_CONFIRMED' }, 0, state.preferences)}<p>${t.separate}</p></section>` : ''
}
const card = (item, state, review = false) => {
 const t = copy(state)
 return decisionCard({
  id: item.id, title: item.intent?.goal || item.id, headingLevel: 3,
  body: renderApiRecord({ id: item.id, status: item.status, workUnitIds: units(item), decision: item.decision, delivery: item.delivery }, 0, state.preferences),
  withForm: Boolean(review && item.status === 'awaiting_approval' && item.revision), form: { kind: 'recruiting-decision', data: { id: item.id, revision: item.revision }, minlength: 3, maxlength: 2000 },
  reasonId: `recruiting-reason-${item.id}`, reasonName: 'rationale', reasonLabel: t.reason,
  actions: [{ id: 'approve', label: t.approve, kind: 'approve' }, { id: 'reject', label: t.reject, kind: 'decline' }],
 })
}
export const recruitingApi = Object.freeze({
 allows(path, method) {
  if (method === 'GET') return /^\/v1\/recruiting\/cohort\?targetKind=[a-z0-9-]+&channel=(email|sms)$/.test(path)
  return method === 'POST' && (path === '/v1/recruiting/campaign' || /^\/v1\/platform\/proposals\/[^/?#]+\/(approve|reject)$/.test(path))
 },
 render(id, body, state) {
  const t = copy(state), data = body.data ?? body
  const counts = Object.fromEntries(Object.entries(data).filter(([key]) => ['found', 'size', 'excludedDuplicates', 'excludedNoConsent', 'pool', 'approval', 'pipeline', 'byStage', 'targetKind', 'channel', 'message'].includes(key)))
  if (id === cohort.id || id === 'detail') return html`${renderApiRecord(displayCounts(counts, state.preferences), 0, state.preferences)}<p>${t.counts}</p><p>${t.authority}</p>
   ${id === cohort.id && ready(state, id) ? html`<form data-form="recruiting-target"><label>${t.target}<input name="targetKind" required pattern="[a-z0-9-]+" maxlength="80" /></label><label>${t.channel}<select name="channel"><option value="email">Email</option><option value="sms">SMS</option></select></label><button class="btn" type="submit">${t.inspect}</button></form>` : ''}<p role="status">${t.limits}</p>`
  if (id === proposals.id) return html`${outcome(state)}${(data.proposals || []).filter(campaign).map(item => card(item, state))}
   ${ready(state, id) && state.actor?.roles?.includes('recruiter') ? html`<form data-form="recruiting-campaign"><h3>${t.propose}</h3><label>${t.target}<input name="targetKind" required pattern="[a-z0-9-]+" maxlength="80" /></label><label>${t.goal}<textarea name="summary" required minlength="3" maxlength="500"></textarea></label><button class="btn" type="submit">${t.submit}</button></form>` : ''}<p role="status">${t.noSend}</p>`
  if (id === inbox.id) {
   const waiting = (data.queue || []).filter(campaign), recent = (data.recent || []).filter(campaign)
   return html`${outcome(state)}<p>${t.decisions}</p>${waiting.length ? waiting.map(item => card(item, state, ready(state, id))) : html`<p>${t.empty}</p>`}${recent.length ? html`<h3>${t.recent}</h3>${recent.map(item => card(item, state))}` : ''}<p>${t.separate}</p>${state.route === 'targets' ? html`<p role="status">${t.limits}</p>` : ''}`
  }
 },
 bindings: { submit: {
  'recruiting-target': (store, form) => {
   const state = store.getState()
   if (!state.actor?.roles?.includes('recruiter')) return { ok: false, code: 'ROLE_REQUIRED' }
   if (!ready(state, cohort.id)) return { ok: false, code: 'NOT_READY' }
   const target = field(form, 'targetKind'), channel = field(form, 'channel')
   if (!/^[a-z0-9-]{1,80}$/.test(target) || !['email', 'sms'].includes(channel)) return { ok: false, code: 'INVALID_TARGET' }
   return store.loadDetail(`/v1/recruiting/cohort?targetKind=${target}&channel=${channel}`)
  },
  'recruiting-campaign': (store, form) => {
   const state = store.getState()
   if (!state.actor?.roles?.includes('recruiter')) return { ok: false, code: 'ROLE_REQUIRED' }
   if (!ready(state, proposals.id)) return { ok: false, code: 'NOT_READY' }
   const targetKind = field(form, 'targetKind'), summary = field(form, 'summary')
   if (!/^[a-z0-9-]{1,80}$/.test(targetKind) || summary.length < 3 || summary.length > 500) return { ok: false, code: 'INVALID_CAMPAIGN' }
   return once(store, '/v1/recruiting/campaign', { summary, payload: { targetKind } })
  },
  'recruiting-decision': (store, form, event) => {
   const state = store.getState(), action = event.submitter?.value
   if (!['enrollment-manager', 'talent-lead'].some(role => state.actor?.roles?.includes(role))) return { ok: false, code: 'ROLE_REQUIRED' }
   if (!ready(state, inbox.id)) return { ok: false, code: 'NOT_READY' }
   if (!['approve', 'reject'].includes(action)) return { ok: false, code: 'INVALID_ACTION' }
   const item = dataOf(state.resources[inbox.id]).queue.find(proposal => proposal.id === form.dataset.id && campaign(proposal))
   if (!item || item.status !== 'awaiting_approval' || item.revision !== form.dataset.revision) return { ok: false, code: 'PROPOSAL_CHANGED' }
   const rationale = field(form, 'rationale')
   if (rationale.length < 3 || rationale.length > 2000) return { ok: false, code: 'RATIONALE_REQUIRED' }
   return once(store, `/v1/platform/proposals/${encodeURIComponent(item.id)}/${action}`, { rationale, baseRevision: item.revision })
  },
 } },
})
