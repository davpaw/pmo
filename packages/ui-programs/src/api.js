import { html } from '@highered/shared-ui'
import { renderServerDecisions } from './decisions-view.js'
import { SMALL_COUNT } from '@highered/programs'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'

// Route/action inventory (5.2.18): revisions and impact use curriculum-map;
// program reviews use the caller's governed proposals; reviewers use the inbox.
// No API reads/edits the review threshold or executes program-record changes.
// Those operations stay unavailable; connected mode never invokes the demo.
const unit = key => GW_MCP_WORK_UNIT_REGISTRY.find(item => item.id === `highered.programs.${key}`)
const resource = (id, label, path) => Object.freeze({ id, label, path })
export const programsResources = Object.freeze({
  map: resource('programs-map', unit('curriculum-map').label, unit('curriculum-map').api.path),
  requests: resource('programs-requests', 'Program requests', '/v1/platform/proposals'),
  inbox: resource('programs-inbox', 'Program decisions', '/v1/platform/inbox'),
  rules: resource('programs-rules', 'Recorded review outcomes', '/v1/platform/proposals'),
})
const COPY = Object.freeze({
 en: { reason:'Reason', revision:'Revision identifier', program:'Program name', send:'Submit request', approve:'Approve', reject:'Decline', proposal:'This submits a proposal. The server chooses the required reviewer; approval does not change the program record.', rules:'Reading or changing the review threshold has no connected operation. The server applies its policy to each proposal.', execution:'Program-record execution is not available from this client. Approval is not execution.', none:'No program requests are available.', unavailable:'Server records are unavailable; no demonstration records are shown.', impact:'Read impact', summary:'Server response', request:'Request review', review:'Open program review', status:'Status', id:'Request identifier', policy:'Required reviewers', modeled:'Modeled impact', students:'Students in the program', completed:'Already completed', newly:'Newly required', release:'Catalog release', unknown:'Not provided' },
 es: { reason:'Motivo', revision:'Identificador de revisión', program:'Nombre del programa', send:'Enviar solicitud', approve:'Aprobar', reject:'Rechazar', proposal:'Esto envía una propuesta. El servidor elige quién debe revisarla; la aprobación no modifica el registro del programa.', rules:'No hay una operación conectada para consultar o cambiar el umbral de revisión. El servidor aplica su política a cada propuesta.', execution:'La ejecución de cambios del programa no está disponible en este cliente. La aprobación no es la ejecución.', none:'No hay solicitudes de programas disponibles.', unavailable:'Los registros del servidor no están disponibles; no se muestran datos de demostración.', impact:'Consultar impacto', summary:'Respuesta del servidor', request:'Solicitar revisión', review:'Abrir revisión del programa', status:'Estado', id:'Identificador de solicitud', policy:'Revisores requeridos', modeled:'Impacto modelado', students:'Estudiantes del programa', completed:'Ya completaron', newly:'Nuevo requisito', release:'Versión del catálogo', unknown:'No proporcionado' },
})
const copy = state => COPY[state.preferences?.language?.split('-')[0]] || COPY.en
const isProgram = proposal => (proposal?.workUnitIds || proposal?.steps?.map(step => step.workUnitId) || []).some(id => ['highered.programs.requirement-change', 'highered.programs.program-review'].includes(id))
const hasRole = (state, role) => state.actor?.roles?.includes(role)
const validBody = (state, id) => {
 const data=bodyOf(state.resources[id])
 if (!data || data.loaded===false || data.notLoaded===true) return false
 if (id===programsResources.map.id) return data.found===true && Array.isArray(data.revisions)
 if (id===programsResources.requests.id) return Array.isArray(data.proposals)
 if (id===programsResources.inbox.id) return Array.isArray(data.queue)
 return true
}
const ready = (state, id) => validBody(state,id) && state.identity.status === 'loaded' && state.resources[id]?.status === 'loaded' && !state.resources[id]?.stale && state.connection.online && !state.connection.needsRefresh && !state.connection.uncertain
const field = (form, name) => String(form.elements.namedItem(name)?.value || '').trim()
const calls = new WeakMap(), outcomes = new WeakMap()
const bodyOf = read => read?.data?.data ?? read?.data
const list = (state, id) => { const body = bodyOf(state.resources[id]); return [...(body?.proposals || []), ...(body?.queue || []), ...(body?.recent || [])].filter(isProgram) }
const once = (store, path, body) => {
 const actor=store.getState().actor, key=JSON.stringify([actor.id, store.getState().role, path, body]); let held=calls.get(store)
 if (!held) { held=new Map();calls.set(store,held) }
 if (!held.has(key)) held.set(key, Promise.resolve(store.change(path,body)).then(async response => {
  if (store.getState().actor===actor) { outcomes.set(actor,response); await store.load() }
  // An explicit refusal may be corrected; uncertain outcomes are never retried.
  if (response?.status>=400 && response.status<500) held.delete(key)
  return response
 }))
 return held.get(key)
}
const result = state => { const response=outcomes.get(state.actor); const t=copy(state);return response ? html`<section role="status"><h3>${t.summary}</h3>${response.body?.proposal ? html`<p>${t.id}: ${response.body.proposal.id}</p><p>${t.status}: ${response.body.proposal.status}</p>` : html`<p>${response.body?.error?.code || response.code || 'NOT_CONFIRMED'}</p>`}</section>` : '' }
const requestForm = (state, kind) => {const t=copy(state);return html`<form class="card" data-form="programs-propose" data-kind="${kind}"><h3>${kind==='requirement-change'?t.request:t.review}</h3><p>${t.proposal}</p><label for="programs-${kind}-reference">${kind==='requirement-change'?t.revision:t.program}</label><input id="programs-${kind}-reference" name="reference" required maxlength="100" /><label for="programs-${kind}-reason">${t.reason}</label><textarea id="programs-${kind}-reason" name="rationale" required minlength="3" maxlength="500"></textarea><button type="submit" class="btn">${t.send}</button></form>`}
const card = (proposal,state,decisions) => {const t=copy(state);return html`<article class="card"><h3>${proposal.id}</h3><p>${t.status}: ${proposal.status}</p><p>${t.policy}: ${(proposal.decision?.requiredApprovals || []).map(item=>item.role).join(', ')}</p>${decisions && proposal.status==='awaiting_approval' && proposal.revision ? html`<form data-form="programs-decision" data-id="${proposal.id}" data-revision="${proposal.revision}"><label for="programs-reason-${proposal.id}">${t.reason}</label><textarea id="programs-reason-${proposal.id}" name="rationale" required minlength="3" maxlength="500"></textarea><button class="btn" name="decision" value="approve">${t.approve}</button><button class="btn" name="decision" value="reject">${t.reject}</button></form>` : ''}</article>`}
const showCount = (value,state) => {
 const format=new Intl.NumberFormat(state.preferences?.locale || state.locale)
 const small=typeof value==='string' && /^fewer than \d+$/.test(value)
 const number=typeof value==='number' || (typeof value==='string' && /^\d+$/.test(value)) ? Number(value) : null
 if (small || (number!==null && number>0 && number<SMALL_COUNT)) return (state.preferences?.language?.split('-')[0]==='es'?'menos de {count}':'fewer than {count}').replace('{count}',format.format(SMALL_COUNT))
 if (number!==null && Number.isFinite(number)) return format.format(number)
 return value ?? copy(state).unknown
}
export const programsApi = Object.freeze({
 allows(path,method) {
  if (method==='GET') return /^\/v1\/programs\/curriculum-map\?revisionId=[^&#]+$/.test(path)
  return method==='POST' && ([unit('requirement-change').api.path,unit('program-review').api.path].includes(path) || /^\/v1\/platform\/proposals\/[^/?#]+\/(approve|reject)$/.test(path))
 },
 render(id,body,state) {
  const t=copy(state), data=body.data ?? body
  if (id==='detail') return data.found===true && data.shown ? html`<section><h3>${data.majorName}</h3><p>${data.change}</p><p>${t.modeled}</p><dl><dt>${t.students}</dt><dd>${showCount(data.shown.students,state)}</dd><dt>${t.completed}</dt><dd>${showCount(data.shown.alreadyCompleted,state)}</dd><dt>${t.newly}</dt><dd>${showCount(data.shown.newlyRequired,state)}</dd><dt>${t.release}</dt><dd>${data.catalogReleaseId ?? t.unknown}</dd></dl><ul>${(data.assumptions || []).map(item=>html`<li>${item}</li>`)}</ul></section>` : html`<p role="status">${t.unavailable}</p>`
  if (id===programsResources.map.id) return html`${result(state)}<ul>${(Array.isArray(data.revisions) ? data.revisions : []).map(row=>html`<li><strong>${row.majorName}</strong><p>${row.change}</p><p>${showCount(row.newlyRequired,state)} · ${row.reviewer}</p><button class="btn" data-action="programs-impact" data-id="${row.id}">${t.impact}</button></li>`)}</ul>${hasRole(state,'curriculum-lead') && ready(state,id) ? requestForm(state,'requirement-change') : ''}`
  if (id===programsResources.rules.id) return html`<p role="status">${t.rules}</p><p>${t.execution}</p>`
  if ([programsResources.requests.id,programsResources.inbox.id].includes(id)) {
   const rows=list(state,id), decisions=id===programsResources.inbox.id && ready(state,id)
   if (id===programsResources.inbox.id) return html`${result(state)}<p>${t.execution}</p>${renderServerDecisions(state,rows,{decisions})}`
   return html`${result(state)}<p>${t.execution}</p>${rows.length ? rows.map(proposal=>card(proposal,state,decisions)) : html`<p>${t.none}</p>`}${id===programsResources.requests.id && hasRole(state,'curriculum-lead') && ready(state,id) ? requestForm(state,'program-review') : ''}`
  }
 },
 bindings:{
  click:{'programs-impact':(store,el)=>{const state=store.getState();if (!ready(state,programsResources.map.id) || !bodyOf(state.resources[programsResources.map.id])?.revisions?.some(row=>row.id===el.dataset.id))return {ok:false,code:'NOT_AVAILABLE'};return store.loadDetail(`${unit('curriculum-map').api.path}?revisionId=${encodeURIComponent(el.dataset.id)}`)}},
  submit:{
   'programs-propose':(store,form)=>{
    const state=store.getState(),kind=form.dataset.kind,reference=field(form,'reference'),rationale=field(form,'rationale')
    if (!hasRole(state,'curriculum-lead'))return {ok:false,code:'ROLE_REQUIRED'}
    if (!['requirement-change','program-review'].includes(kind) || !reference || reference.length>100 || rationale.length<3 || rationale.length>500)return {ok:false,code:'INVALID_INPUT'}
    const id=kind==='requirement-change'?programsResources.map.id:programsResources.requests.id
    if (!ready(state,id))return {ok:false,code:'NOT_READY'}
    if (kind==='requirement-change' && !bodyOf(state.resources[id])?.revisions?.some(row=>row.id===reference))return {ok:false,code:'UNKNOWN_REVISION'}
    return once(store,unit(kind).api.path,{summary:rationale,goal:unit(kind).label,payload:kind==='requirement-change'?{revisionId:reference}:{majorName:reference}})
   },
   'programs-decision':(store,form,event)=>{
    const state=store.getState(),action=event.submitter?.value
    if (!['curriculum-committee','dean'].some(role=>hasRole(state,role)))return {ok:false,code:'ROLE_REQUIRED'}
    if (!ready(state,programsResources.inbox.id))return {ok:false,code:'NOT_READY'}
    const proposal=list(state,programsResources.inbox.id).find(item=>item.id===form.dataset.id)
    if (!proposal || proposal.revision!==form.dataset.revision || proposal.status!=='awaiting_approval')return {ok:false,code:'PROPOSAL_CHANGED'}
    if (!['approve','reject'].includes(action) || field(form,'rationale').length<3)return {ok:false,code:'INVALID_INPUT'}
    return once(store,`/v1/platform/proposals/${encodeURIComponent(proposal.id)}/${action}`,{rationale:field(form,'rationale'),baseRevision:proposal.revision})
   },
  },
 },
})
export const programsPlatform = role => Object.freeze({roles:[role],domain:programsApi,routes:role==='curriculum-lead'?{revisions:[programsResources.map],impact:[programsResources.map], 'program-reviews':[programsResources.requests],rules:[programsResources.rules]}:{inbox:[programsResources.inbox],rules:[programsResources.rules]}})
