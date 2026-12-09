import { html, lookupInput, raw } from '@highered/shared-ui'
import { renderApiRecord } from '@highered/ui-kernel'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'

const unit = (id) => {
  const found = GW_MCP_WORK_UNIT_REGISTRY.find(item => item.id === `highered.${id}`)
  if (!found) throw new Error(`Unknown lifecycle work unit: ${id}`)
  return found
}
const read = (id) => { const item = unit(id); return Object.freeze({ id, label: item.label, path: item.api.path }) }
export const lifecycleResources = Object.freeze(Object.fromEntries([
  'admissions.application-status', 'admissions.requirements', 'admissions.queue',
  'enrollment.offer', 'enrollment.matriculation', 'enrollment.yield-scenario',
  'student-aid.aid-summary', 'student-aid.disbursement', 'aid-eligibility.eligibility', 'registration.schedule',
].map(id => [id, read(id)])))
const SUBJECT_SUGGESTIONS = Object.freeze(['person-1', 'student-1', 'applicant-1'])
const ACCESS_REASON_SUGGESTIONS = Object.freeze(['Records verification', 'Offer review', 'Aid review'])

/** Format projections for display without changing the observed revision or currency denomination. */
const display = (value, preferences, key = '', currency, depth = 0) => {
  if (depth > 6) return value
  if (typeof value === 'number' && Number.isFinite(value)) return /Cents$/.test(key) && currency ? new Intl.NumberFormat(preferences.locale, { style: 'currency', currency }).format(value / 100) : new Intl.NumberFormat(preferences.locale).format(value)
  if (typeof value === 'string' && /At$|deadline|date$/i.test(key) && /^\d{4}-\d\d-\d\d(?:T|$)/.test(value) && Number.isFinite(Date.parse(value))) return new Intl.DateTimeFormat(preferences.locale, { dateStyle: 'medium', timeZone: value.includes('T') ? preferences.timeZone || 'UTC' : 'UTC' }).format(new Date(value))
  if (Array.isArray(value)) return value.map(item => display(item, preferences, key, currency, depth + 1))
  if (value && typeof value === 'object') {
    const declared = value.currency || value.currencyCode
    const denomination = typeof declared === 'string' && /^[A-Z]{3}$/.test(declared) ? declared : currency
    return Object.fromEntries(Object.entries(value).map(([field, item]) => [field, display(item, preferences, field, denomination, depth + 1)]))
  }
  return value
}

/** These are request controls, never local state transitions. */
export const LIFECYCLE_API_ACTIONS = Object.freeze({
  submitApplication: { unit: 'admissions.application-submit', resource: 'admissions.application-status', label: 'Submit an application for review', empty: true, fields: [{ name: 'term', label: 'Term code' }, { name: 'intendedMajor', label: 'Intended program' }, { name: 'evidenceRef', label: 'Application evidence reference' }] },
  uploadItem: { unit: 'admissions.document-submission', resource: 'admissions.application-status', label: 'Request evidence review', fields: [{ name: 'evidenceRef', label: 'Existing evidence reference' }] },
  acceptOffer: { unit: 'enrollment.acceptance', resource: 'enrollment.offer', label: 'Request offer acceptance', fixed: { decision: 'accept' } },
  declineOffer: { unit: 'enrollment.acceptance', resource: 'enrollment.offer', label: 'Request offer decline', fixed: { decision: 'decline' } },
  respondLoan: { unit: 'student-aid.loan-decision', resource: 'student-aid.aid-summary', label: 'Request a loan decision', fields: [{ name: 'loanId', label: 'Loan reference' }, { name: 'decision', label: 'Decision', options: ['accept', 'reduce', 'decline'] }, { name: 'amount', label: 'Requested amount (if reducing)', optional: true }] },
  completeStep: { unit: 'enrollment.onboarding-task', resource: 'enrollment.matriculation', label: 'Request onboarding completion', fields: [{ name: 'taskId', label: 'Onboarding task reference' }, { name: 'evidenceRef', label: 'Completion evidence reference' }] },
  releaseAid: { unit: 'student-aid.package-release', resource: 'student-aid.aid-summary', label: 'Request aid package release or hold', subject: true, fields: [{ name: 'aidYear', label: 'Aid year' }, { name: 'decision', label: 'Decision', options: ['release', 'hold'] }, { name: 'evidenceRef', label: 'Review evidence reference' }] },
  respondAid: { unit: 'student-aid.package-response', resource: 'student-aid.aid-summary', label: 'Request a response to the whole aid package', fields: [{ name: 'aidYear', label: 'Aid year' }, { name: 'decision', label: 'Decision', options: ['accept', 'decline'] }] },
  clearHold: { unit: 'registration.hold-clearance', resource: 'registration.schedule', label: 'Request hold clearance', subject: true, fields: [{ name: 'holdId', label: 'Hold reference' }, { name: 'evidenceRef', label: 'Clearance evidence reference' }] },
  createOffer: { unit: 'enrollment.offer-strategy', resource: 'enrollment.offer', label: 'Request an enrollment offer', empty: true, subject: true, fields: [{ name: 'deadline', label: 'Offer deadline' }, { name: 'depositCents', label: 'Deposit in cents' }] },
  register: { unit: 'registration.registration-change', resource: 'registration.schedule', label: 'Request registration change', fields: [{ name: 'sectionId', label: 'Section reference' }, { name: 'operation', label: 'Change', options: ['add', 'drop', 'swap'] }] },
  decideApplication: { unit: 'admissions.decision', resource: 'admissions.queue', label: 'Recommend an admissions decision', fields: [{ name: 'applicationId', label: 'Application reference' }, { name: 'decision', label: 'Recommendation', options: ['admit', 'deny', 'waitlist', 'request-info'] }], subject: true },
})
export const LIFECYCLE_API_UNAVAILABLE = Object.freeze({
  setNoticePref: 'Use the platform notification preferences; prototype preferences are not copied to the server.',
})

