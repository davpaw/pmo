import {POLICY_FINDING_VERSION,policyFindingRecordErrors} from '../../../src/contracts/policy-assurance.js'
import {html, raw, createFormatters, button, toHtml} from '@highered/shared-ui'
import {renderApiRecord} from '@highered/ui-kernel'
import {studioMessages} from './studio-copy.js'
import {REVIEW_DUE_DAYS,reviewDueAt} from './policies.js'
import {POLICY_KINDS,POLICY_EFFECTS,POLICY_AUTHORITIES,POLICY_METADATA_VERSION,POLICY_CONTRACT_VERSION,POLICY_SYMBOLIC_OPERATORS,validatePolicy,findPolicyConflicts} from '../../../src/contracts/policy.js'
const messages={en:{noDrafts:'No authorized drafts are available in this view.',history:'History',unsupported:'Finding records are incomplete or use an unsupported version. Refresh before taking an action.',unknownRevision:'Revision unavailable',consentScope:'Required consent scope',approverRole:'Required reviewer role',lab:'Simulation lab',reviewQueue:'Review queue',edit:'Edit source-aware draft',new:'Create a policy draft',save:'Save draft',title:'Title',objective:'Objective',explanation:'Policy narrative',kind:'Policy kind',effect:'Outcome',authority:'Authority',effectiveFrom:'Effective from',effectiveUntil:'Effective until',changeNote:'Reason for change',metadata:'Sources, organization scope, ownership, duration and mappings (JSON)',conditions:'Executable conditions (JSON)',appliesTo:'Governed work units and roles (JSON)',id:'Policy identifier',packet:'Independent review packet',before:'Previous published version',candidate:'Candidate version',unavailable:'Previous version is not available in this scope.',reason:'Independent rationale',approve:'Approve',reject:'Reject',scenario:'Manage synthetic scenarios',cases:'Synthetic scenario definitions (JSON)',at:'Analysis date',replay:'Also replay authorized historical requests',saveCases:'Save scenario set',simulate:'Run saved scenarios',compare:'Compare selected drafts',submit:'Submit for independent review',publish:'Publish reviewed version',revise:'Revise draft',findings:'Findings',collect:'Collect current report findings',unassessed:'No findings have been collected. This does not establish that there are no issues.',action:'Finding action',owner:'Owner identifier',due:'Due date',expires:'Acceptance expires',draft:'Corrective draft identifier',record:'Record finding action',corrective:'Open corrective draft',report:'Pinned simulation report',limits:'Bounded analysis; unassessed areas are not certification.',inputs:'Synthetic case inputs remain author-only. Scenario scope and ancestry are validated by the server.',invalid:'Check structured input and required fields. No request was sent.',large:'The editor input exceeds its local bound; use a smaller change.',stale:'The report is stale. Run the current scenarios and obtain fresh independent reviews.',pending:'The outcome is not confirmed. Keep these inputs and refresh before another write.'},es:{edit:'Editar borrador con fuentes',new:'Crear borrador de política',save:'Guardar borrador',title:'Título',objective:'Objetivo',explanation:'Texto de la política',changeNote:'Motivo del cambio',reason:'Motivo independiente',approve:'Aprobar',reject:'Rechazar',scenario:'Gestionar escenarios sintéticos',saveCases:'Guardar escenarios',simulate:'Ejecutar escenarios guardados',compare:'Comparar borradores seleccionados',submit:'Enviar a revisión independiente',publish:'Publicar versión revisada',findings:'Hallazgos',owner:'Identificador del responsable',due:'Fecha límite',expires:'La aceptación caduca',record:'Registrar acción',report:'Informe de simulación vinculado'}}
Object.assign(messages.es,{history:'Historial',unsupported:'Los hallazgos están incompletos o usan una versión no compatible. Actualice antes de actuar.',unknownRevision:'Revisión no disponible',consentScope:'Ámbito de consentimiento requerido',approverRole:'Rol de revisión requerido',lab:'Laboratorio de simulación',reviewQueue:'Cola de revisión',kind:'Tipo de política',effect:'Resultado',authority:'Autoridad',effectiveFrom:'Vigente desde',effectiveUntil:'Vigente hasta',metadata:'Fuentes, alcance, responsables, duración y correspondencias (JSON)',conditions:'Condiciones ejecutables (JSON)',appliesTo:'Unidades de trabajo y roles (JSON)',id:'Identificador de política',packet:'Expediente de revisión independiente',before:'Versión publicada anterior',candidate:'Versión propuesta',unavailable:'La versión anterior no está disponible en este ámbito.',cases:'Definiciones de escenarios sintéticos (JSON)',at:'Fecha del análisis',replay:'Repetir también solicitudes históricas autorizadas',revise:'Revisar borrador',collect:'Recopilar hallazgos de informes actuales',unassessed:'No se han recopilado hallazgos. Esto no demuestra que no haya problemas.',noDrafts:'No hay borradores autorizados para esta vista.',action:'Acción sobre el hallazgo',draft:'Identificador del borrador correctivo',corrective:'Abrir borrador correctivo',limits:'Análisis limitado; las áreas no evaluadas no constituyen una certificación.',inputs:'Las entradas sintéticas solo están disponibles para su autor. El servidor valida el ámbito y sus relaciones.',invalid:'Revise los datos estructurados y los campos obligatorios. No se envió ninguna solicitud.',large:'La entrada supera el límite local del editor. Use un cambio menor.',stale:'El informe ha quedado obsoleto. Ejecute los escenarios actuales y obtenga nuevas revisiones independientes.',pending:'El resultado no está confirmado. Conserve estas entradas y actualice antes de volver a escribir.'})
const copy=state=>({...messages.en,...(state.preferences?.language?.startsWith('es')?messages.es:{})})
const field=(form,key)=>String(form.elements.namedItem(key)?.value||'').trim()
const json=(form,key)=>JSON.parse(field(form,key)||'null')
const input=(key,label,value='',type='text',required=false,attrs='')=>html`<label>${label}<input name="${key}" type="${type}" value="${value??''}" ${required?raw('required'):''} ${attrs?raw(attrs):''} /></label>`
const structured=(key,label,value)=>html`<label>${label}<textarea name="${key}" rows="8" spellcheck="false" dir="ltr">${JSON.stringify(value,null,2)}</textarea></label>`
const select=(key,label,value,options)=>html`<label>${label}<select name="${key}">${options.map(option=>html`<option value="${option}" ${option===value?raw('selected'):''}>${option}</option>`)}</select></label>`
const BUILDER_ROWS=4
const CANONICAL_OP={'>':'gt','<':'lt','=':'equals','<>':'not_equals','IN':'in',always:'always',never:'never',gte:'gte',lte:'lte',gt:'gt',lt:'lt',equals:'equals',not_equals:'not_equals',in:'in'}
const SYMBOLIC_OP={gt:'>',lt:'<',equals:'=',not_equals:'<>',in:'IN'}
const normalizeOperator=value=>CANONICAL_OP[String(value||'').trim()]||String(value||'').trim().toLowerCase()
const normalizeLogicOperator=value=>{const logic=String(value||'').trim().toUpperCase();return ['AND','OR','NOT'].includes(logic)?logic:null}
const asLiteral=(value)=>{const text=String(value||'').trim();if(!text)return undefined;try{return JSON.parse(text)}catch{return /^-?\d+(\.\d+)?$/.test(text)?Number(text):text}}
const symbolicOperator=value=>SYMBOLIC_OP[String(value||'').trim()]||String(value||'').trim()
const conditionFromRows=(logic,rows)=>{
 if(!rows.length)return null
 if(logic==='NOT')return {operator:'NOT',condition:rows[0]}
 if(rows.length===1)return rows[0]
 return {operator:logic,conditions:rows}
}
const rowFromNode=(node,target='root')=>({
 target,
 source:node?.source,
 operator:symbolicOperator(node?.operator||''),
 value:node?.value,
})
const builderConditionFromForm=(form)=>{
 const root=normalizeLogicOperator(field(form,'builderRoot'))||'AND'
 const group1Root=normalizeLogicOperator(field(form,'builderGroup1Root'))||'AND'
 const rootRows=[]
 const groupRows=[]
 for(let i=1;i<=BUILDER_ROWS;i++){
  const target=field(form,`builderTarget${i}`)||'root'
  const source=field(form,`builderSource${i}`)
  const symbolic=field(form,`builderOperator${i}`)
  const valueRaw=field(form,`builderValue${i}`)
  if(!source&&!symbolic&&!valueRaw)continue
  if(!symbolic)return {ok:false,error:'Logic builder row is missing an operator.'}
  const operator=normalizeOperator(symbolic)
  if(!operator)return {ok:false,error:'Logic builder row has an invalid operator.'}
  if(['always','never'].includes(operator)){
   const leaf={operator}
   if(target==='group1')groupRows.push(leaf)
   else rootRows.push(leaf)
   continue
  }
  if(!source)return {ok:false,error:'Logic builder row is missing source.path.'}
  const value=asLiteral(valueRaw)
  if(value===undefined&&operator!=='always'&&operator!=='never')return {ok:false,error:'Logic builder row is missing a value.'}
  const leaf={source:{path:source},operator,value}
  if(target==='group1')groupRows.push(leaf)
  else rootRows.push(leaf)
 }
 const groupCondition=conditionFromRows(group1Root,groupRows)
 const combined=groupCondition?[...rootRows,groupCondition]:rootRows
 return {ok:true,condition:conditionFromRows(root,combined)}
}
const builderDefaults=(conditions=[])=>{
 const baseRows=[]
 const first=Array.isArray(conditions)?conditions[0]:null
 let root='AND'
 let nodes=Array.isArray(conditions)?conditions:[]
 if(first&&first.operator==='NOT'&&first.condition){
  root='NOT'
  nodes=[first.condition]
 }else if(first&&['AND','OR'].includes(first.operator)&&Array.isArray(first.conditions)){
  root=first.operator
  nodes=first.conditions
 }
 let group1Root='AND'
 let groupRows=[]
 for(const node of nodes){
  if(node&&node.operator==='NOT'&&node.condition&&!groupRows.length){
   group1Root='NOT'
   groupRows=[rowFromNode(node.condition,'group1')]
   continue
  }
  if(node&&['AND','OR'].includes(node.operator)&&Array.isArray(node.conditions)&&!groupRows.length){
   group1Root=node.operator
   groupRows=node.conditions.map(item=>rowFromNode(item,'group1'))
   continue
  }
  baseRows.push(rowFromNode(node,'root'))
 }
 const rows=[...baseRows,...groupRows]
 return {root,group1Root,rows}
}
const path=id=>`/v1/platform/policies/drafts/${encodeURIComponent(id)}`
const records=store=>store.getState().resources['policy-workspace']?.data?.drafts||[]
const localError=(form,text)=>{const notice=form.querySelector('[data-editor-error]');if(notice){notice.textContent=text;notice.focus()}}
const guarded=(fn)=>async(store,form,event)=>{try{return await fn(store,form,event)}catch{localError(form,copy(store.getState()).invalid);return{ok:false,code:'INVALID_INPUT'}}}
export const renderPolicyEditor=(policy,state,draft=null)=>{
 const t=copy(state),buffer=state.viewState?.policyEditor,values=buffer?.id===(draft?.id||`new-${policy.id}@${policy.version||0}`)?buffer.values:null
 const p=values?{...policy,...values}:policy
 const immutableId=Boolean(draft?.id)
 const defaults=builderDefaults(values?JSON.parse(values.conditions||'[]'):policy.conditions||[])
 return html`<form class="stack" data-form="policy-source-editor" data-id="${draft?.id||''}" data-revision="${draft?.revision||0}" data-policy-id="${policy.id}" data-policy-version="${policy.version||0}"><h3>${draft?t.edit:t.new}</h3><p>${t.inputs}</p><p data-editor-error role="alert" tabindex="-1"></p>${input('id',t.id,p.id,'text',true,immutableId?'readonly aria-readonly="true"':'')}${input('title',t.title,p.title,'text',true)}${input('objective',t.objective,p.objective,'text',true)}<label>${t.explanation}<textarea name="explanation" required rows="5">${p.explanation||''}</textarea></label><div class="fields">${select('kind',t.kind,p.kind,POLICY_KINDS)}${select('effect',t.effect,p.effect,POLICY_EFFECTS)}${select('authority',t.authority,p.authority,POLICY_AUTHORITIES)}${input('effectiveFrom',t.effectiveFrom,p.effectiveFrom,'date',true)}${input('effectiveUntil',t.effectiveUntil,p.effectiveUntil,'date')}</div>${structured('metadata',t.metadata,values?JSON.parse(values.metadata||'null'):policy.metadata||null)}<fieldset class="stack"><legend>Visual logic builder</legend><p class="muted">Compose rule logic using symbolic operators. JSON conditions remain available as fallback.</p>${select('builderRoot','Root logic',defaults.root,['AND','OR','NOT'])}${select('builderGroup1Root','Nested group logic',defaults.group1Root,['AND','OR','NOT'])}${Array.from({length:BUILDER_ROWS},(_,idx)=>{const row=defaults.rows[idx]||{};return html`<div class="fields">${select(`builderTarget${idx+1}`,'target',row.target||'root',['root','group1'])}${input(`builderSource${idx+1}`,'source.path',row.source?.path||'')}${select(`builderOperator${idx+1}`,'operator',row.operator||'',POLICY_SYMBOLIC_OPERATORS)}${input(`builderValue${idx+1}`,'value (JSON literal)',row.value===undefined?'':JSON.stringify(row.value))}</div>`})}</fieldset>${structured('conditions',t.conditions,values?JSON.parse(values.conditions||'[]'):policy.conditions||[])}${structured('appliesTo',t.appliesTo,values?JSON.parse(values.appliesTo||'{}'):policy.appliesTo||{})}${input('consentScope',t.consentScope,p.consentScope)}${input('approverRole',t.approverRole,p.approverRole)}${input('changeNote',t.changeNote,values?.changeNote||'','text',true)}${button({ label: t.save, type: 'submit' })}</form>`
}
export const renderPolicyReport=(report,state)=>{
 const t=copy(state),f=createFormatters(state.preferences)
 return html`<section class="stack"><h3>${t.report}</h3><p>${report.mode}</p><p>${t.limits}</p>${renderApiRecord({id:report.id,pins:report.pins,coverage:report.coverage,findings:report.findings,blocking:report.blocking,bounds:report.bounds,unassessed:report.unassessed,historical:report.historical},0,state.preferences)}${(report.results||[]).map(result=>html`<details><summary>${result.id} · ${f.dateTime(result.at)}</summary>${renderApiRecord({scope:result.scope,before:result.before,after:result.after,changes:result.changes,trace:result.trace,missingFacts:result.missingFacts,expected:result.expected,expectedMet:result.expectedMet},0,state.preferences)}</details>`)}</section>`
}
const DIFF_FIELDS=['title','objective','kind','effect','authority','effectiveFrom','effectiveUntil','approverRole','consentScope']
// Current and proposed values come from the server records. Codes are shown as the server sends them, never reinterpreted.
const changedFields=(before,after)=>DIFF_FIELDS.filter(key=>String(before?.[key]??'')!==String(after?.[key]??''))
// Review packet facts for the Review queue: who wrote it, when it was sent, the sample due date and the simulation summary, as the server sent them.
const renderReviewPacket=(d,sm,f)=>{
 // A stored due time is the server's target for this draft; without one the 5-day target is derived here and labelled as a target.
 const stored=Number.isFinite(Date.parse(d.dueAt))?d.dueAt:'',due=stored||reviewDueAt(d.submittedAt),sum=d.simulation?.summary
 const dueText=!due?sm.m('rvNoDate'):stored?sm.m(d.overdue?'rvOverdueSince':'rvDueOn',{date:plain(f.date(due))}):f.date(due)
 return html`<dl class="compare" data-packet="${d.id}"><div><dt>${sm.m('rvAuthor')}</dt><dd>${d.author?.id||sm.m('rvNoDate')}</dd></div><div><dt>${sm.m('rvSent')}</dt><dd>${Number.isFinite(Date.parse(d.submittedAt))?f.dateTime(d.submittedAt):sm.m('rvNoDate')}</dd></div><div><dt>${sm.m('rvDue')}</dt><dd data-due="${stored?(d.overdue?'overdue':'due'):'target'}">${dueText}${due?html` <span class="muted">${stored?sm.m('rvDueStoredNote',{days:REVIEW_DUE_DAYS}):sm.m('rvDueNote',{days:REVIEW_DUE_DAYS})}</span>`:''}</dd></div><div><dt>${sm.m('rvSimulation')}</dt><dd>${sum?sm.m('rvConnSim',{replayed:sm.number(sum.replayed||0),unchanged:sm.number(sum.unchanged||0),looser:sm.number(sum.looser||0),stricter:sm.number(sum.stricter||0)}):sm.m('rvNoSim')}</dd></div></dl>${d.assuranceStale||!d.simulation?html`<p role="alert">${d.simulation?sm.m('rvConnStale'):sm.m('rvConnNoSim')}</p>`:''}`
}
// Decided reviews across the drafts this person may read, newest first and bounded. Reviewers are shown by identifier, never by name.
const DECIDED_LIMIT=20
const decidedReviews=drafts=>drafts.flatMap(d=>[...(d.reviewHistory||[]),...(d.reviews||[])].filter(r=>['approve','reject','changes'].includes(r.decision)&&Number.isFinite(Date.parse(r.at)))
 .map(r=>({title:d.policy?.title||d.id,by:r.actorId,decision:r.decision,at:r.at,reason:r.rationale}))).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))
