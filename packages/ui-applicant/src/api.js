import { html, raw, button } from '@highered/shared-ui'
import { renderApiRecord } from '@highered/ui-kernel'
import { createLifecycleApi, lifecycleResources, LIFECYCLE_API_ACTIONS } from '@highered/ui-lifecycle'
// Existing lifecycle self-service routes authorize the platform student account.
// This experience does not rename an applicant identity or grant a runtime role.
const ACCOUNT_ROLES = Object.freeze(['student'])

// Inventory before implementation: application, evidence, offer, aid, onboarding
// and registration use governed lifecycle units and private notice receipts.
const actions = ['submitApplication', 'respondAid', 'uploadItem', 'acceptOffer', 'declineOffer', 'respondLoan', 'completeStep', 'register']
const transport = createLifecycleApi({ actions, notices: true })
const notices = { id: 'applicant-notification-preferences', label: 'Private decision notices', path: '/v1/platform/notifications/inbox' }
export const applicantResources = Object.freeze({
  journey: ['admissions.application-status', 'admissions.requirements', 'enrollment.offer', 'enrollment.matriculation', 'student-aid.aid-summary', 'student-aid.disbursement', 'registration.schedule'].map(id => lifecycleResources[id]),
  notices: [notices],
})
const messages = {
  en: {
    request: 'Submit request', reason: 'Reason', proposal: 'This submits a proposal. Only a refreshed server record confirms a lifecycle change.',
    gaps: 'Requests use the current server revision. Approval and execution are separate.',
    notices: 'Private decision notices. A read receipt records that you read a notice; it does not approve or execute a request.', markRead: 'Mark notice read',
    result: 'Server response',
    actions: { submitApplication: 'Submit an application for review', respondAid: 'Respond to the whole aid package', uploadItem: 'Request evidence review', acceptOffer: 'Request offer acceptance', declineOffer: 'Request offer decline', respondLoan: 'Request a loan decision', completeStep: 'Request onboarding completion', register: 'Request registration change' },
    fields: { term: 'Term code', intendedMajor: 'Intended program', aidYear: 'Aid year', evidenceRef: 'Existing evidence reference', loanId: 'Loan reference', decision: 'Decision', amount: 'Amount when reducing', taskId: 'Onboarding task reference', sectionId: 'Section reference', operation: 'Change' },
    options: { accept: 'Accept', reduce: 'Reduce', decline: 'Decline', add: 'Add', drop: 'Drop', swap: 'Swap' },
  },
  es: {
    request: 'Enviar solicitud', reason: 'Motivo', proposal: 'Esto envía una propuesta. Solo un registro actualizado del servidor confirma un cambio en el proceso.',
    gaps: 'Las solicitudes usan la revisión actual del servidor. La aprobación y la ejecución son pasos separados.',
    notices: 'Avisos privados de decisiones. La confirmación de lectura no aprueba ni ejecuta una solicitud.', markRead: 'Marcar aviso como leído',
    result: 'Respuesta del servidor',
    actions: { submitApplication: 'Enviar solicitud para revisión', respondAid: 'Responder al paquete completo de ayuda', uploadItem: 'Solicitar revisión de evidencia', acceptOffer: 'Solicitar aceptación de oferta', declineOffer: 'Solicitar rechazo de oferta', respondLoan: 'Solicitar una decisión sobre préstamo', completeStep: 'Solicitar finalización de incorporación', register: 'Solicitar un cambio de inscripción' },
    fields: { term: 'Código del período', intendedMajor: 'Programa previsto', aidYear: 'Año de ayuda', evidenceRef: 'Referencia de evidencia existente', loanId: 'Referencia del préstamo', decision: 'Decisión', amount: 'Importe al reducir', taskId: 'Referencia de tarea de incorporación', sectionId: 'Referencia de sección', operation: 'Cambio' },
    options: { accept: 'Aceptar', reduce: 'Reducir', decline: 'Rechazar', add: 'Agregar', drop: 'Eliminar', swap: 'Intercambiar' },
  },
}
const copy = state => messages[state.preferences?.language?.split('-')[0]] || messages.en
const ready = (state, id, action) => {
  const read = state.resources[id], data = read?.data?.data ?? read?.data
  return state.identity.status === 'loaded' && state.actor?.roles?.some(role => ACCOUNT_ROLES.includes(role)) && ((action === 'submitApplication' && read?.status === 'no-result' && data?.found === false && data?.revision === 'absent') || read?.status === 'loaded' || (action === 'uploadItem' && read?.status === 'partial' && data?.found === true && typeof data.applicationId === 'string' && !data.partial)) && (action === 'register' || typeof data?.revision === 'string') && (action !== 'submitApplication' || data?.found === false) && !read.stale && data && data.loaded !== false && !data.notLoaded && state.connection.online && !state.connection.needsRefresh && !state.connection.uncertain
}
const displayRecord = (value, preferences, key = '', currency, depth = 0) => {
  if (depth > 6) return value
  if (typeof value === 'number' && Number.isFinite(value)) return /Cents$/.test(key) && currency ? new Intl.NumberFormat(preferences.locale, { style: 'currency', currency }).format(value / 100) : new Intl.NumberFormat(preferences.locale).format(value)
  if (typeof value === 'string' && /At$|deadline|date$/i.test(key) && /^\d{4}-\d\d-\d\d(?:T|$)/.test(value) && Number.isFinite(Date.parse(value))) return new Intl.DateTimeFormat(preferences.locale, { dateStyle: 'medium', ...(value.includes('T') ? { timeStyle: 'short' } : {}), timeZone: value.includes('T') ? preferences.timeZone || 'UTC' : 'UTC' }).format(new Date(value))
  if (Array.isArray(value)) return value.map(item => displayRecord(item, preferences, key, currency, depth + 1))
  if (value && typeof value === 'object') {
    const declared = value.currency || value.currencyCode
    const denomination = typeof declared === 'string' && /^[A-Z]{3}$/.test(declared) ? declared : currency
    return Object.fromEntries(Object.entries(value).map(([field, item]) => [field, displayRecord(item, preferences, field, denomination, depth + 1)]))
  }
  return value
}
const outcomes = new WeakMap()
export const applicantApi = Object.freeze({
  allows: transport.allows,
  render(id, body, state) {
    const t = copy(state), response = outcomes.get(state.actor)
    return html`${id === notices.id ? '' : renderApiRecord(displayRecord(body.data ?? body, state.preferences), 0, state.preferences)}
      <p role="status">${id === notices.id ? t.notices : t.gaps}</p>
      ${id === notices.id ? (body.notices || []).map(notice => html`<article>${renderApiRecord(displayRecord(notice, state.preferences), 0, state.preferences)}${!notice.readAt ? html`${button({ label: t.markRead, type: 'submit', data: { action: 'applicant-notice-read', id: notice.id } })}` : ''}</article>`) : ''}
      ${response ? html`<section role="status"><h3>${t.result}</h3>${renderApiRecord(response.body?.proposal ? { id: response.body.proposal.id, status: response.body.proposal.status } : { code: response.body?.error?.code || response.code || 'NOT_CONFIRMED' }, 0, state.preferences)}</section>` : ''}
      ${actions.filter(action => LIFECYCLE_API_ACTIONS[action].resource === id && ready(state, id, action)).map(action => html`<form class="card" data-form="applicant-proposal" data-operation="${action}">
        <h3>${t.actions[action]}</h3><p>${t.proposal}</p>
        ${(LIFECYCLE_API_ACTIONS[action].fields || []).map(field => html`<label>${t.fields[field.name]}${field.options ? html`<select name="${field.name}">${field.options.map(value => html`<option value="${value}">${t.options[value]}</option>`)}</select>` : html`<input name="${field.name}" maxlength="200" ${field.optional ? '' : raw('required')} />`}</label>`)}
        <label for="applicant-reason-${action}">${t.reason}</label><textarea id="applicant-reason-${action}" name="rationale" required minlength="3" maxlength="2000"></textarea>${button({ label: t.request, type: 'submit' })}
      </form>`)}`
  },
  renderEmpty(id, body, state) { return this.render(id, body, state) },
  bindings: { click: { 'applicant-notice-read': async (store, el) => {
    const state = store.getState(), actor = state.actor
    const notice = state.resources[notices.id]?.data?.notices?.find(item => item.id === el.dataset.id && !item.readAt)
    if (!notice || state.resources[notices.id].stale || !state.connection.online || state.connection.needsRefresh || state.connection.uncertain) return { ok: false, code: 'NOT_READY' }
    const result = await store.change(`/v1/platform/notifications/inbox/${encodeURIComponent(notice.id)}/read`, {})
    if (store.getState().actor === actor) await store.load()
    return result
  } }, submit: {
    'applicant-proposal': async (store, form) => {
      const action = form.dataset.operation, state = store.getState(), actor = state.actor
      if (!actions.includes(action)) return { ok: false, code: 'NOT_AVAILABLE' }
      if (!ready(state, LIFECYCLE_API_ACTIONS[action].resource, action)) return { ok: false, code: 'NOT_READY' }
      const values = Object.fromEntries(['rationale', ...(LIFECYCLE_API_ACTIONS[action].fields || []).map(field => field.name)].map(name => [name, String(form.elements.namedItem(name)?.value || '').trim()]))
      const read = state.resources[LIFECYCLE_API_ACTIONS[action].resource]
      if (action !== 'register') values.expectedRevision = (read.data?.data ?? read.data).revision
      const response = await transport.submit(store, action, values)
      if (store.getState().actor === actor) { outcomes.set(actor, response); await store.load() }
      return response
    },
  } },
})
export const applicantPlatform = Object.freeze({ roles: ACCOUNT_ROLES, routes: applicantResources, domain: applicantApi })
