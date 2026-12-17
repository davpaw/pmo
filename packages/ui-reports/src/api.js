import { button, decisionCard, html } from '@highered/shared-ui'
import { renderApiRecord } from '@highered/ui-kernel'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'

// Inventory: design/save/library/manual aggregate run use existing report APIs;
// publication/export/subscription use governed units and the shared decision
// lifecycle. Custom metric governance and scheduler controls have no HTTP API.
const units = Object.fromEntries(['report-build', 'report-export', 'report-subscription'].map(key => [key, GW_MCP_WORK_UNIT_REGISTRY.find(unit => unit.id === `highered.reports.${key}`)]))
export const reportResources = Object.freeze({
 library: { id: 'reports-library', label: 'Authorized report library', path: '/v1/platform/reports' },
 inbox: { id: 'reports-inbox', label: 'Report decisions', path: '/v1/platform/inbox' },
 requests: { id: 'reports-requests', label: 'Report requests', path: '/v1/platform/proposals' },
})
const words = {
 en: { design: 'Design a report', question: 'What should the report show, how often, and who should be told?', draft: 'Server draft', save: 'Save draft', reason: 'Reason', submit: 'Submit request', publish: 'Request publication', export: 'Request aggregate export', subscribe: 'Request in-app subscription', run: 'Run published report', approve: 'Approve', reject: 'Decline', execute: 'Execute approved request', proposal: 'Approval and execution are separate. Publication needs independent data-steward review. Execution requires current server authorization and a verified second factor.', metrics: 'Custom metric proposals, metric review and scheduler controls have no connected HTTP operation. No metric or schedule is changed locally.', empty: 'No authorized report records are available.', result: 'Server response', hidden: 'Hidden', ready: 'Only a current server draft can be saved. A draft does not publish a report or authorize delivery.', amount: 'Amounts retain the unit declared by the report definition.', unknown: 'Not confirmed' },
 es: { design: 'Diseñar informe', question: '¿Qué debe mostrar el informe, con qué frecuencia y a quién se debe avisar?', draft: 'Borrador del servidor', save: 'Guardar borrador', reason: 'Motivo', submit: 'Enviar solicitud', publish: 'Solicitar publicación', export: 'Solicitar exportación agregada', subscribe: 'Solicitar suscripción en la aplicación', run: 'Ejecutar informe publicado', approve: 'Aprobar', reject: 'Rechazar', execute: 'Ejecutar solicitud aprobada', proposal: 'La aprobación y la ejecución son pasos separados. La publicación requiere revisión independiente del responsable de datos. La ejecución necesita autorización vigente y un segundo factor verificado.', metrics: 'Las propuestas y revisiones de métricas personalizadas y los controles de programación no tienen una operación HTTP conectada. No se modifica ninguna métrica ni horario localmente.', empty: 'No hay registros de informes autorizados.', result: 'Respuesta del servidor', hidden: 'Oculto', ready: 'Solo se puede guardar un borrador vigente del servidor. Un borrador no publica un informe ni autoriza la entrega.', amount: 'Los importes conservan la unidad declarada en la definición del informe.', unknown: 'Sin confirmar' },
}
const copy = state => words[state.preferences?.language?.split('-')[0]] || words.en
const bodyOf = read => read?.data?.data ?? read?.data
const ready = (state, id) => state.identity.status === 'loaded' && state.actor?.roles?.some(role => ['institutional-research', 'data-steward'].includes(role)) && state.resources[id]?.status === 'loaded' && !state.resources[id].stale && state.connection.online && !state.connection.needsRefresh && !state.connection.uncertain
const relevant = item => (item.workUnitIds || item.steps?.map(step => step.workUnitId) || []).some(id => Object.values(units).some(unit => unit.id === id))
const entries = (state, id) => { const data = bodyOf(state.resources[id]); return [...(data?.queue || []), ...(data?.recent || []), ...(data?.proposals || [])].filter(relevant) }
const field = (form, name) => String(form.elements.namedItem(name)?.value || '').trim()
const draftSources = new WeakMap(), drafts = new WeakMap(), outcomes = new WeakMap(), held = new WeakMap()
const once = (store, path, body) => {
 const actor = store.getState().actor, role = store.getState().role
 let calls = held.get(store)
 if (!calls) { calls = new Map(); held.set(store, calls) }
 const key = JSON.stringify([actor.id, store.getState().role, path, body])
 if (!calls.has(key)) calls.set(key, Promise.resolve(store.change(path, body)).then(async result => {
  if (store.getState().actor === actor && store.getState().role === role) {
   outcomes.set(actor, result)
   if (path === '/v1/platform/reports/design') {
    if (result.body?.design?.status === 'ok' && result.body.design.definition) drafts.set(actor, structuredClone(result.body.design.definition))
    else drafts.delete(actor)
   }
   if (path === '/v1/platform/reports' && result.status === 201) { drafts.delete(actor); draftSources.delete(actor) }
   await store.load()
  }
  return result
 }))
 return calls.get(key)
}
const displayResult = (result, state) => {
 const t = copy(state), columns = (result.columns || []).filter(column => column.kind === 'metric')
 return { title: result.title, asOf: result.asOf && Number.isFinite(Date.parse(result.asOf)) ? new Intl.DateTimeFormat(state.preferences.locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(result.asOf)) : null, stale: result.stale,
  rows: (result.rows || []).map(row => ({ dimensions: Object.fromEntries(Object.entries(row.dims || {}).filter(([key]) => (result.columns || []).some(column => column.kind === 'dimension' && column.id === key))), metrics: Object.fromEntries(columns.map(column => [column.label || column.id, row.suppressed?.[column.id] || row.values?.[column.id] == null ? t.hidden : typeof row.values[column.id] === 'number' ? new Intl.NumberFormat(state.preferences.locale).format(row.values[column.id]) : t.hidden])), basis: Object.fromEntries(columns.map(column => [column.id, ['observed', 'modeled', 'mixed'].includes(row.basis?.[column.id]) ? row.basis[column.id] : t.unknown])) })) }
}
export const reportsApi = Object.freeze({
 allows(path, method) {
  if (method !== 'POST') return false
  return ['/v1/platform/reports/design', '/v1/platform/reports', ...Object.values(units).map(unit => unit.api.path)].includes(path) || /^\/v1\/platform\/reports\/[A-Za-z0-9_.:-]+\/run$/.test(path) || /^\/v1\/platform\/proposals\/[A-Za-z0-9_-]+\/(approve|reject|execute)$/.test(path)
 },
 render(id, body, state) {
  const t = copy(state), result = outcomes.get(state.actor), draft = drafts.get(state.actor)
  const analyst = state.actor.roles.includes('institutional-research') && state.role === 'institutional-research'
  const cards = items => items.map(item => {
    const decidable = ready(state, id) && item.revision && (item.status === 'approved' || item.status === 'awaiting_approval' && state.role === 'data-steward' && item.facts?.requestedBy?.id !== state.actor.id)
    const data = { id: item.id, revision: item.revision, resource: id }
    return decisionCard({
      id: item.id, title: item.id, headingLevel: 3,
      body: html`${renderApiRecord({ status: item.status, decision: item.decision, effects: item.effects, delivery: item.delivery }, 0, state.preferences)}${decidable && item.status === 'approved' ? html`<form data-form="reports-decision" data-id="${item.id}" data-revision="${item.revision}" data-resource="${id}">${button({ label: t.execute, type: 'submit', name: 'operation', value: 'execute' })}</form>` : ''}`,
      withForm: Boolean(decidable && item.status !== 'approved'), form: { kind: 'reports-decision', data, minlength: 3, maxlength: 2000 },
      reasonId: `reports-reason-${item.id}`, reasonName: 'rationale', reasonLabel: t.reason,
      actions: [{ id: 'approve', label: t.approve, kind: 'approve' }, { id: 'reject', label: t.reject, kind: 'decline' }],
    })
  })
  return html`<p>${t.proposal}</p>${state.route === 'metrics' ? html`<p role="status">${t.metrics}</p>` : ''}
   ${id === reportResources.library.id ? html`${analyst && state.route === 'designer' && ready(state, id) && Array.isArray(body.reports) ? html`<form class="card" data-form="reports-design"><h3>${t.design}</h3><label>${t.question}<textarea name="question" required minlength="8" maxlength="600"></textarea></label>${button({ label: t.design, type: 'submit' })}</form>` : ''}
    ${analyst && draft && ready(state, id) ? html`<section class="card"><h3>${t.draft}</h3>${renderApiRecord(draft, 0, state.preferences)}<p>${t.ready}</p>${button({ label: t.save, type: 'submit', data: { action: 'reports-save' } })}</section>` : ''}
    ${(body.reports || []).map(report => html`<article class="card"><h3>${report.title}</h3>${renderApiRecord({ id: report.id, version: report.version, state: report.state, definition: report.definition, approvedBy: report.approvedBy }, 0, state.preferences)}${ready(state, id) && Number.isInteger(report.version) ? html`${report.state === 'published' ? html`${button({ label: t.run, type: 'submit', data: { action: 'reports-run', id: report.id, version: report.version } })}` : ''}${(analyst && report.owner === state.actor.id && report.state === 'draft') || report.state === 'published' ? html`<form data-form="reports-request" data-id="${report.id}" data-version="${report.version}"><label>${t.reason}<textarea name="rationale" required minlength="3" maxlength="2000"></textarea></label>${report.state === 'draft' ? html`${button({ label: t.publish, type: 'submit', name: 'operation', value: 'report-build' })}` : html`${button({ label: t.export, type: 'submit', name: 'operation', value: 'report-export' })}${button({ label: t.subscribe, type: 'submit', name: 'operation', value: 'report-subscription' })}`}</form>` : ''}` : ''}</article>`)}` : cards([...((body.queue || []).filter(relevant)), ...((body.recent || []).filter(relevant)), ...((body.proposals || []).filter(relevant))])}
   ${result ? html`<section role="status"><h3>${t.result}</h3>${renderApiRecord(result.body?.result?.rows ? displayResult(result.body.result, state) : result.body?.proposal ? { id: result.body.proposal.id, status: result.body.proposal.status } : result.body?.report ? { id: result.body.report.id, version: result.body.report.version, state: result.body.report.state } : result.body?.design ? { status: result.body.design.status, refusals: result.body.design.refusals, problems: result.body.design.problems } : { code: result.body?.error?.code || result.code || t.unknown }, 0, state.preferences)}</section>` : ''}`
 },
 bindings: {
  click: {
   'reports-save': async store => {
    const state = store.getState(), actor = state.actor, definition = drafts.get(actor)
    if (!ready(state, reportResources.library.id) || state.role !== 'institutional-research' || !actor.roles.includes('institutional-research') || !definition) return { ok: false, code: 'NOT_READY' }
    const result = await once(store, '/v1/platform/reports', { definition, designer: { source: draftSources.get(actor) || 'manual' } })
    return result
   },
   'reports-run': async (store, el) => {
    const state = store.getState(), report = bodyOf(state.resources[reportResources.library.id])?.reports?.find(report => report.id === el.dataset.id && report.version === Number(el.dataset.version) && report.state === 'published')
    if (!ready(state, reportResources.library.id) || !report) return { ok: false, code: 'REPORT_CHANGED' }
    const actor = state.actor, role = state.role
    const result = await store.change(`/v1/platform/reports/${encodeURIComponent(report.id)}/run`, {})
    if (store.getState().actor === actor && store.getState().role === role) { outcomes.set(actor, result); await store.load() }
    return result
   },
  },
  submit: {
   'reports-design': async (store, form) => {
    const state = store.getState(), actor = state.actor, question = field(form, 'question')
    if (!ready(state, reportResources.library.id) || state.role !== 'institutional-research' || !actor.roles.includes('institutional-research')) return { ok: false, code: 'NOT_READY' }
    if (question.length < 8 || question.length > 600) return { ok: false, code: 'INVALID_INPUT' }
    drafts.delete(actor)
    const role = state.role
    const result = await store.change('/v1/platform/reports/design', { question })
    if (store.getState().actor === actor && store.getState().role === role) {
     outcomes.set(actor, result)
     if (result.body?.design?.status === 'ok' && result.body.design.definition) {
      drafts.set(actor, structuredClone(result.body.design.definition))
      draftSources.set(actor, ['rules', 'model'].includes(result.body.design.source) ? result.body.design.source : 'manual')
     }
     await store.load()
    }
    return result
   },
   'reports-request': (store, form, event) => {
    const state = store.getState(), operation = event.submitter?.value, rationale = field(form, 'rationale')
    const report = bodyOf(state.resources[reportResources.library.id])?.reports?.find(report => report.id === form.dataset.id && report.version === Number(form.dataset.version))
    if (!ready(state, reportResources.library.id) || !report || !units[operation]) return { ok: false, code: 'REPORT_CHANGED' }
    if (operation === 'report-build' ? state.role !== 'institutional-research' || report.owner !== state.actor.id || report.state !== 'draft' : report.state !== 'published') return { ok: false, code: 'NOT_AVAILABLE' }
    if (rationale.length < 3) return { ok: false, code: 'RATIONALE_REQUIRED' }
    return once(store, units[operation].api.path, { rationale, payload: { reportId: report.id, version: report.version, ...(operation === 'report-subscription' ? { action: 'subscribe', channel: 'inbox' } : {}) } })
   },
   'reports-decision': (store, form, event) => {
    const state = store.getState(), operation = event.submitter?.value, resource = form.dataset.resource
    const item = entries(state, resource).find(item => item.id === form.dataset.id && item.revision === form.dataset.revision)
    if (!ready(state, resource) || !item || !['approve', 'reject', 'execute'].includes(operation)) return { ok: false, code: 'PROPOSAL_CHANGED' }
    if (operation === 'execute' ? item.status !== 'approved' : item.status !== 'awaiting_approval' || state.role !== 'data-steward' || !state.actor.roles.includes('data-steward') || item.facts?.requestedBy?.id === state.actor.id) return { ok: false, code: 'NOT_AVAILABLE' }
    const rationale = field(form, 'rationale')
    if (operation !== 'execute' && rationale.length < 3) return { ok: false, code: 'RATIONALE_REQUIRED' }
    return once(store, `/v1/platform/proposals/${encodeURIComponent(item.id)}/${operation}`, { baseRevision: item.revision, ...(operation === 'execute' ? {} : { rationale }) })
   },
  },
 },
})
export const reportPlatform = role => ({ roles: [role], routes: role === 'institutional-research' ? { designer: [reportResources.library], library: [reportResources.library, reportResources.requests], metrics: [reportResources.library] } : { inbox: [reportResources.inbox], library: [reportResources.library, reportResources.requests], metrics: [reportResources.library] }, domain: reportsApi })