const renderDecidedReviews=(drafts,sm,f)=>{
 const all=decidedReviews(drafts),shown=all.slice(0,DECIDED_LIMIT)
 return html`<section class="stack" data-decided-reviews aria-labelledby="rv-decided-conn"><h2 id="rv-decided-conn">${sm.m('rvDecidedConnHeading')}</h2>${shown.length?html`<ul class="plain">${shown.map(r=>html`<li data-decision="${r.decision}">${sm.m('rvDecidedConnLine',{title:r.title,decision:sm.s('rvDecisionWord.'+r.decision),by:r.by,date:plain(f.dateTime(r.at)),reason:String(r.reason??'').trim()||sm.s('rvNoReason')})}</li>`)}</ul>${all.length>shown.length?html`<p class="muted">${sm.m('rvDecidedConnMore',{count:all.length-shown.length})}</p>`:''}`:html`<p class="muted">${sm.m('rvDecidedConnEmpty')}</p>`}</section>`
}
// The server's replay summary for the Simulation lab, or the plain statement that none is recorded, as the server sent them.
const OUTCOMES=['allow','require_approval','recommend_only','require_consent','deny'],DIRECTIONS=['looser','stricter','mixed'],REASONS=['outcome','consent','approval','executable']
const outcomeCounts=(by,sm)=>sm.m('labCounts',Object.fromEntries(OUTCOMES.map(o=>[o,sm.number(Number.isSafeInteger(by?.[o])?by[o]:0)])))
const flippedLine=(c,sm)=>{const words=x=>OUTCOMES.includes(x?.outcome)?sm.s('labOutcome.'+x.outcome):sm.s('labReason.other');return sm.m('labFlippedLine',{n:sm.number(c.caseRef),units:(c.workUnitIds||[]).join(', '),direction:sm.s('labDir.'+(DIRECTIONS.includes(c.direction)?c.direction:'other')),reason:sm.s('labReason.'+(REASONS.includes(c.reason)?c.reason:'other')),before:words(c.before),after:words(c.after)})}
// The versioned run: which numbered run it is, before and after counts and the cases that flip with the reason, as the server sent them. A run is kept, never overwritten; the latest is the one in the review packet.
const renderRunEvidence=(d,sm,f)=>{const run=d.simulation?.run,cmp=run?.comparison;if(!run)return html`<dl class="compare" data-run-evidence="${d.id}"><div><dt>${sm.m('labBefore')}</dt><dd>${sm.m('labNoBreakdown')}</dd></div></dl>`
 const set=run.caseSet?sm.s('labCaseSet.'+(run.caseSet==='history'?'history':'synthetic')):''
 return html`<dl class="compare" data-run-evidence="${d.id}"><div data-run-version="${run.version}"><dt>${sm.m('labRunLabel')}</dt><dd>${sm.m('labRunVersion',{version:sm.number(run.version),at:Number.isFinite(Date.parse(run.at))?toHtml(f.dateTime(run.at)):sm.s('rvNoDate'),cases:Number.isSafeInteger(run.caseCount)?run.caseCount:0})} ${set?sm.m('labRunSet',{set}):''}</dd></div>${cmp?html`<div data-lab-before><dt>${sm.m('labBefore')}</dt><dd>${outcomeCounts(cmp.before,sm)}</dd></div><div data-lab-after><dt>${sm.m('labAfter')}</dt><dd>${outcomeCounts(cmp.after,sm)}</dd></div>`:html`<div><dt>${sm.m('labBefore')}</dt><dd>${sm.m('labNoBreakdown')}</dd></div>`}</dl>${cmp?html`<section data-lab-flipped aria-label="${sm.s('labFlippedHeading')}"><h4>${sm.m('labFlippedHeading')}</h4>${(cmp.flipped||[]).length?html`<p>${sm.m('labFlippedSummary',{total:Number.isSafeInteger(cmp.flippedTotal)?cmp.flippedTotal:cmp.flipped.length,shown:cmp.flipped.length})}</p><ul class="plain">${cmp.flipped.map(c=>html`<li data-flipped-case="${c.caseRef}">${flippedLine(c,sm)}</li>`)}</ul>`:html`<p>${sm.m('labFlippedNone')}</p>`}</section>`:''}`}