/** Consumers opt into named operations; the server still authorizes every request. */
export const createLifecycleApi = ({ actions = [], unavailable = [], notices = false } = {}) => {
  for (const action of actions) if (!LIFECYCLE_API_ACTIONS[action]) throw new Error(`Unknown lifecycle action: ${action}`)
  for (const action of unavailable) if (!LIFECYCLE_API_UNAVAILABLE[action]) throw new Error(`Unknown lifecycle gap: ${action}`)
  const submissions = new WeakMap()
  const reads = new WeakMap()
  const selected = actions.map(id => ({ id, ...LIFECYCLE_API_ACTIONS[id] }))
  const allows = (path, method) => {
    if (notices && method === 'POST' && /^\/v1\/platform\/notifications\/inbox\/[A-Za-z0-9_.%:-]+\/read$/.test(path)) return true
    if (notices && method === 'GET' && path === '/v1/platform/notifications/inbox') return true
    if (method === 'GET') return Object.values(lifecycleResources).some(resource => path === resource.path || path.startsWith(`${resource.path}?`))
    return method === 'POST' && selected.some(action => unit(action.unit).api.path === path)
  }
  const submit = async (store, actionId, values) => {
    const action = selected.find(item => item.id === actionId)
    if (!action) return { ok: false, code: 'NOT_AVAILABLE' }
    const rationale = String(values.rationale || '').trim()
    if (rationale.length < 3) return { ok: false, code: 'RATIONALE_REQUIRED' }
    const payload = { ...action.fixed }
    if (actionId !== 'register') {
      if (typeof values.expectedRevision !== 'string' || !values.expectedRevision) return { ok: false, code: 'REVISION_REQUIRED' }
      payload.expectedRevision = values.expectedRevision
    }
    for (const field of action.fields || []) {
      const value = String(values[field.name] || '').trim()
      if ((!value && !field.optional) || (field.options && !field.options.includes(value))) return { ok: false, code: 'INVALID_INPUT' }
      if (value) payload[field.name] = field.name === 'depositCents' ? Number(value) : value
    }
    if (action.subject && (!values.subject || !values.accessReason)) return { ok: false, code: 'ACCESS_REASON_REQUIRED' }
    const body = { rationale, goal: action.label, payload, ...(action.subject ? { subject: values.subject, accessReason: values.accessReason } : {}) }
    const key = JSON.stringify([store.getState().actor?.id, actionId, body])
    let calls = submissions.get(store)
    if (!calls) { calls = new Map(); submissions.set(store, calls) }
    // Keep uncertain requests too: retrying blindly may create a second server proposal.
    if (calls.has(key)) return calls.get(key)
    const pending = Promise.resolve(store.change(unit(action.unit).api.path, body))
    calls.set(key, pending)
    return pending
  }
  const observed = (store, actionId, values) => {
    const action = selected.find(item => item.id === actionId), state = store.getState()
    if (!action || state.identity?.status !== 'loaded' || !state.actor || !state.connection?.online || state.connection.needsRefresh || state.connection.uncertain) return { ok: false, code: 'NOT_READY' }
    const detail = state.detail?.data?.workUnitId === `highered.${action.resource}` ? state.detail : null
    const read = detail || state.resources[action.resource], data = read?.data?.data ?? read?.data
    if (!read || read.stale || !data || data.notLoaded || (data.partial && actionId !== 'clearHold') || data.loaded === false || !['loaded', ...(action.empty ? ['no-result'] : []), ...(actionId === 'clearHold' ? ['partial'] : [])].includes(read.status)) return { ok: false, code: 'NOT_READY' }
    const row = actionId === 'decideApplication' ? data.rows?.find(row => row.applicationId === values.applicationId) : actionId === 'clearHold' ? data.holds?.find(row => row.id === values.holdId && !row.clearedAt) : data
    if (actionId !== 'register' && (!row?.revision || row.revision !== values.expectedRevision)) return { ok: false, code: 'RECORD_CHANGED' }
    const context = reads.get(state.actor)
    if (detail && action.subject && (!context || context.path !== lifecycleResources[action.resource]?.path || context.subject !== values.subject || context.accessReason !== values.accessReason)) return { ok: false, code: 'ACCESS_REASON_REQUIRED' }
    return submit(store, actionId, values)
  }
  const loadRecord = (store, path, subject, accessReason) => {
    const actor = store.getState().actor
    if (!actor || !Object.values(lifecycleResources).some(item => item.path === path) || !subject || accessReason.trim().length < 3) return { ok: false, code: 'ACCESS_REASON_REQUIRED' }
    reads.set(actor, { path, subject, accessReason })
    return store.loadDetail(`${path}?${new URLSearchParams({ subject, accessReason })}`)
  }
  const render = (id, body, state = {}, empty = false) => {
    if (id === 'detail' && body.workUnitId) id = body.workUnitId.replace(/^highered\./, '')
    const data = body.data ?? body, preferences = state.preferences || {}
    const es = preferences.language?.split('-')[0] === 'es'
    const text = (en, translated) => es ? translated : en
    const labels = {
      submitApplication: ['Submit an application for review', 'Enviar solicitud para revisión'],
      uploadItem: ['Request evidence review', 'Solicitar revisión de evidencia'],
      acceptOffer: ['Request offer acceptance', 'Solicitar aceptación de oferta'],
      declineOffer: ['Request offer decline', 'Solicitar rechazo de oferta'],
      respondLoan: ['Request a loan decision', 'Solicitar decisión sobre préstamo'],
      completeStep: ['Request onboarding completion', 'Solicitar finalización de incorporación'],
      releaseAid: ['Request aid package release or hold', 'Solicitar liberación o retención del paquete de ayuda'],
      respondAid: ['Respond to the whole aid package', 'Responder al paquete completo de ayuda'],
      clearHold: ['Request hold clearance', 'Solicitar eliminación de retención'],
      createOffer: ['Request an enrollment offer', 'Solicitar oferta de inscripción'],
      register: ['Request registration change', 'Solicitar cambio de inscripción'],
      decideApplication: ['Recommend an admissions decision', 'Recomendar decisión de admisión'],
    }
    const fields = { term: 'Código del período', intendedMajor: 'Programa previsto', evidenceRef: 'Referencia de evidencia', loanId: 'Referencia del préstamo', decision: 'Decisión', amount: 'Importe al reducir', taskId: 'Referencia de tarea', aidYear: 'Año de ayuda', holdId: 'Referencia de retención', deadline: 'Fecha límite de oferta', depositCents: 'Depósito en centavos', sectionId: 'Referencia de sección', operation: 'Cambio', applicationId: 'Referencia de solicitud' }
    const options = { accept: 'Aceptar', decline: 'Rechazar', reduce: 'Reducir', release: 'Liberar', hold: 'Retener', add: 'Agregar', drop: 'Eliminar', swap: 'Intercambiar', admit: 'Admitir', deny: 'Denegar', waitlist: 'Lista de espera', 'request-info': 'Solicitar información' }
    if (id === 'notices' && notices) return html`<p>${text('Private decision notices. Approval and execution are separate.', 'Avisos privados de decisiones. La aprobación y la ejecución son pasos separados.')}</p>${(data.notices || []).map(notice => html`<article>${renderApiRecord(display(notice, preferences), 0, preferences)}${notice.readAt ? '' : html`<button class="btn" data-action="lifecycle-notice-read" data-id="${notice.id}">${text('Mark notice read', 'Marcar aviso como leído')}</button>`}</article>`)}`
    const context = state.actor && reads.get(state.actor)
    const forms = selected.filter(action => action.resource === id && (!empty || action.empty)).flatMap(action => action.id === 'clearHold' ? (data.holds || []).filter(hold => !hold.clearedAt).map(hold => ({ ...action, record: hold })) : action.id === 'decideApplication' ? (data.rows || []).map(row => ({ ...action, record: row })) : [{ ...action, record: data }])
    const read = state.detail?.data === body ? state.detail : state.resources?.[id]
    const fresh = !state.identity || state.identity.status === 'loaded' && state.connection?.online && !state.connection.needsRefresh && !state.connection.uncertain && !read?.stale && !data.notLoaded && (!data.partial || id === 'registration.schedule' && data.holds?.length)
    return html`${empty ? '' : renderApiRecord(display(data, preferences), 0, preferences)}
      ${selected.some(action => action.resource === id && action.subject) ? html`<form data-form="lifecycle-read" data-path="${lifecycleResources[id]?.path}"><label>${text('Person record reference', 'Referencia del registro de persona')}${lookupInput({ id: `lifecycle-read-subject-${id}`, name: 'subject', required: true, maxlength: 100, options: SUBJECT_SUGGESTIONS, aiPrompt: 'Suggest a valid person record reference for this lifecycle read request.' })}</label><label>${text('Reason to access this record', 'Motivo para acceder al registro')}${lookupInput({ id: `lifecycle-read-access-${id}`, name: 'accessReason', required: true, minlength: 3, maxlength: 500, options: ACCESS_REASON_SUGGESTIONS, aiPrompt: 'Suggest an appropriate access reason for this lifecycle read request.' })}</label><button class="btn">${text('Read current record', 'Leer registro actual')}</button></form>` : ''}
      ${fresh ? forms.filter(action => action.id === 'register' || action.record.revision).map(action => html`<form class="card" data-form="lifecycle-proposal" data-operation="${action.id}"><h3>${text(...labels[action.id])}</h3><p>${text('This submits a proposal. Approval and execution are separate; the server checks the record revision again before changing anything.', 'Esto envía una propuesta. La aprobación y la ejecución son pasos separados; el servidor vuelve a comprobar la revisión antes de modificar el registro.')}</p>
        ${action.id === 'register' ? '' : html`<input type="hidden" name="expectedRevision" value="${action.record.revision}" />`}
        ${(action.fields || []).map(field => (action.id === 'decideApplication' && field.name === 'applicationId') || (action.id === 'clearHold' && field.name === 'holdId') ? html`<label>${text(field.label, fields[field.name])}<input name="${field.name}" value="${action.record.applicationId || action.record.id}" readonly /></label>` : html`<label>${text(field.label, fields[field.name])}${field.options ? html`<select name="${field.name}">${field.options.map(value => html`<option value="${value}">${es ? options[value] : value}</option>`)}</select>` : html`<input name="${field.name}" maxlength="200" ${field.optional ? '' : raw('required')} />`}</label>`)}
        ${action.subject ? html`<label>${text('Person record reference', 'Referencia del registro de persona')}${lookupInput({ id: `lifecycle-subject-${action.id}-${id}`, name: 'subject', value: context?.path === lifecycleResources[id]?.path ? context.subject : '', required: true, maxlength: 100, options: SUBJECT_SUGGESTIONS, aiPrompt: 'Suggest a valid person record reference for this lifecycle request.' })}</label><label>${text('Reason to access this record', 'Motivo para acceder al registro')}${lookupInput({ id: `lifecycle-access-${action.id}-${id}`, name: 'accessReason', value: context?.path === lifecycleResources[id]?.path ? context.accessReason : '', required: true, minlength: 3, maxlength: 500, options: ACCESS_REASON_SUGGESTIONS, aiPrompt: 'Suggest an appropriate access reason for this lifecycle request.' })}</label>` : ''}
        <label>${text('Reason', 'Motivo')}<textarea name="rationale" required minlength="3" maxlength="2000"></textarea></label><button class="btn">${text('Submit request', 'Enviar solicitud')}</button></form>`) : ''}
      ${unavailable.map(action => html`<p role="status">${LIFECYCLE_API_UNAVAILABLE[action]}</p>`)}`
  }
  return Object.freeze({ allows, submit, submitObserved: observed, loadRecord, render,
    renderEmpty: (id, data, state) => render(id, data, state, true),
    bindings: { click: { 'lifecycle-notice-read': async (store, el) => {
      const state = store.getState(), actor = state.actor
      const read = Object.values(state.resources).find(read => read.data?.notices?.some(notice => notice.id === el.dataset.id && !notice.readAt))
      if (!actor || !read || read.stale || !state.connection.online || state.connection.needsRefresh || state.connection.uncertain) return { ok: false, code: 'NOT_READY' }
      const result = await store.change(`/v1/platform/notifications/inbox/${encodeURIComponent(el.dataset.id)}/read`, {})
      if (store.getState().actor === actor) await store.load()
      return result
    } }, submit: {
      'lifecycle-proposal': (store, form) => observed(store, form.dataset.operation, Object.fromEntries([...form.elements].filter(el => el.name).map(el => [el.name, el.value]))),
      'lifecycle-read': (store, form) => loadRecord(store, form.dataset.path, form.elements.namedItem('subject').value, form.elements.namedItem('accessReason').value),
    } },
  })
}
