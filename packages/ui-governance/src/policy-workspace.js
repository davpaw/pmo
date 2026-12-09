import {renderPolicyMonitor} from './policy-monitor.js'
import {renderPolicyEditor,renderPolicyDrafts,renderPolicyScenarios,renderPolicyFindings,renderPolicyReport,policyAuthoringBindings} from './policy-authoring.js'
import { html, raw, createFormatters } from '@highered/shared-ui'
import { createGovernanceApi } from './api.js'
import { renderApiRecord } from '@highered/ui-kernel'

// Message keys are stable; dictionary codes and server labels are never reinterpreted as permissions.
const lifecycle = createGovernanceApi({author:true,reviewer:true})
const EN = {
 overview:'Overview', library:'Policy library', drafts:'My drafts', simulation:'Simulation lab', findings:'Findings', review:'Review queue', history:'History',
 search:'Search title, identifier, objective or source', groupBy:'Group by', workspace:'Workspace', module:'Module', category:'Category', organization:'Organization', jurisdiction:'Jurisdiction', framework:'Framework', duration:'Duration', state:'State', owner:'Owner', at:'As of', apply:'Apply filters', all:'All',
 policies:'Distinct policies', versions:'Versions', grouped:'A policy can appear in several groups. Group totals must not be added together.', empty:'No authorized policies match these filters.', open:'Open policy details', back:'Back to policy library', unknown:'Not assessed', source:'Sources', scope:'Applicability and inheritance', enforcement:'Enforcement coverage', dates:'Effective and review dates', evidence:'Findings and assurance', historyTitle:'Authorized version history',
 reach:'Declared organization scope and descendant inheritance are shown below. Actual applicability requires the server effective-set check for a complete organizational and operational context.',
 notAssessed:'Findings have not been assessed in this view. A mapped rule or a framework tag is not proof of coverage.',
 pending:'The authoring and assurance controls are delivered in the dependent workspace steps. This inventory view does not publish changes.',
 draftsEmpty:'No authorized drafts are available for this view.', draft:'Draft', reviewPacket:'Review packet', demo:'Synthetic standalone demonstration. Local draft simulation is illustrative and does not publish a server policy.', unavailable:'The authorized server inventory is unavailable in standalone mode. Use the connected workspace for institutional policies.',
 checkScope:'Check effective scope', institution:'Institution identifier', scopeResult:'Server applicability explanation', returnDetail:'Return to policy details', title:'Policy author workspace', asOf:'Inventory as of', version:'Version', status:'State', reviewBy:'Review by', expires:'Expires', ongoing:'No expiry recorded', ownerMissing:'Owner not recorded', sourceMissing:'No source recorded', metadataMissing:'Legacy metadata is incomplete.',
}
const ES = { ...EN, overview:'Resumen', library:'Biblioteca de políticas', drafts:'Mis borradores', simulation:'Laboratorio de simulación', findings:'Hallazgos', review:'Cola de revisión', history:'Historial', search:'Buscar título, identificador, objetivo o fuente', groupBy:'Agrupar por', workspace:'Espacio de trabajo', module:'Módulo', category:'Categoría', organization:'Organización', jurisdiction:'Jurisdicción', framework:'Marco', duration:'Duración', state:'Estado', owner:'Responsable', at:'Fecha de consulta', apply:'Aplicar filtros', all:'Todos', policies:'Políticas distintas', versions:'Versiones', empty:'Ninguna política autorizada coincide con estos filtros.', open:'Abrir detalles de la política', back:'Volver a la biblioteca de políticas', unknown:'No evaluado', source:'Fuentes', scope:'Aplicabilidad y herencia', enforcement:'Cobertura de aplicación', dates:'Fechas de vigencia y revisión', evidence:'Hallazgos y garantías', historyTitle:'Historial de versiones autorizadas', title:'Espacio de autoría de políticas', asOf:'Inventario a fecha de', version:'Versión', status:'Estado', reviewBy:'Revisar antes de', expires:'Caduca', ongoing:'Sin caducidad registrada', ownerMissing:'Responsable no registrado', sourceMissing:'Sin fuente registrada', draftsEmpty:'No hay borradores autorizados para esta vista.', draft:'Borrador', reviewPacket:'Expediente de revisión' }
export const policyWorkspaceCopy = state => state.preferences?.language?.startsWith('es') ? ES : EN
const routes = [['studio','overview'],['policy-library','library'],['policy-drafts','drafts'],['policy-simulation','simulation'],['policy-findings','findings'],['policy-review','review'],['policy-history','history']]
export const policyWorkspaceRoutes = Object.freeze(routes.map(([id,key]) => Object.freeze({ id, label:EN[key] })))
export const policyWorkspaceResource = Object.freeze({ id:'policy-workspace', label:EN.title, path:'/v1/platform/policy-assurance' })
const filterNames = ['search','groupBy','workspace','module','category','organization','jurisdiction','framework','duration','state','owner','at']
const filtersOf = state => state.viewState?.policyFilters || {}
const isDraftRoute = route => ['policy-drafts','policy-review','policy-simulation'].includes(route)
const catalogPath = filters => `/v1/platform/policy-catalog?${new URLSearchParams({ history:'true', ...Object.fromEntries(filterNames.filter(key => filters[key]).map(key => [key, filters[key]])) })}`
const selected = value => value ? raw('selected') : ''
const control = (key,t,filters,values) => html`<label>${t[key]}${values ? html`<select name="${key}"><option value="">${t.all}</option>${values.map(value => html`<option value="${value}" ${selected(filters[key] === value)}>${t[value] || value}</option>`)}</select>` : html`<input name="${key}" type="${key === 'at' ? 'date' : 'search'}" value="${filters[key] || ''}" />`}</label>`
const filterForm = (state,body) => {
 const t=policyWorkspaceCopy(state), filters=filtersOf(state)
 return html`<form class="fields" data-form="policy-workspace-filters">${filterNames.map(key => control(key,t,filters,key==='groupBy' ? ['workspace','module','category','organization','jurisdiction','framework'] : key==='category' ? body.taxonomy?.categories : key==='framework' ? body.taxonomy?.frameworks : key==='duration' ? ['ongoing','temporary','seasonal','emergency'] : key==='state' ? ['active','scheduled','expired','superseded'] : null))}<button class="btn" type="submit">${t.apply}</button></form>`
}
const sourceList = (row,t) => row.metadata?.sources?.length ? html`<ul>${row.metadata.sources.map(source => html`<li><strong>${source.id}</strong> <span>${source.reference}</span> <span>${source.section || ''}</span></li>`)}</ul>` : html`<p>${t.sourceMissing}</p>`
const date = (value,f,t) => value ? f.date(value) : t.unknown
const rowView = (row,state) => {
 const t=policyWorkspaceCopy(state), f=createFormatters(state.preferences), m=row.metadata
 return html`<article class="card"><h3>${row.title}</h3><p><code>${row.id}</code> · ${t.version} ${f.number(row.version)} · ${row.inventory?.state || t.unknown}</p><p>${row.objective}</p><dl><dt>${t.owner}</dt><dd>${m?.ownerId || t.ownerMissing}</dd><dt>${t.enforcement}</dt><dd>${row.inventory?.enforcement || t.unknown}</dd><dt>${t.at}</dt><dd>${date(row.effectiveFrom,f,t)} — ${row.effectiveUntil ? date(row.effectiveUntil,f,t) : t.ongoing}</dd><dt>${t.reviewBy}</dt><dd>${date(m?.reviewBy,f,t)}</dd></dl>${sourceList(row,t)}<button type="button" class="btn" data-action="policy-workspace-open" data-id="${row.id}">${t.open}</button></article>`
}
const scopeForm = state => {
 const t=policyWorkspaceCopy(state)
 return html`<form class="fields" data-form="policy-workspace-scope">${['institution','organization','workspace','module','at'].map(key => html`<label>${t[key]}<input name="${key}" type="${key==='at' ? 'date' : 'text'}" ${['institution','organization'].includes(key) ? raw('required') : ''} /></label>`)}<button class="btn" type="submit">${t.checkScope}</button></form>`
}
const details = (body,state) => {
 const t=policyWorkspaceCopy(state), id=state.viewState?.policyId, rows=(body.rows || []).filter(row => row.id===id), f=createFormatters(state.preferences)
 if (body.scope) return html`<h3>${t.scopeResult}</h3><p>${body.precedence}</p>${renderApiRecord({scope:body.scope,at:body.at,rows:(body.rows || []).filter(row=>row.id===id)},0,state.preferences)}<button class="btn" data-action="policy-workspace-open" data-id="${id}">${t.returnDetail}</button>`
 return html`<button type="button" class="btn" data-action="policy-workspace-back">${t.back}</button>${rows.length ? html`<h3>${rows[0].title}</h3><p><code>${id}</code></p>${scopeForm(state)}<h4>${t.historyTitle}</h4>
 <div class="table-wrap"><table class="data policy-history-table">
     <thead><tr><th scope="col" class="col-version">${t.version}</th><th scope="col" class="col-state">${t.status}</th><th scope="col" class="col-owner">${t.owner}</th><th scope="col" class="col-dates">${t.dates}</th><th scope="col" class="col-review">${t.reviewBy}</th><th scope="col" class="col-sources">${t.source}</th></tr></thead>
     <tbody>${rows.map(row => html`<tr><td class="num">${f.number(row.version)}</td><td>${row.inventory?.state || t.unknown}</td><td>${row.metadata?.ownerId || t.ownerMissing}</td><td class="nowrap">${date(row.effectiveFrom,f,t)} — ${row.effectiveUntil ? date(row.effectiveUntil,f,t) : t.ongoing}</td><td class="nowrap">${date(row.metadata?.reviewBy,f,t)}</td><td class="num">${row.metadata?.sources?.length ? f.number(row.metadata.sources.length) : t.sourceMissing}</td></tr>`)}</tbody>
 </table></div>
 ${rows.map(row => html`<article class="card"><h5>${t.version} ${f.number(row.version)} · ${row.inventory?.state || t.unknown}</h5><p>${row.explanation}</p><h6>${t.source}</h6>${sourceList(row,t)}<h6>${t.scope}</h6><p>${t.reach}</p>${renderApiRecord(row.metadata || { message:t.metadataMissing },0,state.preferences)}<h6>${t.enforcement}</h6>${renderApiRecord({ enforcement:row.inventory?.enforcement, appliesTo:row.appliesTo, ruleMappings:row.metadata?.ruleMappings || [], dependencies:row.dependencies || [] },0,state.preferences)}${row.capabilities?.write?renderPolicyEditor({...row,effectiveFrom:''},state):''}<h6>${t.evidence}</h6><p>${t.notAssessed}</p></article>`)}` : html`<p role="status">${t.empty}</p>`}`
}
export const createPolicyWorkspace = () => ({
 viewState:true,
 allowsRead:(path,method)=>method==='POST'&&path==='/v1/platform/policies/compare',
 allows(path,method) {
  if (method==='POST' && (path==='/v1/platform/policy-assurance/reassess'||path==='/v1/platform/policy-findings/refresh'||/^\/v1\/platform\/policy-findings\/[a-f0-9]{32}\/actions$/.test(path)||/^\/v1\/platform\/policies\/drafts\/[a-zA-Z0-9_-]+\/(revise|scenarios)$/.test(path)))return true
  if (method!=='GET') return lifecycle.allows(path,method)
  if(path==='/v1/platform/policy-assurance'||path==='/v1/platform/policy-findings'||/^\/v1\/platform\/policies\/drafts\/[a-zA-Z0-9_-]+\/scenarios$/.test(path))return true
  if (path==='/v1/platform/policies/drafts') return true
  if (/^\/v1\/platform\/policy-catalog\/effective\?/.test(path)) { const q=new URL(path,'https://policy.invalid').searchParams; return [...q.keys()].every(key=>['institutionId','organizationId','workspaceId','moduleId','jurisdictions','at'].includes(key)) }
  try { const url=new URL(path,'https://policy.invalid'); return url.origin==='https://policy.invalid' && url.pathname==='/v1/platform/policy-catalog' && !url.hash && [...url.searchParams.keys()].every(key => ['history',...filterNames].includes(key)) } catch { return false }
 },
 readPath(resource,state) { return resource.id===policyWorkspaceResource.id ? state.route==='studio'?'/v1/platform/policy-assurance':state.route==='policy-findings'?'/v1/platform/policy-findings':isDraftRoute(state.route) ? '/v1/platform/policies/drafts' : catalogPath(filtersOf(state)) : resource.path },
 render(id,body,state) {
  if(id==='detail'&&body.report)return renderPolicyReport(body.report,state)
  if(id==='detail'&&body.scenarioSet)return renderPolicyScenarios(body.scenarioSet,state)
  if (id==='detail' && state.viewState?.policyId) return details(body,state)
  if (id!==policyWorkspaceResource.id) return undefined
  const t=policyWorkspaceCopy(state), f=createFormatters(state.preferences)
  if(state.route==='studio')return renderPolicyMonitor(body,state)
  if(state.route==='policy-findings')return renderPolicyFindings(body,state)
  if (isDraftRoute(state.route)) return renderPolicyDrafts(body,state)
  if (state.viewState?.policyId) return html`<h1>${t[routes.find(([route]) => route===state.route)?.[1] || 'library']}</h1><p>${t.historyTitle}</p>`
  const rows=body.rows || [], group=filtersOf(state).groupBy, facet={workspace:'workspaceIds',module:'moduleIds',category:'categories',organization:'organizationIds',jurisdiction:'jurisdictions',framework:'frameworks'}[group]
  return html`<h1>${t[routes.find(([route]) => route===state.route)?.[1] || 'overview']}</h1>${filterForm(state,body)}<dl><dt>${t.policies}</dt><dd>${f.number(body.total ?? new Set(rows.map(row => row.id)).size)}</dd><dt>${t.versions}</dt><dd>${f.number(body.versions ?? rows.length)}</dd><dt>${t.asOf}</dt><dd>${date(body.at,f,t)}</dd></dl><p>${t.grouped}</p>${state.route==='policy-findings' ? html`<p role="status">${t.notAssessed}</p>` : ''}${rows.length ? Object.entries(body.groups || { all:new Set(rows.map(row=>row.id)).size }).map(([name,count]) => html`<section aria-label="${name}"><h2>${name} (${f.number(count)})</h2>${rows.filter(row => facet ? (row.metadata?.[facet]?.length ? row.metadata[facet] : ['unclassified']).includes(name) : name==='all' || row.inventory?.state===name).map(row => rowView(row,state))}</section>`) : html`<p role="status">${t.empty}</p>`}`
 },
 bindings:{
  click:{...policyAuthoringBindings.click,
   'policy-workspace-open':(store,el) => { if (!store.setViewState({policyId:el.dataset.id}).ok) return; return store.loadDetail(catalogPath({search:el.dataset.id})) },
   'policy-workspace-back':store => { if (store.setViewState({policyId:null}).ok) return store.navigate('policy-library') },
  },
  submit:{...policyAuthoringBindings.submit,'policy-assurance-reassess':store=>store.change('/v1/platform/policy-assurance/reassess',{}), 'policy-workspace-scope':(store,form) => {
   const keys={institution:'institutionId',organization:'organizationId',workspace:'workspaceId',module:'moduleId',jurisdiction:'jurisdictions',at:'at'}
   const params=new URLSearchParams(Object.entries(keys).flatMap(([key,target])=>{const value=String(form.elements.namedItem(key)?.value || '').trim();return value ? [[target,value]] : []}))
   return store.loadDetail(`/v1/platform/policy-catalog/effective?${params}`)
  }, 'policy-workspace-filters':(store,form) => {
   const policyFilters=Object.fromEntries(filterNames.map(key=>[key,String(form.elements.namedItem(key)?.value || '').trim().slice(0,500)]))
   if (!store.setViewState({policyFilters,policyId:null}).ok) return
   return store.load()
  } },
 },
})
export const renderPolicyWorkspaceUnavailable = state => {
 const t=policyWorkspaceCopy(state)
 return html`<div class="stack"><h1>${t.title}</h1><p role="status">${t.demo}</p><p>${t.unavailable}</p></div>`
}