// The server's recorded run for the Simulation lab.
const renderLabRun=(d,sm,f)=>{const sum=d.simulation?.summary;if(!(sum&&!d.assuranceStale))return html`<p role="alert" data-lab-norun="${d.id}">${sm.m('labConnNoSim')}</p>`
 return html`<dl class="compare" data-lab-run="${d.id}"><div><dt>${sm.m('rvSimulation')}</dt><dd>${sm.m('labConnSim',{replayed:sm.number(sum.replayed||0),unchanged:sm.number(sum.unchanged||0),looser:sm.number(sum.looser||0),stricter:sm.number(sum.stricter||0)})}</dd></div></dl>${renderRunEvidence(d,sm,f)}`}
// The policy assistant (8.20.17). A sentence becomes a proposal the author must take; a refusal gives its reason in the person's language.
const ASSISTANT_PATH='/v1/platform/policy-assistant/proposals'
const REFUSALS=['EMPTY','UNSUPPORTED_CONDITION','NO_POLICY','AMBIGUOUS_POLICY','NO_VALUE','AMBIGUOUS_VALUE','NO_NUMERIC_CONDITION','AMBIGUOUS_CONDITION','NO_CHANGE','ROLE_REQUIRED']
const CUES=['standing','class year','level','group','grades','status','condition']
export const renderPolicyAssistant=(body,state)=>{
 if(!body.canPropose)return''
 const sm=studioMessages(state.preferences),r=state.viewState?.assistantResult
 const refused=r?.outcome==='refused'?html`<div class="notice notice--warn" role="alert" data-assistant="refused" data-reason="${r.code}"><p><strong>${sm.m('assistRefusedHeading')}</strong></p><p>${sm.m('refuse.'+(REFUSALS.includes(r.code)?r.code:'OTHER'),{cue:CUES.includes(r.cue)?sm.s('cue.'+r.cue):'',min:'',max:''})}</p><p class="muted">${sm.m('assistRefusedNote')}</p></div>`:''
 return html`<section class="card" aria-labelledby="words-title" data-source="live"><h2 id="words-title">${sm.m('wordsHeading')}</h2><form class="fields" data-form="policy-assistant-propose"><div class="field"><label for="words-input">${sm.m('wordsLabel')}</label><input id="words-input" name="words" type="text" maxlength="300" required aria-describedby="words-hint" autocomplete="off" /><p class="muted" id="words-hint">${sm.m('wordsHint')}</p></div>${button({ label: sm.s('wordsButton'), type: 'submit' })}</form><p class="muted">${sm.m('connAssistNote')}</p>${refused}</section>`
}
// What the assistant's proposal would change and the simulation the figures cite. The figures are the server's recorded run, never computed here.
const assistantEffect=(d,sm,f)=>{
 const a=d.assistant,i=a.interpretation||{},sum=d.simulation?.summary,recorded=Boolean(sum)&&!d.assuranceStale
 const adopt=d.status==='proposed'&&d.capabilities?.actions?.includes('adopt')
 return html`<section data-effect="${d.id}" data-effect-recorded="${recorded?'yes':'no'}" aria-label="${sm.s('effectHeading')}"><p data-origin="assistant"><strong>${sm.m('proposedBadge')}</strong> ${sm.m('proposalNote',{words:a.request||''})}</p><h4>${sm.m('effectHeading')}</h4><p>${sm.m('connEffect',{title:i.title||d.policy.title,path:i.path||'',from:sm.number(i.from),to:sm.number(i.to)})}</p>${recorded?html`<p>${sm.m('connEffectSim',{replayed:sm.number(sum.replayed||0),looser:sm.number(sum.looser||0),stricter:sm.number(sum.stricter||0),unchanged:sm.number(sum.unchanged||0)})}</p><p class="notice">${sm.m('connEffectCited',{date:Number.isFinite(Date.parse(d.simulation.at))?f.dateTime(d.simulation.at):sm.s('rvNoDate')})}</p>`:html`<p class="notice">${sm.m('connEffectNoSim')}</p>`}${d.status==='proposed'?html`<p data-proposal-waiting="${d.id}">${sm.m('connWaiting')}</p>`:''}${adopt?html`<form data-form="policy-adopt" data-id="${d.id}">${button({ label: sm.s('takeProposal'), type: 'submit', kind: 'primary' })}</form>`:''}</section>`
}
// Discard and duplicate (8.20.19) are offered only when the server lists them for this person, so they appear only on the author's own drafts.
const tidy=(d,sm,state)=>{
 const acts=d.capabilities?.actions||[],mineRoute=state.route==='policy-drafts'
 if(!mineRoute)return''
 const own=d.author?.id===state.actor?.id&&d.status!=='proposed'
 return html`${acts.includes('discard')?html`<form class="fields" data-form="policy-draft-discard" data-id="${d.id}"><div class="field"><label for="dc-${d.id}">${sm.m('dcReason')}</label><input id="dc-${d.id}" name="reason" type="text" maxlength="500" autocomplete="off" /></div>${button({ label: sm.s('dcDiscard'), type: 'submit' })}</form><p class="muted">${sm.m('dcDiscardNote')}</p>`:''}${own&&d.status==='in_review'?html`<p class="muted">${sm.m('dcInReview')}</p>`:''}${acts.includes('duplicate')?html`<div class="row">${button({ label: sm.s('dcDuplicate'), type: 'submit', data: { action: 'policy-draft-duplicate', id: d.id } })}</div><p class="muted">${sm.m('dcDuplicateNote')}</p>`:own&&['rejected','discarded'].includes(d.status)?html`<p class="muted">${sm.m('dcDuplicateBlocked')}</p>`:''}`
}
const draftCard=(d,t,sm,f,state)=>{
 const review=state.route==='policy-review',asked=d.status==='draft'?[...(d.reviewHistory||[])].reverse().find(r=>r.decision==='changes'):null
 const valid=Number.isFinite(Date.parse(d.updatedAt)),before=d.predecessor,after=d.policy
 const approvals=(d.reviews||[]).filter(r=>r.decision==='approve').length
 const shown=value=>value===''||value===null||value===undefined?sm.s('cEmpty'):String(value)
 const changes=before?changedFields(before,after):[]
 return html`<article class="card" data-draft="${d.id}"><h3>${d.policy.title}</h3><p><code>${d.id}</code> · ${d.displayState||d.status} · ${Number.isSafeInteger(d.revision)?f.number(d.revision):t.unknownRevision}</p>${d.assuranceStale?html`<p role="alert">${t.stale}</p>`:''}
 <dl class="compare"><div><dt>${sm.m('lastChange')}</dt><dd>${valid?f.dateTime(d.updatedAt):sm.m('cNoDate')}</dd></div><div><dt>${sm.m('cNow')}</dt><dd>${before?sm.m('cVersion',{n:sm.number(before.version)}):sm.m('cNoPredecessor')}</dd></div><div><dt>${sm.m('cProposed')}</dt><dd>${sm.m('cVersion',{n:sm.number(after.version)})}</dd></div></dl>
 ${before?html`<h4>${sm.m('cChanges')}</h4>${changes.length?html`<dl class="compare">${changes.map(key=>html`<div><dt>${t[key]}</dt><dd>${sm.m('cFromTo',{from:shown(before[key]),to:shown(after[key])})}</dd></div>`)}</dl>`:html`<p class="muted">${sm.m('cNoChanges')}</p>`}`:''}
 ${d.changeNote?html`<p><strong>${t.changeNote}:</strong> ${d.changeNote}</p>`:''}
 ${d.assistant?assistantEffect(d,sm,f):''}
 ${d.fromFinding?.id?html`<p data-from-finding="${d.fromFinding.id}">${sm.m('fndFromFinding',{title:d.fromFinding.id})}</p><div class="row">${button({ label: sm.s('fndSeeFinding'), type: 'submit', data: { action: 'navigate', route: 'policy-findings' } })}</div>`:''}
 ${asked?html`<p class="notice notice--warn" data-changes-requested>${sm.m('rvChangesBy',{by:asked.actorId,note:asked.rationale})}</p>`:''}
 ${review?html`${renderReviewPacket(d,sm,f)}${d.simulation&&!d.assuranceStale?renderRunEvidence(d,sm,f):''}`:''}${state.route==='policy-simulation'?renderLabRun(d,sm,f):''}<h4>${sm.m('reviewersHeading')}</h4>${Number.isSafeInteger(d.requiredReviews)?html`<p data-reviewers-needed="${Math.max(d.requiredReviews-approvals,0)}"><strong>${sm.m('rvStillNeeded',{count:Math.max(d.requiredReviews-approvals,0)})}</strong></p>`:''}${Number.isSafeInteger(d.requiredReviews)?html`<p><strong>${sm.m('needs',{count:d.requiredReviews})}</strong> ${sm.m('reviewProgress',{done:sm.number(approvals),count:sm.number(d.requiredReviews)})}</p>`:html`<p>${sm.m('reviewersUnknown')}</p>`}<p class="muted">${sm.m('reviewerRule')}</p>
 ${(d.reviews||[]).length?html`<ul class="plain">${d.reviews.map(r=>html`<li>${sm.m('cReview',{who:r.actorId,decision:sm.s('cDecision.'+r.decision)})}</li>`)}</ul>`:html`<p class="muted">${sm.m('cNoReviews')}</p>`}
 ${d.status==='discarded'?html`<p data-discarded-at="${d.discard?.at||''}">${sm.m('dcDiscardedOn',{date:plain(f.dateTime(d.discard?.at||d.updatedAt))})}${d.discard?.reason?html` · ${sm.m('fndReasonLine',{reason:d.discard.reason})}`:''}</p>`:''}${d.duplicatedFrom?.id?html`<p data-duplicated-from="${d.duplicatedFrom.id}">${sm.m('dcFrom')}</p>`:''}${button({ label: t.packet, type: 'submit', data: { action: 'policy-edit-draft', id: d.id } })}${d.capabilities?.write?html`${button({ label: t.scenario, type: 'submit', data: { action: 'policy-edit-scenarios', id: d.id } })}`:''}<p class="muted">${sm.m('cOpenPacket')}</p>${tidy(d,sm,state)}</article>`
}
export const renderPolicyDrafts=(body,state)=>{
 const t=copy(state),sm=studioMessages(state.preferences),f=createFormatters(state.preferences),mine=state.route==='policy-drafts',review=state.route==='policy-review',lab=state.route==='policy-simulation'
 const all=(body.drafts||[]).filter(d=>(!mine||d.author.id===state.actor?.id||d.assistant?.requestedBy===state.actor?.id)&&(!review||d.status==='in_review')),discarded=all.filter(d=>d.status==='discarded'),showDiscarded=state.viewState?.showDiscarded===true,drafts=all.filter(d=>d.status!=='discarded')
 const selected=drafts.find(d=>d.id===state.viewState?.editDraftId)
 const organization=body.context?.organizations?.find(o=>o.actions.includes('write'))
 const blank={id:'',title:'',objective:'',explanation:'',kind:'consent',effect:'require_consent',authority:'institution',conditions:[],appliesTo:{},metadata:organization?{schemaVersion:POLICY_METADATA_VERSION,institutionId:organization.institutionId,organizationIds:[organization.id],includeDescendants:false,ownerId:state.actor.id,workspaceIds:[],moduleIds:[],categories:body.context.taxonomy.categories.includes('internal')?['internal']:[body.context.taxonomy.categories[0]],frameworks:[],jurisdictions:[],roles:[],populations:[],dataClasses:[],duration:'ongoing',enforcement:'unmapped',reviewBy:'',timezone:state.preferences?.timeZone||'UTC',sources:[],relationship:{mode:'accumulate'},allowOverride:false,ruleMappings:[]}:null}
 return html`<h1>${lab?t.lab:review?t.reviewQueue:sm.m('draftsPageTitle')}</h1>${lab?html`<p class="muted">${sm.m('labSub')}</p><p class="muted" data-source="live">${sm.m('labConnNote')}</p><p role="note"><strong>${sm.m('labNoPublish')}</strong> ${sm.m('labRequired')}</p>`:''}${mine?html`<p class="muted">${sm.m('draftsPageSub')}</p>`:''}${review?html`<p class="muted">${sm.m('rvConnNote')}</p>${drafts.length?html`<p role="status"><strong>${sm.m('rvWaiting',{count:drafts.length})}</strong>${drafts.some(d=>d.overdue)?html` ${sm.m('rvOverdueCount',{count:drafts.filter(d=>d.overdue).length})}`:''}</p>`:''}`:''}${mine&&body.context?.canCreate?html`<details><summary>${t.new}</summary>${renderPolicyEditor(blank,state)}</details>`:''}${lab&&drafts.some(d=>d.capabilities?.write)?html`<form class="stack" data-form="policy-compare"><fieldset><legend>${t.compare}</legend>${drafts.filter(d=>d.capabilities?.write).map(d=>html`<label><input type="checkbox" name="draftIds" data-revision="${d.revision}" value="${d.id}" ${state.viewState?.comparisonInputs?.draftIds?.includes(d.id)?raw('checked'):''} />${d.policy.title}</label>`)}</fieldset>${input('at',t.at,state.viewState?.comparisonInputs?.at||'','date',true)}${structured('scenarios',t.cases,state.viewState?.comparisonInputs?.scenarios||[])}<p data-editor-error role="alert" tabindex="-1"></p>${button({ label: t.compare, type: 'submit' })}</form>`:''}${drafts.length?drafts.map(d=>draftCard(d,t,sm,f,state)):html`<p role="status">${mine?(discarded.length?sm.m('dcOnlyDiscarded'):body.context?.canCreate?sm.m('cDraftsEmpty'):sm.m('cDraftsEmptyNoCreate')):review?sm.m('rvConnEmpty'):lab?sm.m('labConnEmpty'):t.noDrafts}</p>`}${mine&&discarded.length?html`<div class="row">${button({ label: showDiscarded?sm.s('dcHide'):sm.s('dcShow',{count:discarded.length}), type: 'submit', data: { action: 'policy-discarded-toggle', show: showDiscarded?'no':'yes' }, attributes: { 'aria-expanded': String(showDiscarded) } })}</div>${showDiscarded?html`<section class="stack" data-discarded-list aria-label="${sm.s('dcDiscardedList')}"><h2>${sm.m('dcDiscardedList')}</h2>${discarded.map(d=>draftCard(d,t,sm,f,state))}</section>`:''}`:''}${lab?html`<p class="muted">${sm.m('labAssist')}</p>`:''}${review?renderDecidedReviews(body.drafts||[],sm,f):''}${review?html`<p class="muted">${sm.m('rvAssist')}</p>`:''}${selected?html`<section class="stack"><h2>${t.packet}: ${selected.policy.title}</h2><details><summary>${t.before}</summary>${selected.predecessor?renderApiRecord(selected.predecessor,0,state.preferences):t.unavailable}</details><details><summary>${t.candidate}</summary>${renderApiRecord(selected.policy,0,state.preferences)}</details>${renderApiRecord({requiredReviews:selected.requiredReviews,reviews:selected.reviews,assuranceStale:selected.assuranceStale,applicability:selected.policy.metadata,openRisks:selected.relatedFindings},0,state.preferences)}${selected.capabilities?.actions?.includes('revise')?renderPolicyEditor(selected.policy,state,selected):''}${selected.simulation?.analysis?renderPolicyReport(selected.simulation.analysis,state):''}<div class="fields">${(selected.capabilities?.actions||[]).filter(action=>['simulate','submit','publish'].includes(action)).map(action=>html`<form data-form="policy-lifecycle" data-id="${selected.id}" data-operation="${action}" data-draft-revision="${selected.revision}" data-scenario-revision="${selected.scenarioRevision||0}">${action==='simulate'&&(selected.caseSets||[]).length>1?html`<fieldset data-case-set><legend>${sm.m('labCaseSet')}</legend>${selected.caseSets.map((c,n)=>html`<label><input type="radio" name="caseSet" value="${c.id}" ${n===0?raw('checked'):''} /> ${sm.s('labCaseSet.'+(c.id==='history'?'history':'synthetic'))}</label>`)}</fieldset>`:''}${button({ label: t[action], type: 'submit' })}</form>`)}</div>${selected.capabilities?.actions?.includes('review')?html`<form data-form="policy-independent-review" data-id="${selected.id}">${input('rationale',t.reason,'','text',true)}${button({ label: t.approve, type: 'submit', name: 'decision', value: 'approve' })}${button({ label: sm.s('rvChangesAsk'), type: 'submit', name: 'decision', value: 'changes' })}${button({ label: t.reject, type: 'submit', name: 'decision', value: 'reject' })}</form>`:''}</section>`:''}`
}
export const renderPolicyScenarios=(set,state)=>{
 const t=copy(state),draft=state.resources['policy-workspace']?.data?.drafts?.find(d=>d.id===set.draftId)
 if(!draft?.capabilities?.write)return html`<p role="alert">${t.pending}</p>`
 return html`<form class="stack" data-form="policy-scenarios" data-id="${set.draftId}" data-revision="${set.revision}" data-draft-revision="${draft.revision}"><h3>${t.scenario}</h3><p>${t.inputs}</p>${input('at',t.at,set.at?.slice(0,10),'date',true)}${structured('scenarios',t.cases,set.scenarios)}<label><input name="replay" type="checkbox" ${set.replay?raw('checked'):''} />${t.replay}</label><p data-editor-error role="alert" tabindex="-1"></p>${button({ label: t.saveCases, type: 'submit' })}</form>`
}
const SEVERITIES=['blocking','warning','info']
// Codes, identifiers and server labels are shown as the server sends them. Only the severity word is translated.
const plain=fragment=>toHtml(fragment).replaceAll('&amp;','&').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&quot;','"').replaceAll('&#39;',"'")
const decided=row=>Boolean(row.decision)||row.status==='dismissed'
// The owner's decision on a finding (8.20.16): confirm or dismiss with a required reason, reopen, or start a draft that links back.
const decisionArea=(row,sm,f)=>{
 const decision=row.decision,canReopen=row.canDecide&&(row.status==='dismissed'||(decision?.outcome==='confirmed'&&!row.correctiveDraftId))
 if(!decision&&!['open','assigned'].includes(row.status))return''
 if(!decision&&row.status==='dismissed')return html`<h4>${sm.m('fndDecisionHeading')}</h4><p data-decision="dismissed">${sm.m('fnd.dismissed')}${row.rationale?html` · ${sm.m('fndReasonLine',{reason:row.rationale})}`:''}</p>${canReopen?html`<div class="row">${button({label:sm.s('fndReopen'),type:'submit',data:{action:'policy-finding-reopen',id:row.id,revision:row.revision}})}</div><p class="muted">${sm.m('fndReopenNote')}</p>`:''}`
 if(!decision)return row.canDecide?html`<form class="fields" data-form="policy-finding-decision" data-id="${row.id}" data-revision="${row.revision}"><h4>${sm.m('fndDecisionHeading')}</h4><label>${sm.m('fndReason')}<textarea name="reason" rows="2" required minlength="10" maxlength="2000"></textarea></label><p class="muted">${sm.m('fndReasonHint',{count:sm.number(10)})}</p><p data-editor-error role="alert" tabindex="-1"></p><div class="row">${button({label:sm.s('fndConfirmButton'),type:'submit',name:'decision',value:'confirm',kind:'primary'})}${row.blocking?'':button({label:sm.s('fndDismissButton'),type:'submit',name:'decision',value:'dismiss'})}</div>${row.blocking?html`<p class="muted">${sm.m('fndBlockingNote')}</p>`:''}</form>`:html`<p class="muted" data-reader-note>${sm.m('fndReaderNote')}</p>`
 return html`<h4>${sm.m('fndDecisionHeading')}</h4><p data-decision="${decision.outcome}">${sm.m('fnd.'+decision.outcome)} · ${sm.m('fndDecidedBy',{by:decision.byId,date:plain(f.dateTime(decision.at))})}</p><p>${sm.m('fndReasonLine',{reason:decision.reason})}</p>${decision.outcome==='confirmed'&&row.canDecide&&!row.correctiveDraftId&&row.status!=='resolved'?html`<div class="row">${button({label:sm.s('fndStartButton'),type:'submit',kind:'primary',data:{action:'policy-finding-draft',id:row.id,revision:row.revision}})}</div><p class="muted">${sm.m('fndStartNote')}</p>`:''}${canReopen?html`<div class="row">${button({label:sm.s('fndReopen'),type:'submit',data:{action:'policy-finding-reopen',id:row.id,revision:row.revision}})}</div><p class="muted">${sm.m('fndReopenNote')}</p>`:''}`
}
// Codes, identifiers and server labels are shown as the server sends them. Only the severity word is translated.
const findingCard=(row,t,sm,f,state)=>{
 const ref=row.evidence?.requirementId||row.evidence?.scenarioId||row.type
 const frameworks=Array.isArray(row.scope?.frameworks)?row.scope.frameworks:[],sources=Array.isArray(row.scope?.sources)?row.scope.sources:[]
 const origin=[...sources.map(source=>`${source.reference} ${source.section}`),...frameworks,...(Array.isArray(row.scope?.jurisdictions)?row.scope.jurisdictions:[])]
 const undecided=!decided(row)&&['open','assigned'].includes(row.status)
 return html`<article class="card" data-finding="${row.id}" data-decided="${row.decision?row.decision.outcome:row.status==='dismissed'?'dismissed':'open'}"><h3>${row.type} · ${SEVERITIES.includes(row.severity)?sm.m('fndSev.'+row.severity):row.severity}${undecided?html` · ${sm.m('fndSuggested')}`:''}</h3><p><code>${row.id}</code> · ${row.status}</p>
 <dl class="compare"><div><dt>${sm.m('fndSeverity')}</dt><dd>${SEVERITIES.includes(row.severity)?sm.m('fndSev.'+row.severity):row.severity}</dd></div><div><dt>${sm.m('fndPolicy')}</dt><dd>${(row.policyVersions||[]).join(', ')}</dd></div><div><dt>${sm.m('fndRule')}</dt><dd>${ref}</dd></div><div><dt>${sm.m('fndSourceFramework')}</dt><dd>${origin.length?origin.join(', '):sm.m('fndSourceFrameworkNone')}</dd></div><div><dt>${sm.m('fndObserved')}</dt><dd>${f.dateTime(row.observedAt)}</dd></div></dl>
 ${row.evidence?.message?html`<p>${row.evidence.message}</p>`:''}
 ${renderApiRecord({scope:row.scope,evidence:row.evidence,ownerId:row.ownerId,acceptance:row.acceptance?{rationale:row.acceptance.rationale,reviewerId:row.acceptance.reviewerId,scope:row.acceptance.scope}:null},0,state.preferences)}${row.dueAt?html`<p>${t.due}: ${f.date(row.dueAt)}</p>`:''}${row.acceptance?html`<p>${t.expires}: ${f.dateTime(row.acceptance.expiresAt)}</p>`:''}<details><summary>${t.history}</summary>${(row.history||[]).map(event=>html`<p>${event.action} · ${event.actorId} · ${f.dateTime(event.at)}${event.reason?html` · ${event.reason}`:''}</p>`)}</details>
 <div class="row">${[...new Set((row.policyVersions||[]).map(version=>String(version).split('@')[0]))].map(id=>button({ label: `${sm.s('fndPolicyLink')}: ${id}`, type: 'submit', data: { action: 'policy-workspace-open', id } }))}${button({ label: sm.s('fndDraftLink'), type: 'submit', data: { action: 'policy-edit-draft', id: row.draftId } })}${row.correctiveDraftId?button({ label: t.corrective, type: 'submit', data: { action: 'policy-edit-draft', id: row.correctiveDraftId } }):''}</div><p class="muted">${sm.m('fndDraftLinkNote')}</p>
 ${decisionArea(row,sm,f)}
 ${row.actions?.length?html`<form class="fields" data-form="policy-finding-action" data-id="${row.id}" data-revision="${row.revision}">${select('action',t.action,'',row.actions)}${input('ownerId',t.owner,row.ownerId)}${input('dueAt',t.due,row.dueAt,'date')}${input('rationale',t.reason)}${input('expiresAt',t.expires,'','date')}${input('draftId',t.draft,row.correctiveDraftId)}${button({ label: t.record, type: 'submit' })}</form>`:''}</article>`
}
export const renderPolicyFindings=(body,state)=>{
 const t=copy(state),sm=studioMessages(state.preferences),f=createFormatters(state.preferences)
 if(body.schemaVersion!==POLICY_FINDING_VERSION||!Number.isFinite(Date.parse(body.at))||!Array.isArray(body.rows)||body.rows.some(row=>policyFindingRecordErrors(row).length))return html`<h1>${sm.m('fndTitle')}</h1><p role="alert">${t.unsupported}</p>`
 const open=(body.rows||[]).filter(row=>!decided(row)),done=(body.rows||[]).filter(decided)
 return html`<h1>${sm.m('fndTitle')}</h1><p class="muted">${sm.m('fndSub')}</p><p role="status">${sm.m('fndConnNote')}</p><p>${body.coverage} · ${sm.m('fndAssessed')}: ${f.dateTime(body.at)}</p>${body.canCollect?html`<form data-form="policy-findings-collect">${button({ label: t.collect, type: 'submit' })}</form>`:''}${body.rows?.length?html`<p><strong>${sm.m('fndConnCount',{count:body.rows.length})}</strong></p><section data-findings="open" aria-labelledby="fnd-open-title"><h2 id="fnd-open-title">${sm.m('fndOpenHeading',{count:open.length})}</h2>${open.length?open.map(row=>findingCard(row,t,sm,f,state)):html`<p class="muted">${sm.m('fndOpenNone')}</p>`}</section><section data-findings="decided" aria-labelledby="fnd-decided-title"><h2 id="fnd-decided-title">${sm.m('fndDecidedHeading',{count:done.length})}</h2>${done.length?done.map(row=>findingCard(row,t,sm,f,state)):html`<p class="muted">${sm.m('fndDecidedNone')}</p>`}</section>`:html`<p role="status">${sm.m('fndConnNone')}</p>`}`
}
export const policyAuthoringBindings={click:{
 'policy-edit-draft':(store,el)=>{if(store.setViewState({editDraftId:el.dataset.id,policyEditor:null}).ok)return store.navigate(['policy-review','policy-simulation'].includes(store.getState().route)?store.getState().route:'policy-drafts')},
 'policy-edit-scenarios':(store,el)=>store.loadDetail(`${path(el.dataset.id)}/scenarios`),
 'policy-draft-duplicate':(store,el)=>store.change(`${path(el.dataset.id)}/duplicate`,{}),
 'policy-discarded-toggle':(store,el)=>store.setViewState({showDiscarded:el.dataset.show==='yes'}),
 'policy-finding-reopen':(store,el)=>store.change(`/v1/platform/policy-findings/${encodeURIComponent(el.dataset.id)}/decision`,{decision:'reopen',expectedRevision:Number(el.dataset.revision)}),
 'policy-finding-draft':async(store,el)=>{const result=await store.change(`/v1/platform/policy-findings/${encodeURIComponent(el.dataset.id)}/draft`,{expectedRevision:Number(el.dataset.revision)});if(result?.status>=200&&result.status<300)await store.navigate('policy-drafts');return result},
},submit:{
 'policy-source-editor':guarded(async(store,form)=>{
  const values=Object.fromEntries(['id','title','objective','explanation','kind','effect','authority','effectiveFrom','effectiveUntil','changeNote','consentScope','approverRole','metadata','conditions','appliesTo'].map(key=>[key,field(form,key)]))
    if(form.dataset.id&&values.id!==form.dataset.id){localError(form,'Policy identifier is immutable after draft creation.');return{ok:false,code:'IMMUTABLE_ID'}}
  const built=builderConditionFromForm(form)
  if(!built.ok){localError(form,built.error);return{ok:false,code:'INVALID_POLICY'}}
  const parsedConditions=built.condition?[built.condition]:json(form,'conditions')
  const parsedMetadata=json(form,'metadata')
  const original=records(store).find(d=>d.id===form.dataset.id)?.policy||(store.getState().detail?.data?.rows||[]).find(p=>p.id===form.dataset.policyId&&p.version===Number(form.dataset.policyVersion))||{}
  const policy={...original,...Object.fromEntries(['id','title','objective','explanation','kind','effect','authority','effectiveFrom','consentScope','approverRole'].map(key=>[key,values[key]])),effectiveUntil:values.effectiveUntil||null,consentScope:values.consentScope||null,approverRole:values.approverRole||null,metadata:parsedMetadata,conditions:parsedConditions,appliesTo:json(form,'appliesTo')}
    // A blank optional metadata editor represents absence, not an invalid null metadata object.
    if(parsedMetadata===null)delete policy.metadata
    const validationErrors=validatePolicy({
     schemaVersion: policy.schemaVersion || POLICY_CONTRACT_VERSION,
     version: policy.version || Number(form.dataset.policyVersion) || 1,
      appliesWhen: policy.appliesWhen || 'conditions_met',
     ...policy,
    })
    if(validationErrors.length){localError(form,validationErrors[0]);return{ok:false,code:'INVALID_POLICY'}}
    const others=records(store).filter(d=>d.id!==form.dataset.id).map(d=>d.policy).filter(Boolean)
    const conflicts=findPolicyConflicts([...others,policy]).filter(entry=>entry.policyIds.includes(policy.id))
    if(conflicts.length){localError(form,`Conflicts with existing workflow policy: ${conflicts[0].policyIds.join(' vs ')}`);return{ok:false,code:'POLICY_CONFLICT'}}
  if(!store.setViewState({policyEditor:{id:form.dataset.id||`new-${form.dataset.policyId}@${form.dataset.policyVersion||0}`,values}}).ok){localError(form,copy(store.getState()).large);return}
  const result=await store.change(form.dataset.id?`${path(form.dataset.id)}/revise`:'/v1/platform/policies/drafts',{policy,changeNote:values.changeNote,...(form.dataset.id?{expectedRevision:Number(form.dataset.revision)}:{})})
  if(result?.status>=200&&result.status<300)store.setViewState({policyEditor:null})
  return result
 }),
 'policy-scenarios':guarded((store,form)=>store.change(`${path(form.dataset.id)}/scenarios`,{expectedRevision:Number(form.dataset.revision),expectedDraftRevision:Number(form.dataset.draftRevision),at:field(form,'at'),scenarios:json(form,'scenarios'),replay:form.elements.namedItem('replay').checked})),
 'policy-compare':guarded((store,form)=>{const selected=[...form.querySelectorAll('[name="draftIds"]:checked')];const body={draftIds:selected.map(el=>el.value),expectedRevisions:Object.fromEntries(selected.map(el=>[el.value,Number(el.dataset.revision)])),scenarios:json(form,'scenarios'),at:field(form,'at')};if(!store.setViewState({comparisonInputs:body}).ok){localError(form,copy(store.getState()).large);return}return store.inspect('/v1/platform/policies/compare',body)}),
 'policy-lifecycle':(store,form)=>store.change(`${path(form.dataset.id)}/${form.dataset.operation}`,form.dataset.operation==='simulate'?{useSavedScenarios:true,expectedDraftRevision:Number(form.dataset.draftRevision),expectedScenarioRevision:Number(form.dataset.scenarioRevision),...(form.elements.namedItem('caseSet')?.value?{caseSet:form.elements.namedItem('caseSet').value}:{})}:{}),
 'policy-independent-review':(store,form,event)=>store.change(`${path(form.dataset.id)}/review`,{decision:event?.submitter?.value,rationale:field(form,'rationale')}),
 'policy-findings-collect':store=>store.change('/v1/platform/policy-findings/refresh',{}),
 'policy-draft-discard':(store,form)=>store.change(`${path(form.dataset.id)}/discard`,{reason:field(form,'reason')}),
 'policy-adopt':(store,form)=>store.change(`${path(form.dataset.id)}/adopt`,{}),
 'policy-assistant-propose':async(store,form)=>{
  const result=await store.change(ASSISTANT_PATH,{request:field(form,'words')})
  if(result?.status>=200&&result.status<300){store.setViewState({assistantResult:{outcome:'proposed'}});await store.navigate('policy-drafts');return result}
  const details=result?.body?.error?.details
  if(result?.status===422&&details?.code)store.setViewState({assistantResult:{outcome:'refused',code:String(details.code).slice(0,40),cue:typeof details.cue==='string'?details.cue.slice(0,20):undefined}})
  return result
 },
 'policy-finding-decision':(store,form,event)=>store.change(`/v1/platform/policy-findings/${encodeURIComponent(form.dataset.id)}/decision`,{decision:event?.submitter?.value,reason:field(form,'reason'),expectedRevision:Number(form.dataset.revision)}),
 'policy-finding-action':(store,form)=>store.change(`/v1/platform/policy-findings/${encodeURIComponent(form.dataset.id)}/actions`,{action:field(form,'action'),expectedRevision:Number(form.dataset.revision),ownerId:field(form,'ownerId'),dueAt:field(form,'dueAt'),rationale:field(form,'rationale'),expiresAt:field(form,'expiresAt'),draftId:field(form,'draftId')}),
}}
