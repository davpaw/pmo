import { button, decisionCard, html, lookupInput } from '@highered/shared-ui'
import { renderApiRecord } from '@highered/ui-kernel'
import { SMALL_CASE_COUNT } from '@highered/student-support'
import { CARD_STAGES } from '@highered/student-id'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'

// Inventory: authorized case/credential/profile lookups, aggregate routing/card
// production and review schedules; governed requests, office decisions and
// canonical execution. Rule editing and a complete department certification
// roster have no read/write API, so they remain explicitly unavailable.
const unit = key => GW_MCP_WORK_UNIT_REGISTRY.find(item => item.id === `highered.${key.replace(/^student-id\./, 'identity.')}`)
const resource = key => ({ id: key, label: unit(key).label, path: unit(key).api.path })
const inbox = { id: 'services-inbox', label: 'Service decisions', path: '/v1/platform/inbox' }
const requests = { id: 'services-requests', label: 'Service requests', path: '/v1/platform/proposals' }
const roles = { 'support-coach': 'support-coach', 'id-office': 'id-office', 'department-admin': 'department-admin', 'access-admin': 'access-admin' }
const personal = { 'support-coach': 'support.case-status', 'id-office': 'student-id.credential-status', 'department-admin': 'people.profile', 'access-admin': 'people.profile' }
const SUBJECT_SUGGESTIONS = Object.freeze(['person-1', 'student-1', 'staff-1'])
const ACCESS_REASON_SUGGESTIONS = Object.freeze(['Review assigned service record', 'Credential verification', 'Department access review'])
const operations = {
 'support.referral': { fields: ['caseId', 'summary'] },
 'support.case-route': { fields: ['caseId'] },
 'student-id.replacement': { fields: ['summary'] },
 'student-id.access-issue': { fields: ['system', 'summary'] },
 'student-id.card-advance': { fields: ['to', 'evidenceRef'] },
 'people.role-request': { fields: ['role', 'scope', 'action'] },
 'people.access-review': { fields: ['scope'] },
 'people.role-decision': { fields: ['assignmentId', 'decision'] },
}
const byRole = {
 'support-coach': ['support.referral', 'support.case-route'],
 'id-office': ['student-id.replacement', 'student-id.access-issue', 'student-id.card-advance'],
 'department-admin': ['people.role-request', 'people.access-review'],
 'access-admin': ['people.role-decision', 'people.access-review'],
}
const relevant = (proposal, state) => (proposal.workUnitIds || proposal.steps?.map(step => step.workUnitId) || []).some(id => [...(byRole[state.role] || []), ...(state.role === 'access-admin' ? ['people.role-request', 'people.access-certification'] : [])].some(key => id === unit(key).id))
const words = {
 en: { subject: 'Person record reference', access: 'Reason for access', read: 'Read authorized record', reason: 'Reason', send: 'Submit request', approve: 'Approve', reject: 'Decline', execute: 'Execute approved request', explanation: 'These controls submit governed proposals. Approval and execution are separate. The owning service checks current authorization, consent and record state; refreshed records establish the outcome. Execution requires a verified second factor.', gaps: 'Editing case-wait, required-system, separation and review-cadence rules has no connected operation. A complete department certification roster is not exposed, so this client cannot certify a department from a partial profile.', records: 'Read a person’s current authorized record before requesting a change. Only references and reasons are submitted; no local role, case or card state is changed.', result: 'Server response', empty: 'No relevant service requests are available.', caseId: 'Current case reference', summary: 'Request summary', system: 'Access system', to: 'Actual next production stage', evidenceRef: 'Production evidence reference', role: 'Role identifier supplied by People', scope: 'Department scope', action: 'Requested access change', assignmentId: 'Pending assignment reference supplied by People', decision: 'Decision', grant: 'Grant', remove: 'Remove', deny: 'Deny', hidden: 'fewer than 5' },
 es: { subject: 'Referencia del registro de persona', access: 'Motivo del acceso', read: 'Consultar registro autorizado', reason: 'Motivo', send: 'Enviar solicitud', approve: 'Aprobar', reject: 'Rechazar', execute: 'Ejecutar solicitud aprobada', explanation: 'Estos controles envían propuestas sujetas a aprobación. La aprobación y la ejecución son pasos separados. El servicio responsable comprueba la autorización, el consentimiento y el estado actual; los registros actualizados establecen el resultado. La ejecución requiere un segundo factor verificado.', gaps: 'La edición de reglas de espera, sistemas requeridos, separación y frecuencia de revisión no tiene una operación conectada. No se expone la lista completa del departamento, por lo que no se puede certificar con un perfil parcial.', records: 'Consulte el registro autorizado vigente antes de solicitar un cambio. Solo se envían referencias y motivos; no se modifica ningún rol, caso ni tarjeta localmente.', result: 'Respuesta del servidor', empty: 'No hay solicitudes de servicios pertinentes.', caseId: 'Referencia del caso actual', summary: 'Resumen de solicitud', system: 'Sistema de acceso', to: 'Siguiente etapa real de producción', evidenceRef: 'Referencia de evidencia de producción', role: 'Identificador del rol proporcionado por People', scope: 'Departamento', action: 'Cambio de acceso solicitado', assignmentId: 'Referencia de asignación pendiente proporcionada por People', decision: 'Decisión', grant: 'Conceder', remove: 'Eliminar', deny: 'Denegar', hidden: 'menos de 5' },
}
const copy = state => words[state.preferences?.language?.split('-')[0]] || words.en
const bodyOf = read => read?.data?.data ?? read?.data
const ready = (state, read) => state.actor?.roles?.includes(roles[state.role]) && state.identity.status === 'loaded' && read?.status === 'loaded' && !read.stale && state.connection.online && !state.connection.needsRefresh && !state.connection.uncertain
const field = (form, name) => String(form.elements.namedItem(name)?.value || '').trim()
const contexts = new WeakMap(), outcomes = new WeakMap(), held = new WeakMap()
const choices = (field, data) => ({ action: ['grant', 'remove'], decision: ['approve', 'deny'], to: CARD_STAGES.filter(stage => stage !== 'awaiting-photo'), system: (data.access || []).map(entry => entry.system) })[field]
const once = (store, path, body) => {
 const actor = store.getState().actor, role = store.getState().role
 let calls = held.get(store); if (!calls) { calls = new Map(); held.set(store, calls) }
 const key = JSON.stringify([actor.id, role, path, body])
 if (!calls.has(key)) calls.set(key, Promise.resolve(store.change(path, body)).then(async response => {
  if (store.getState().actor === actor && store.getState().role === role) { outcomes.set(actor, response); await store.load() }
  return response
 }))
 return calls.get(key)
}
const display = (value, state, key = '', aggregate = false, depth = 0) => {
 if (depth > 6) return value
 if (typeof value === 'number' && Number.isFinite(value)) return aggregate && /open|readyToRoute|awaitingConsent|staysWithCoach|expired|expiring|count|assignments|active|finished|stillWaiting|requested|printing|ready-for-pickup|activated/i.test(key) && value > 0 && value < SMALL_CASE_COUNT ? copy(state).hidden : new Intl.NumberFormat(state.preferences.locale).format(value)
 if (typeof value === 'string' && /At$|On$|asOf|date$/i.test(key) && /^\d{4}-\d\d-\d\d(?:T|$)/.test(value) && Number.isFinite(Date.parse(value))) return new Intl.DateTimeFormat(state.preferences.locale, { dateStyle: 'medium', timeZone: value.includes('T') ? state.preferences.timeZone || 'UTC' : 'UTC' }).format(new Date(value))
 if (Array.isArray(value)) return value.map(item => display(item, state, key, aggregate, depth + 1))
 if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, display(item, state, name, aggregate, depth + 1)]))
 return value
}
const aggregateProjection = (id, body) => {
 const data = body.data ?? body
 const pick = (value, names) => Object.fromEntries(names.filter(name => value?.[name] !== undefined).map(name => [name, value[name]]))
 if (id === 'support.case-routing') return { routing: pick(data.routing, ['open', 'readyToRoute', 'awaitingConsent', 'staysWithCoach', 'byModule']) }
 if (id === 'student-id.card-production') return { stages: (data.stages || []).filter(stage => CARD_STAGES.includes(stage)), queue: pick(data.queue, CARD_STAGES), waits: Object.fromEntries(Object.entries(data.waits || {}).filter(([key]) => ['photo', 'production', 'pickup', 'sync'].includes(key)).map(([key, value]) => [key, pick(value, ['recorded', 'finished', 'medianDays', 'stillWaiting', 'oldestWaitingDays'])])) }
 if (id === 'people.directory') return { entries: (data.entries || []).map(entry => pick(entry, ['name', 'role', 'scope'])) }
 if (id === 'people.review-schedule') return { rule: pick(data.rule, ['intervalDays', 'graceDays']), asOf: data.asOf, expired: data.expired, expiring: data.expiring, schedule: (data.schedule || []).map(entry => pick(entry, ['scope', 'active', 'lastCertifiedOn', 'dueOn', 'state'])) }
 return {}
}
const detail = state => {
 const context = contexts.get(state.actor), read = state.detail, data = bodyOf(read)
 return context?.role === state.role && read?.data?.workUnitId === unit(personal[state.role]).id && ready(state, read) && data?.found === true && !data.partial && !data.notLoaded ? { context, data } : null
}
export const servicesApi = Object.freeze({
 allows(path, method) {
  if (method === 'GET') return Object.values(personal).some(key => path.startsWith(`${unit(key).api.path}?`) && !path.includes('#'))
  return method === 'POST' && (Object.keys(operations).some(key => path === unit(key).api.path) || /^\/v1\/platform\/proposals\/[A-Za-z0-9_-]+\/(approve|reject|execute)$/.test(path))
 },
 render(id, body, state) {
  const t = copy(state), result = outcomes.get(state.actor), current = detail(state)
  const items = [...(body.queue || []), ...(body.recent || []), ...(body.proposals || [])].filter(item => relevant(item, state))
  return html`<p>${t.explanation}</p>${state.route === 'separation' || state.route === 'reviews' || state.route === 'routing' || state.route === 'credentials' ? html`<p role="status">${t.gaps}</p>` : ''}
   ${id === 'detail' ? html`${renderApiRecord(display(body.data ?? body, state), 0, state.preferences)}${current ? (byRole[state.role] || []).map(key => html`<form class="card" data-form="services-request" data-operation="${key}"><h3>${state.preferences.language?.startsWith('es') ? ({ 'support.referral': 'Solicitar derivación de apoyo', 'support.case-route': 'Aceptar transferencia con consentimiento', 'student-id.replacement': 'Solicitar reemplazo de identificación', 'student-id.access-issue': 'Informar problema de acceso', 'student-id.card-advance': 'Registrar etapa real de producción', 'people.role-request': 'Solicitar cambio de acceso', 'people.access-review': 'Solicitar revisión de acceso', 'people.role-decision': 'Decidir asignación pendiente' })[key] : unit(key).label}</h3><p>${t.records}</p>${operations[key].fields.map(name => html`<label>${t[name]}${choices(name, current.data) ? html`<select name="${name}">${choices(name, current.data).map(value => html`<option value="${value}">${t[value] || value}</option>`)}</select>` : html`<input name="${name}" required maxlength="200" />`}</label>`)}<label>${t.reason}<textarea name="rationale" required minlength="3" maxlength="2000"></textarea></label><button class="btn">${t.send}</button></form>`) : ''}` : id === inbox.id || id === requests.id ? html`${items.length ? items.map(item => {
    const open = ready(state, state.resources[id]) && item.revision && ['awaiting_approval', 'approved'].includes(item.status)
    return decisionCard({
      id: item.id, title: item.id, headingLevel: 3,
      body: html`${renderApiRecord({ status: item.status, decision: item.decision, delivery: item.delivery, effects: item.effects }, 0, state.preferences)}${open && item.status === 'approved' ? html`<form data-form="services-decision" data-id="${item.id}" data-revision="${item.revision}" data-resource="${id}">${button({ label: t.execute, type: 'submit', name: 'operation', value: 'execute' })}</form>` : ''}`,
      withForm: Boolean(open && item.status !== 'approved'), form: { kind: 'services-decision', data: { id: item.id, revision: item.revision, resource: id }, minlength: 3, maxlength: 2000 },
      reasonId: `services-reason-${item.id}`, reasonName: 'rationale', reasonLabel: t.reason,
      actions: [{ id: 'approve', label: t.approve, kind: 'approve' }, { id: 'reject', label: t.reject, kind: 'decline' }],
    })
  }) : html`<p>${t.empty}</p>`}` : html`${renderApiRecord(display(aggregateProjection(id, body), state, '', true), 0, state.preferences)}<p>${t.records}</p>${ready(state, state.resources[id]) ? html`<form data-form="services-lookup"><label>${t.subject}${lookupInput({ id: `services-subject-${id}`, name: 'subject', required: true, maxlength: 100, options: SUBJECT_SUGGESTIONS, aiPrompt: 'Suggest a valid person record reference for this services lookup.' })}</label><label>${t.access}${lookupInput({ id: `services-access-reason-${id}`, name: 'accessReason', required: true, minlength: 3, maxlength: 500, options: ACCESS_REASON_SUGGESTIONS, aiPrompt: 'Suggest an appropriate access reason for this services lookup.' })}</label><button class="btn">${t.read}</button></form>` : ''}`}
   ${result ? html`<section role="status"><h3>${t.result}</h3>${renderApiRecord(result.body?.proposal ? { id: result.body.proposal.id, status: result.body.proposal.status } : { code: result.body?.error?.code || result.code || 'NOT_CONFIRMED' }, 0, state.preferences)}</section>` : ''}`
 },
 bindings: { submit: {
  'services-lookup': (store, form) => {
   const state = store.getState(), subject = field(form, 'subject'), accessReason = field(form, 'accessReason')
   if (!state.actor?.roles?.includes(roles[state.role]) || !personal[state.role]) return { ok: false, code: 'ROLE_REQUIRED' }
   if (!subject || accessReason.length < 3 || accessReason.length > 500) return { ok: false, code: 'ACCESS_REASON_REQUIRED' }
   contexts.set(state.actor, { subject, accessReason, role: state.role })
   return store.loadDetail(`${unit(personal[state.role]).api.path}?${new URLSearchParams({ subject, accessReason })}`)
  },
  'services-request': (store, form) => {
   const state = store.getState(), key = form.dataset.operation, current = detail(state)
   if (!current || !(byRole[state.role] || []).includes(key)) return { ok: false, code: 'NOT_READY' }
   const rationale = field(form, 'rationale'); if (rationale.length < 3) return { ok: false, code: 'RATIONALE_REQUIRED' }
   const payload = {}
   for (const name of operations[key].fields) {
    const value = field(form, name), options = choices(name, current.data)
    if (!value || value.length > 200 || options && !options.includes(value)) return { ok: false, code: 'INVALID_INPUT' }
    payload[name] = value
   }
   if (key.startsWith('support.') && !(current.data.cases || []).some(item => item.id === payload.caseId && item.status !== 'closed')) return { ok: false, code: 'CASE_CHANGED' }
   if (key.startsWith('support.') && current.data.sharing?.mayShare === false) return { ok: false, code: 'CONSENT_REQUIRED' }
   return once(store, unit(key).api.path, { subject: current.context.subject, accessReason: current.context.accessReason, rationale, payload })
  },
  'services-decision': (store, form, event) => {
   const state = store.getState(), operation = event.submitter?.value, id = form.dataset.resource
   const body = bodyOf(state.resources[id]), item = [...(body?.queue || []), ...(body?.recent || []), ...(body?.proposals || [])].find(item => item.id === form.dataset.id && relevant(item, state))
   if (!ready(state, state.resources[id]) || !item || item.revision !== form.dataset.revision || !['approve', 'reject', 'execute'].includes(operation)) return { ok: false, code: 'PROPOSAL_CHANGED' }
   if (operation === 'execute' ? item.status !== 'approved' : item.status !== 'awaiting_approval' || item.facts?.requestedBy?.id === state.actor.id) return { ok: false, code: 'NOT_AVAILABLE' }
   const rationale = field(form, 'rationale'); if (operation !== 'execute' && rationale.length < 3) return { ok: false, code: 'RATIONALE_REQUIRED' }
   return once(store, `/v1/platform/proposals/${encodeURIComponent(item.id)}/${operation}`, { baseRevision: item.revision, ...(operation === 'execute' ? {} : { rationale }) })
  },
 } },
})
export const servicePlatform = role => {
 const aggregate = role === 'support-coach' ? resource('support.case-routing') : role === 'id-office' ? resource('student-id.card-production') : resource('people.directory')
 const schedule = resource('people.review-schedule')
 return { roles: [roles[role]], domain: servicesApi, routes: role === 'support-coach' ? { caseload: [aggregate, requests], routing: [aggregate, inbox] } : role === 'id-office' ? { credentials: [aggregate, inbox], production: [aggregate, requests] } : { access: [aggregate, requests], inbox: [inbox], separation: [schedule], reviews: [schedule, requests] } }
}
