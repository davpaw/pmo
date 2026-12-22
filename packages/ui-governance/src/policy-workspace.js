import {renderPolicyMonitor} from './policy-monitor.js'
import {renderPolicyAssistant,renderPolicyEditor,renderPolicyDrafts,renderPolicyScenarios,renderPolicyFindings,renderPolicyReport,policyAuthoringBindings} from './policy-authoring.js'
import { html, raw, createFormatters, button } from '@highered/shared-ui'
import { createGovernanceApi } from './api.js'
import { renderApiRecord } from '@highered/ui-kernel'
import { studioMessages } from './studio-copy.js'
import { renderAsOfForm, renderExportControls, historyDetail, historyBindings, isHistoryExportPath, AS_OF_PATH } from './policy-history-views.js'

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
const control = (key,t,filters,values) => values ? html`<div class="field"><label for="lib-${key}">${t[key]}</label><select id="lib-${key}" name="${key}"><option value="">${t.all}</option>${values.map(value => html`<option value="${value}" ${selected(filters[key] === value)}>${t[value] || value}</option>`)}</select></div>` : html`<div class="field"><label for="lib-${key}">${t[key]}</label><input id="lib-${key}" name="${key}" type="${key === 'at' ? 'date' : 'search'}" value="${filters[key] || ''}" /></div>`
// Stacked fields fit a narrow screen at large text. The open filters are listed by name and value, as sent.
const openFilters = (state,t) => {
 const sm=studioMessages(state.preferences), filters=filtersOf(state), open=filterNames.filter(key => filters[key])
 return html`<section aria-label="${sm.s('libOpenFilters')}" data-open-filters="${open.length}"><h2>${sm.m('libOpenFilters')}</h2>${open.length ? html`<ul>${open.map(key => html`<li data-filter="${key}">${sm.m('libFilterLine',{name:sm.s('lib'+({search:'Search',groupBy:'GroupBy',workspace:'Workspace',module:'Module',category:'Category',organization:'Organization',jurisdiction:'Jurisdiction',framework:'Framework',duration:'Duration',state:'State',owner:'Owner',at:'At'})[key]),value:filters[key]})}</li>`)}</ul>` : html`<p>${sm.m('libNoFilters')}</p>`}</section>`
}
const filterForm = (state,body) => {
 const t=policyWorkspaceCopy(state), filters=filtersOf(state)
 return html`<form class="fields" data-form="policy-workspace-filters">${filterNames.map(key => control(key,t,filters,key==='groupBy' ? ['workspace','module','category','organization','jurisdiction','framework'] : key==='category' ? body.taxonomy?.categories : key==='framework' ? body.taxonomy?.frameworks : key==='duration' ? ['ongoing','temporary','seasonal','emergency'] : key==='state' ? ['active','scheduled','expired','superseded'] : null))}${button({ label: t.apply, type: 'submit' })}</form>${openFilters(state,t)}`
}
const sourceList = (row,t) => row.metadata?.sources?.length ? html`<ul>${row.metadata.sources.map(source => html`<li><strong>${source.id}</strong> <span>${source.reference}</span> <span>${source.section || ''}</span></li>`)}</ul>` : html`<p>${t.sourceMissing}</p>`
const date = (value,f,t) => value ? f.date(value) : t.unknown
const rowView = (row,state) => {
 const t=policyWorkspaceCopy(state), f=createFormatters(state.preferences), m=row.metadata
 return html`<article class="card"><h3>${row.title}</h3><p><code>${row.id}</code> · ${t.version} ${f.number(row.version)} · ${row.inventory?.state || t.unknown}</p><p>${row.objective || studioMessages(state.preferences).m('libNotRecorded')}</p><dl><dt>${t.owner}</dt><dd>${m?.ownerId || t.ownerMissing}</dd><dt>${t.enforcement}</dt><dd>${row.inventory?.enforcement || t.unknown}</dd><dt>${t.at}</dt><dd>${date(row.effectiveFrom,f,t)} — ${row.effectiveUntil ? date(row.effectiveUntil,f,t) : t.ongoing}</dd><dt>${t.reviewBy}</dt><dd>${date(m?.reviewBy,f,t)}</dd></dl>${sourceList(row,t)}${button({ label: t.open, data: { action: 'policy-workspace-open', id: row.id } })}</article>`
}
const scopeForm = state => {
 const t=policyWorkspaceCopy(state)
 return html`<form class="fields" data-form="policy-workspace-scope">${['institution','organization','workspace','module','at'].map(key => html`<label>${t[key]}<input name="${key}" type="${key==='at' ? 'date' : 'text'}" ${['institution','organization'].includes(key) ? raw('required') : ''} /></label>`)}${button({ label: t.checkScope, type: 'submit' })}</form>`
}
const details = (body,state) => {
 const t=policyWorkspaceCopy(state), id=state.viewState?.policyId, rows=(body.rows || []).filter(row => row.id===id), f=createFormatters(state.preferences)
 if (body.scope) return html`<h3>${t.scopeResult}</h3><p>${body.precedence}</p>${renderApiRecord({scope:body.scope,at:body.at,rows:(body.rows || []).filter(row=>row.id===id)},0,state.preferences)}${button({ label: t.returnDetail, type: 'submit', data: { action: 'policy-workspace-open', id: id } })}`
 return html`${button({ label: t.back, data: { action: 'policy-workspace-back' } })}${rows.length ? html`<h3>${rows[0].title}</h3><p><code>${id}</code></p>${scopeForm(state)}<h4>${t.historyTitle}</h4>
 <div class="table-wrap"><table class="data policy-history-table">
     <thead><tr><th scope="col" class="col-version">${t.version}</th><th scope="col" class="col-state">${t.status}</th><th scope="col" class="col-owner">${t.owner}</th><th scope="col" class="col-dates">${t.dates}</th><th scope="col" class="col-review">${t.reviewBy}</th><th scope="col" class="col-sources">${t.source}</th></tr></thead>
     <tbody>${rows.map(row => html`<tr><td class="num">${f.number(row.version)}</td><td>${row.inventory?.state || t.unknown}</td><td>${row.metadata?.ownerId || t.ownerMissing}</td><td class="nowrap">${date(row.effectiveFrom,f,t)} — ${row.effectiveUntil ? date(row.effectiveUntil,f,t) : t.ongoing}</td><td class="nowrap">${date(row.metadata?.reviewBy,f,t)}</td><td class="num">${row.metadata?.sources?.length ? f.number(row.metadata.sources.length) : t.sourceMissing}</td></tr>`)}</tbody>
 </table></div>
 ${rows.map(row => html`<article class="card"><h5>${t.version} ${f.number(row.version)} · ${row.inventory?.state || t.unknown}</h5><p>${row.explanation}</p><h6>${t.source}</h6>${sourceList(row,t)}<h6>${t.scope}</h6><p>${t.reach}</p>${renderApiRecord(row.metadata || { message:t.metadataMissing },0,state.preferences)}<h6>${t.enforcement}</h6>${renderApiRecord({ enforcement:row.inventory?.enforcement, appliesTo:row.appliesTo, ruleMappings:row.metadata?.ruleMappings || [], dependencies:row.dependencies || [] },0,state.preferences)}${row.capabilities?.write?renderPolicyEditor({...row,effectiveFrom:''},state):''}<h6>${t.evidence}</h6><p>${t.notAssessed}</p></article>`)}` : html`<p role="status">${t.empty}</p>`}`
}
// The history filters use stacked fields so they fit a narrow screen at large text. Filters this view does not show are kept as hidden values.
const historyFilters = state => {
 const t=policyWorkspaceCopy(state), filters=filtersOf(state), shown=['search','state','at','owner']
 const field = key => key==='state'
  ? html`<div class="field"><label for="hist-${key}">${t[key]}</label><select id="hist-${key}" name="${key}"><option value="">${t.all}</option>${['active','scheduled','expired','superseded'].map(value => html`<option value="${value}" ${selected(filters[key]===value)}>${value}</option>`)}</select></div>`
  : html`<div class="field"><label for="hist-${key}">${t[key]}</label><input id="hist-${key}" name="${key}" type="${key==='at' ? 'date' : 'search'}" value="${filters[key] || ''}" /></div>`
 return html`<form class="fields" data-form="policy-workspace-filters">${shown.map(field)}${filterNames.filter(key => !shown.includes(key) && filters[key]).map(key => html`<input type="hidden" name="${key}" value="${filters[key]}" />`)}${button({ label: t.apply, type: 'submit' })}</form>`
}
// History tab (8.20.8). Server labels, identifiers and codes are shown as sent; only fixed words are translated. Read-only: a rollback is a new draft.
const listed = value => Array.isArray(value) ? value.join(', ') : value
const historyView = (body,state) => {
 const t=policyWorkspaceCopy(state), sm=studioMessages(state.preferences), f=createFormatters(state.preferences), rows=body.rows || []
 const none=sm.m('hcNotRecorded'), byId=new Map()
 for (const row of rows) byId.set(row.id,[...(byId.get(row.id) || []),row])
 const text = (value) => value===undefined || value===null || value==='' ? none : value
 const named = (id,name) => name ? `${name} (${id})` : id
 const reviewers = row => row.publication?.reviewers?.length ? row.publication.reviewers.map(r => named(r.actorId,r.name)).join(', ') : none
 const section = ([id,list]) => {
  const versions=[...list].sort((a,b) => b.version-a.version), picked=state.viewState?.historyCompare?.[id]
  const later=versions.find(v => v.version===picked?.b) || versions[0], earlier=versions.find(v => v.version===picked?.a) || versions.find(v => v.version<later.version)
  const option = (value,chosen) => html`<option value="${value.version}" ${selected(value===chosen)}>${t.version} ${f.number(value.version)}</option>`
  const fields = [
   [sm.m('hcFTitle'),v => text(v.title)], [sm.m('hcFObjective'),v => text(v.objective)], [sm.m('hcFText'),v => text(v.explanation)], [sm.m('hcFEffect'),v => text(v.effect)],
   [sm.m('hcFFrom'),v => date(v.effectiveFrom,f,t)], [sm.m('hcFUntil'),v => v.effectiveUntil ? date(v.effectiveUntil,f,t) : t.ongoing], [t.owner,v => text(v.metadata?.ownerId)], [sm.m('hcFReview'),v => date(v.metadata?.reviewBy,f,t)],
   [sm.m('hcFEnforcement'),v => text(v.inventory?.enforcement)], [sm.m('hcFFrameworks'),v => text(listed(v.metadata?.frameworks?.length ? v.metadata.frameworks : null))], [sm.m('hcFSources'),v => text(listed(v.metadata?.sources?.map(s => `${s.reference} ${s.section || ''}`.trim())))],
   [sm.m('hcFConditions'),v => text(v.conditions ? JSON.stringify(v.conditions) : null)],
   [sm.m('histAuthor'),v => v.provenance?.authorId ? named(v.provenance.authorId,v.provenance.authorName) : none], [sm.m('histReviewers'),reviewers], [sm.m('histReason'),v => text(v.provenance?.reason)],
  ]
  const same = (a,b) => JSON.stringify(a)===JSON.stringify(b) ? sm.m('histSame') : sm.m('histChanged')
  const compare = earlier && later && earlier!==later ? html`<div class="table-wrap"><table class="data"><caption>${sm.m('histCompareCaption',{older:sm.number(earlier.version),newer:sm.number(later.version)})}</caption>
    <thead><tr><th scope="col">${sm.m('histField')}</th><th scope="col">${t.version} ${f.number(earlier.version)}</th><th scope="col">${t.version} ${f.number(later.version)}</th><th scope="col">${sm.m('histChanged')}</th></tr></thead>
    <tbody>${fields.map(([name,read]) => { const a=read(earlier), b=read(later); return html`<tr><th scope="row">${name}</th><td>${a}</td><td>${b}</td><td>${same(a,b)}</td></tr>` })}</tbody></table></div>` : html`<p role="status">${sm.m('histCompareOne')}</p>`
  const write=Boolean(versions[0].capabilities?.write)
  const back=versions.filter(v => v.version<versions[0].version)
  return html`<article class="card" data-history="${id}" aria-labelledby="hist-${id}"><h2 id="hist-${id}">${versions[0].title}</h2><p><code>${id}</code> · ${sm.m('histCount',{count:versions.length})}</p>
   <div class="table-wrap"><table class="data policy-history-table"><caption>${sm.m('histVersions')}</caption>
    <thead><tr><th scope="col" class="col-version">${t.version}</th><th scope="col">${sm.m('hcState')}</th><th scope="col" class="col-dates">${sm.m('hcEffective')}</th><th scope="col">${sm.m('histPublished')}</th><th scope="col">${sm.m('histAuthor')}</th><th scope="col">${sm.m('histReviewers')}</th><th scope="col">${sm.m('histReason')}</th></tr></thead>
    <tbody>${versions.map(v => html`<tr data-version="${v.version}"><td class="num">${f.number(v.version)}</td><td>${text(v.inventory?.state)}</td><td class="nowrap">${date(v.effectiveFrom,f,t)} — ${v.effectiveUntil ? date(v.effectiveUntil,f,t) : t.ongoing}</td><td class="nowrap">${v.publication?.at ? f.dateTime(v.publication.at) : none}</td><td>${v.provenance?.authorId ? named(v.provenance.authorId,v.provenance.authorName) : none}</td><td>${reviewers(v)}</td><td>${text(v.provenance?.reason)}</td></tr>`)}</tbody></table></div>
   <h3>${sm.m('histCompare')}</h3>
   ${versions.length>1 ? html`<form class="fields" data-form="policy-history-compare" data-id="${id}"><div class="field"><label for="hist-a-${id}">${sm.m('hcCompareEarlier')}</label><select id="hist-a-${id}" name="a">${versions.map(v => option(v,earlier))}</select></div><div class="field"><label for="hist-b-${id}">${sm.m('hcCompareLater')}</label><select id="hist-b-${id}" name="b">${versions.map(v => option(v,later))}</select></div>${button({ label: sm.s('hcCompareShow'), type: 'submit' })}</form>` : ''}
   ${compare}
   ${renderExportControls(id,state)}
   ${back.length ? html`<h3>${sm.m('hcRollbackHeading')}</h3>${write ? html`<form class="fields" data-form="policy-history-rollback" data-id="${id}"><div class="field"><label for="hist-v-${id}">${sm.m('hcRollbackVersion')}</label><select id="hist-v-${id}" name="version">${back.map(v => html`<option value="${v.version}">${t.version} ${f.number(v.version)}</option>`)}</select></div><div class="field"><label for="hist-d-${id}">${sm.m('hcRollbackDate')}</label><input id="hist-d-${id}" name="effectiveFrom" type="date" required /></div><div class="field"><label for="hist-n-${id}">${sm.m('hcRollbackReason')}</label><input id="hist-n-${id}" name="changeNote" type="text" maxlength="500" required /></div><p data-editor-error role="alert" tabindex="-1"></p>${button({ label: sm.s('hcRollbackSubmit'), type: 'submit' })}</form>` : html`<p>${sm.m('hcRollbackReader')}</p>`}<p class="muted">${sm.m('hcRollbackNote')}</p>` : ''}
  </article>`
 }
 return html`<h1>${sm.m('histTitle')}</h1><p class="muted">${sm.m('histSub')}</p><p role="status">${sm.m('hcNote')}</p>${historyFilters(state)}${renderAsOfForm(state)}<p><strong>${sm.m('histAsOf')}:</strong> ${body.at ? f.dateTime(body.at) : t.unknown}</p><dl><dt>${t.policies}</dt><dd>${f.number(body.total ?? byId.size)}</dd><dt>${t.versions}</dt><dd>${f.number(body.versions ?? rows.length)}</dd></dl>${byId.size ? [...byId].map(section) : html`<p role="status">${sm.m('hcEmpty')}</p>`}`
}
export const createPolicyWorkspace = () => ({
 viewState:true,
 allowsRead:(path,method)=>method==='POST'&&(path==='/v1/platform/policies/compare'||path===AS_OF_PATH),
 allows(path,method) {
  if (method==='POST' && (path==='/v1/platform/policy-assurance/reassess'||path==='/v1/platform/policy-assistant/proposals'||path==='/v1/platform/policies/rollback'||path==='/v1/platform/policy-findings/refresh'||/^\/v1\/platform\/policy-findings\/[a-f0-9]{32}\/(actions|decision|draft)$/.test(path)||/^\/v1\/platform\/policies\/drafts\/[a-zA-Z0-9_-]+\/(revise|scenarios|discard|duplicate)$/.test(path)))return true
  if (method!=='GET') return lifecycle.allows(path,method)
  if(path==='/v1/platform/policy-assurance'||path==='/v1/platform/policy-findings'||/^\/v1\/platform\/policies\/drafts\/[a-zA-Z0-9_-]+\/scenarios$/.test(path))return true
  if (path==='/v1/platform/policies/drafts') return true
  if (isHistoryExportPath(path)) return true
  if (/^\/v1\/platform\/policy-catalog\/effective\?/.test(path)) { const q=new URL(path,'https://policy.invalid').searchParams; return [...q.keys()].every(key=>['institutionId','organizationId','workspaceId','moduleId','jurisdictions','at'].includes(key)) }
  try { const url=new URL(path,'https://policy.invalid'); return url.origin==='https://policy.invalid' && url.pathname==='/v1/platform/policy-catalog' && !url.hash && [...url.searchParams.keys()].every(key => ['history',...filterNames].includes(key)) } catch { return false }
 },
 readPath(resource,state) { return resource.id===policyWorkspaceResource.id ? state.route==='studio'?'/v1/platform/policy-assurance':state.route==='policy-findings'?'/v1/platform/policy-findings':isDraftRoute(state.route) ? '/v1/platform/policies/drafts' : catalogPath(filtersOf(state)) : resource.path },
 render(id,body,state) {
  if(id==='detail'){const h=historyDetail(body,state);if(h)return h}
  if(id==='detail'&&body.report)return renderPolicyReport(body.report,state)
  if(id==='detail'&&body.scenarioSet)return renderPolicyScenarios(body.scenarioSet,state)
  if (id==='detail' && state.viewState?.policyId) return details(body,state)
  if (id!==policyWorkspaceResource.id) return undefined
  const t=policyWorkspaceCopy(state), f=createFormatters(state.preferences)
  if(state.route==='studio')return html`${renderPolicyMonitor(body,state)}${renderPolicyAssistant(body,state)}`
  if(state.route==='policy-findings')return renderPolicyFindings(body,state)
  if(state.route==='policy-history'&&!state.viewState?.policyId)return historyView(body,state)
  if (isDraftRoute(state.route)) return renderPolicyDrafts(body,state)
  if (state.viewState?.policyId) return html`<h1>${t[routes.find(([route]) => route===state.route)?.[1] || 'library']}</h1><p>${t.historyTitle}</p>`
  const rows=body.rows || [], group=filtersOf(state).groupBy, facet={workspace:'workspaceIds',module:'moduleIds',category:'categories',organization:'organizationIds',jurisdiction:'jurisdictions',framework:'frameworks'}[group]
  return html`<h1>${t[routes.find(([route]) => route===state.route)?.[1] || 'overview']}</h1>${filterForm(state,body)}<dl><dt>${t.policies}</dt><dd>${f.number(body.total ?? new Set(rows.map(row => row.id)).size)}</dd><dt>${t.versions}</dt><dd>${f.number(body.versions ?? rows.length)}</dd><dt>${t.asOf}</dt><dd>${date(body.at,f,t)}</dd></dl><p>${t.grouped}</p>${state.route==='policy-findings' ? html`<p role="status">${t.notAssessed}</p>` : ''}${rows.length ? Object.entries(body.groups || { all:new Set(rows.map(row=>row.id)).size }).map(([name,count]) => html`<section aria-label="${name}"><h2>${name} (${f.number(count)})</h2>${rows.filter(row => facet ? (row.metadata?.[facet]?.length ? row.metadata[facet] : ['unclassified']).includes(name) : name==='all' || row.inventory?.state===name).map(row => rowView(row,state))}</section>`) : html`<p role="status">${t.empty}</p>`}`
 },
 bindings:{
  click:{...policyAuthoringBindings.click,...historyBindings.click,
   'policy-workspace-open':(store,el) => { if (!store.setViewState({policyId:el.dataset.id}).ok) return; return store.loadDetail(catalogPath({search:el.dataset.id})) },
   'policy-workspace-back':store => { if (store.setViewState({policyId:null}).ok) return store.navigate('policy-library') },
  },
  submit:{...policyAuthoringBindings.submit,...historyBindings.submit,
   'policy-history-compare':(store,form) => { const pick=name => Number(form.elements.namedItem(name)?.value); const id=form.dataset.id; if (Number.isFinite(pick('a')) && Number.isFinite(pick('b'))) return store.setViewState({historyCompare:{...(store.getState().viewState?.historyCompare || {}),[id]:{a:pick('a'),b:pick('b')}}}) },
   'policy-history-rollback':(store,form) => { const value=name => String(form.elements.namedItem(name)?.value || '').trim(); if (!/^\d{4}-\d{2}-\d{2}$/.test(value('effectiveFrom')) || !value('changeNote')) return { ok:false, code:'INVALID_ROLLBACK' }; return store.change('/v1/platform/policies/rollback',{policyId:form.dataset.id,version:Number(value('version')),effectiveFrom:`${value('effectiveFrom')}T00:00:00.000Z`,effectiveUntil:null,changeNote:value('changeNote')}) },
   'policy-assurance-reassess':store=>store.change('/v1/platform/policy-assurance/reassess',{}), 'policy-workspace-scope':(store,form) => {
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
