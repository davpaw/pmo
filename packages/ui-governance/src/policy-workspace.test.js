import {POLICY_FINDING_VERSION} from '../../../src/contracts/policy-assurance.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { createPolicyWorkspace, policyWorkspaceResource, policyWorkspaceRoutes } from './policy-workspace.js'
const api=createPolicyWorkspace()
const state={route:'policy-library',actor:{id:'author'},preferences:{locale:'de-DE',language:'en',timeZone:'UTC'},viewState:{policyFilters:{groupBy:'module',category:'privacy',organization:'campus',jurisdiction:'us',framework:'ferpa',duration:'ongoing',state:'active',owner:'office',at:'2026-12-05',search:'release'}}}
const rows=[{id:'release',version:2,title:'Release <img onerror=bad>',effectiveFrom:'2026-01-01',metadata:{ownerId:'office',moduleIds:['records','academics'],sources:[{id:'source',reference:'source://approved'}]},inventory:{state:'active',enforcement:'partial'}}]
const body={rows,total:1,versions:1,groups:{records:1,academics:1},at:'2026-12-05',taxonomy:{categories:['privacy'],frameworks:['ferpa']}}
test('combined filters go to the authorized server; groups count distinct policies',()=>{
 const path=api.readPath(policyWorkspaceResource,state),url=new URL(path,'https://test.invalid')
 for(const [key,value] of Object.entries(state.viewState.policyFilters))assert.equal(url.searchParams.get(key),value,key)
 assert.equal(api.allows(path,'GET'),true)
 const page=toHtml(api.render(policyWorkspaceResource.id,body,state))
 assert.match(page,/must not be added together/)
 assert.equal((page.match(/data-id="release"/g)||[]).length,2,'one policy belongs to two groups')
 assert.match(page,/Distinct policies<\/dt><dd>1/)
 assert.match(page,/&lt;img onerror=bad&gt;/)
 assert.doesNotMatch(page,/<img|undefined|NaN/)
 assert.match(page,/5.12.2026/)
 for(const name of Object.keys(state.viewState.policyFilters))assert.match(page,new RegExp(`name="${name}"`))
})
test('empty catalog, explicit unassessed findings and unauthorized paths are honest',()=>{
 assert.equal(policyWorkspaceRoutes.length,7)
 assert.match(toHtml(api.render(policyWorkspaceResource.id,{schemaVersion:POLICY_FINDING_VERSION,rows:[],groups:{},at:'2026-12-05'},{...state,route:'policy-findings'})),/No findings have been collected/)
 for(const path of ['https://evil.invalid/v1/platform/policy-catalog','/v1/platform/policy-catalog?secret=x','/v1/platform/private'])assert.equal(api.allows(path,'GET'),false,path)
 assert.equal(api.allows('/v1/platform/policies/drafts','POST'),true,'existing lifecycle remains reachable')
})
test('server applicability explains inheritance; detail and filters remain separate',async()=>{
 const detailState={...state,viewState:{...state.viewState,policyId:'release'}}
 const page=toHtml(api.render('detail',{scope:{organizationId:'campus'},rows:[{id:'release',version:2,inherited:true,applies:true,reason:'Inherited from parent organization'}],at:'2026-12-05',precedence:'Compatible obligations accumulate'},detailState))
 assert.match(page,/Inherited from parent organization|inherited/)
 assert.doesNotMatch(page,/Create policy draft/)
 const calls=[],store={setViewState:patch=>{calls.push(patch);return{ok:true}},loadDetail:path=>calls.push(path)}
 await api.bindings.click['policy-workspace-open'](store,{dataset:{id:'release'}})
 assert.deepEqual(calls[0],{policyId:'release'})
 assert.match(calls[1],/search=release/)
})

test('draft and review views use the server author identity and lifecycle status',()=>{
 const body={drafts:[{id:'mine',author:{id:'author'},status:'draft',policy:{title:'My draft'}},{id:'other',author:{id:'review-author'},status:'in_review',policy:{title:'Independent review'}}]}
 const mine=toHtml(api.render(policyWorkspaceResource.id,body,{...state,route:'policy-drafts'}))
 assert.match(mine,/My draft/)
 assert.doesNotMatch(mine,/<h3>Independent review<\/h3>/)
 const review=toHtml(api.render(policyWorkspaceResource.id,body,{...state,route:'policy-review'}))
 assert.match(review,/Independent review/)
 assert.doesNotMatch(review,/<h3>My draft<\/h3>/)
})

test('History lists every authorized version with author, reviewers and reason, compares two, and offers a rollback only as a new draft', async()=>{
 const versions=[
  {id:'release',version:2,title:'Release rule',objective:'Protect records',explanation:'Consent <b>first</b>',effect:'require_consent',effectiveFrom:'2026-06-01',metadata:{ownerId:'office',reviewBy:'2027-06-01',frameworks:['ferpa'],sources:[{id:'s',reference:'source://approved',section:'4'}]},inventory:{state:'active',enforcement:'mapped'},publication:{at:'2026-05-20T15:00:00.000Z',reviewers:[{actorId:'rev-1'},{actorId:'rev-2'}]},provenance:{authorId:'author-1',reason:'Tighten <i>consent</i>'},capabilities:{write:true}},
  {id:'release',version:1,title:'Release rule',objective:'Protect records',explanation:'Consent',effect:'require_consent',effectiveFrom:'2026-01-01',effectiveUntil:'2026-06-01',metadata:{ownerId:'office'},inventory:{state:'superseded',enforcement:'mapped'},publication:{at:'2025-12-20T15:00:00.000Z',reviewers:[]},capabilities:{write:true}},
 ]
 const historyState={...state,route:'policy-history',viewState:{policyFilters:{at:'2026-03-01'}}}
 assert.match(api.readPath(policyWorkspaceResource,historyState),/history=true/)
 const page=toHtml(api.render(policyWorkspaceResource.id,{rows:versions,total:1,versions:2,at:'2026-03-01T00:00:00.000Z',taxonomy:{}},historyState))
 assert.match(page,/<h1>History<\/h1>/)
 assert.match(page,/Inventory as of/)
 assert.match(page,/rev-1, rev-2/)
 assert.match(page,/author-1/)
 assert.match(page,/Tighten &lt;i&gt;consent&lt;\/i&gt;/)
 assert.match(page,/Consent &lt;b&gt;first&lt;\/b&gt;/)
 assert.match(page,/Version 1 beside version 2|beside version 2/)
 assert.match(page,/Changed/)
 assert.match(page,/data-form="policy-history-rollback"/)
 assert.doesNotMatch(page,/<b>|<i>|undefined|NaN|\[object/)
 const reader=toHtml(api.render(policyWorkspaceResource.id,{rows:versions.map(v=>({...v,capabilities:{write:false}})),total:1,versions:2,at:'2026-03-01T00:00:00.000Z'},historyState))
 assert.doesNotMatch(reader,/data-form="policy-history-rollback"/)
 assert.match(reader,/Only a policy author can propose a rollback/)
 assert.match(toHtml(api.render(policyWorkspaceResource.id,{rows:[],total:0,versions:0,at:'2026-03-01T00:00:00.000Z'},historyState)),/does not establish that there are none/)
 const es=toHtml(api.render(policyWorkspaceResource.id,{rows:versions,total:1,versions:2,at:'2026-03-01T00:00:00.000Z'},{...historyState,preferences:{...state.preferences,language:'es-US',locale:'es-US'}}))
 assert.match(es,/<h1>Historial<\/h1>/)
 assert.match(es,/Proponer como borrador volver a la versión/)
 assert.equal(api.allows('/v1/platform/policies/rollback','POST'),true)
 const calls=[],form=(data,values)=>({dataset:data,elements:{namedItem:name=>({value:values[name]})}}),store={setViewState:patch=>{calls.push(['view',patch]);return{ok:true}},getState:()=>({viewState:{}}),change:(path,body)=>{calls.push([path,body]);return{ok:true}}}
 api.bindings.submit['policy-history-compare'](store,form({id:'release'},{a:'1',b:'2'}))
 assert.deepEqual(calls[0],['view',{historyCompare:{release:{a:1,b:2}}}])
 await api.bindings.submit['policy-history-rollback'](store,form({id:'release'},{version:'1',effectiveFrom:'2027-01-01',changeNote:'Restore'}))
 assert.deepEqual(calls[1],['/v1/platform/policies/rollback',{policyId:'release',version:1,effectiveFrom:'2027-01-01T00:00:00.000Z',effectiveUntil:null,changeNote:'Restore'}])
 assert.equal((await api.bindings.submit['policy-history-rollback'](store,form({id:'release'},{version:'1',effectiveFrom:'',changeNote:''}))).code,'INVALID_ROLLBACK')
 assert.equal(calls.length,2)
})

test('the connected library lists the open filters, uses stacked fields and says what a policy lacks (8.20.9)',()=>{
 const page=toHtml(api.render(policyWorkspaceResource.id,{rows:[{id:'bare',version:1,title:'Bare policy',effectiveFrom:'2026-01-01',inventory:{state:'active'}}],total:1,versions:1,groups:{active:1},at:'2026-12-05'},{...state,viewState:{policyFilters:{search:'bare',state:'active'}}}))
 assert.match(page,/<h1>Policy library<\/h1>/)
 assert.match(page,/<div class="field"><label for="lib-search">/)
 assert.doesNotMatch(page,/<label>Search/)
 assert.match(page,/data-open-filters="2"/)
 assert.match(page,/<li data-filter="search">Search title, identifier, objective or source: bare<\/li>/)
 assert.match(page,/<li data-filter="state">State: active<\/li>/)
 assert.match(page,/Not recorded/)
 assert.match(page,/Owner not recorded/)
 assert.match(page,/No source recorded/)
 assert.match(toHtml(api.render(policyWorkspaceResource.id,{rows:[],total:0,versions:0,groups:{}},{...state,viewState:{policyFilters:{}}})),/No filters are open/)
 const es=toHtml(api.render(policyWorkspaceResource.id,{rows,total:1,versions:1,groups:{active:1}},{...state,preferences:{...state.preferences,language:'es-US',locale:'es-US'}}))
 assert.match(es,/<h1>Biblioteca de políticas<\/h1>/)
 assert.match(es,/Filtros abiertos/)
})

test('the connected Review queue shows author, sent and due dates, the simulation, reviewers still needed and a decision with a required reason (8.20.10)',()=>{
 const draft={id:'rev1',author:{id:'author-9'},status:'in_review',policy:{title:'Consent <b>rule</b>',version:2},requiredReviews:2,reviews:[{actorId:'rv-a',decision:'approve'}],submittedAt:'2026-12-10T12:00:00.000Z',updatedAt:'2026-12-10T12:00:00.000Z',simulation:{summary:{replayed:10,unchanged:7,looser:2,stricter:1}},capabilities:{review:true,actions:['review']}}
 const reviewState={...state,route:'policy-review',viewState:{editDraftId:'rev1'}}
 const page=toHtml(api.render(policyWorkspaceResource.id,{drafts:[draft]},reviewState))
 assert.match(page,/<h1>Review queue<\/h1>/)
 assert.match(page,/1 draft is waiting for review\./)
 assert.match(page,/<dt>Author<\/dt><dd>author-9<\/dd>/)
 assert.match(page,/<dt>Decision due<\/dt><dd data-due="target">[^<]*2026/)
 assert.match(page,/10 replayed: 7 unchanged, 2 looser, 1 stricter\./)
 assert.match(page,/data-reviewers-needed="1"/)
 assert.match(page,/1 more reviewer is needed\./)
 assert.match(page,/data-form="policy-independent-review"/)
 for(const value of ['approve','changes','reject'])assert.match(page,new RegExp(`name="decision" value="${value}"`))
 assert.match(page,/never approves, declines or asks for changes/)
 assert.doesNotMatch(page,/<b>rule<\/b>|undefined|NaN/)
 const noSim=toHtml(api.render(policyWorkspaceResource.id,{drafts:[{...draft,simulation:null}]},{...reviewState,viewState:{}}))
 assert.match(noSim,/simulation is missing or out of date/)
 assert.match(toHtml(api.render(policyWorkspaceResource.id,{drafts:[]},{...reviewState,viewState:{}})),/No authorized draft is waiting for review\./)
 const es=toHtml(api.render(policyWorkspaceResource.id,{drafts:[draft]},{...reviewState,preferences:{...reviewState.preferences,language:'es-US',locale:'es-US'}}))
 assert.match(es,/<h1>Cola de revisión<\/h1>/)
 assert.match(es,/Falta 1 revisor\./)
 assert.match(es,/Pedir cambios/)
 const asked=toHtml(api.render(policyWorkspaceResource.id,{drafts:[{...draft,status:'draft',reviews:[],reviewHistory:[{actorId:'rv-a',decision:'changes',rationale:'Name the offices'}]}]},{...state,route:'policy-drafts',actor:{id:'author-9'}}))
 assert.match(asked,/data-changes-requested/)
 assert.match(asked,/rv-a asked for changes: Name the offices/)
})

test('the connected Simulation lab names the tab, says the run is live and does not publish, and shows the server replay or that none is recorded (8.20.11)',()=>{
 const draft={id:'lab1',author:{id:'author-9'},status:'draft',revision:2,policy:{title:'Consent <b>rule</b>',version:2},simulation:{summary:{replayed:10,unchanged:7,looser:2,stricter:1}},capabilities:{write:true,actions:['simulate']}}
 const labState={...state,route:'policy-simulation',viewState:{}}
 const page=toHtml(api.render(policyWorkspaceResource.id,{drafts:[draft,{...draft,id:'lab2',simulation:null}]},labState))
 assert.match(page,/<h1>Simulation lab<\/h1>/)
 assert.match(page,/data-source="live"/)
 assert.match(page,/A simulation never publishes a policy\./)
 assert.match(page,/data-lab-run="lab1"/)
 assert.match(page,/10 replayed: 7 unchanged, 2 looser, 1 stricter\./)
 assert.match(page,/data-lab-norun="lab2"/)
 assert.match(page,/explain a run in plain words/)
 assert.doesNotMatch(page,/<b>rule<\/b>|undefined|NaN/)
 assert.match(toHtml(api.render(policyWorkspaceResource.id,{drafts:[{...draft,assuranceStale:true}]},labState)),/data-lab-norun="lab1"/)
 assert.match(toHtml(api.render(policyWorkspaceResource.id,{drafts:[]},labState)),/No authorized draft can be replayed\./)
 const es=toHtml(api.render(policyWorkspaceResource.id,{drafts:[draft]},{...labState,preferences:{...labState.preferences,language:'es-US',locale:'es-US'}}))
 assert.match(es,/<h1>Laboratorio de simulación<\/h1>/)
 assert.match(es,/En vivo:/)
})

test('the owner decision and linked-draft routes are reachable only for a finding id and only by POST (8.20.16)', () => {
 const api=createPolicyWorkspace(),id='a'.repeat(32)
 for(const tail of ['decision','draft','actions'])assert.equal(api.allows(`/v1/platform/policy-findings/${id}/${tail}`,'POST'),true,tail)
 for(const path of [`/v1/platform/policy-findings/${id}/decision`,`/v1/platform/policy-findings/${id}/draft`])assert.equal(api.allows(path,'GET'),false,'not a read')
 for(const path of ['/v1/platform/policy-findings/short/decision',`/v1/platform/policy-findings/${id}/decision/x`,`/v1/platform/policy-findings/${id}/publish`,`/v1/platform/policy-findings/${id.toUpperCase()}/decision`])assert.equal(api.allows(path,'POST'),false,path)
})

test('the discard and duplicate routes are reachable only for a draft id and only by POST (8.20.19)', () => {
 const api=createPolicyWorkspace()
 for(const tail of ['discard','duplicate'])assert.equal(api.allows(`/v1/platform/policies/drafts/draft-1/${tail}`,'POST'),true,tail)
 for(const tail of ['discard','duplicate'])assert.equal(api.allows(`/v1/platform/policies/drafts/draft-1/${tail}`,'GET'),false,`${tail} is not a read`)
 for(const path of ['/v1/platform/policies/drafts/draft-1/delete','/v1/platform/policies/drafts/draft-1/discard/x','/v1/platform/policies/drafts//discard','https://evil.invalid/v1/platform/policies/drafts/draft-1/discard'])assert.equal(api.allows(path,'POST'),false,path)
})

test('the connected Review queue shows a stored due time and overdue in text, and lists decided reviews with reason and date (8.20.20)',()=>{
 const base={id:'rev1',author:{id:'author-9'},status:'in_review',policy:{title:'Consent <b>rule</b>',version:2},requiredReviews:1,reviews:[],submittedAt:'2026-12-10T12:00:00.000Z',updatedAt:'2026-12-10T12:00:00.000Z',dueAt:'2026-12-15T12:00:00.000Z',overdue:false,simulation:{summary:{replayed:1,unchanged:1,looser:0,stricter:0}}}
 const decided=[{id:'d2',author:{id:'a'},status:'approved',policy:{title:'Aid <i>limit</i>',version:1},reviews:[{actorId:'rv-a',decision:'approve',rationale:'Replay <b>checked</b>',at:'2026-12-12T09:00:00.000Z'}]},
  {id:'d3',author:{id:'a'},status:'draft',policy:{title:'Holds',version:3},reviews:[],reviewHistory:[{actorId:'rv-b',decision:'changes',rationale:'Name the offices',at:'2026-12-11T09:00:00.000Z'}]},
  {id:'d4',author:{id:'a'},status:'rejected',policy:{title:'Waivers',version:1},reviews:[{actorId:'rv-c',decision:'reject',rationale:'',at:'2026-12-13T09:00:00.000Z'}]}]
 const st={...state,route:'policy-review',viewState:{}}
 const due=toHtml(api.render(policyWorkspaceResource.id,{drafts:[base,...decided]},st))
 assert.match(due,/data-due="due">Due [^<]*2026/)
 assert.doesNotMatch(due,/Overdue since|is overdue/)
 assert.match(due,/is not enforced|not enforced/)
 const late=toHtml(api.render(policyWorkspaceResource.id,{drafts:[{...base,overdue:true},...decided]},st))
 assert.match(late,/data-due="overdue">Overdue since [^<]*2026/)
 assert.match(late,/1 is overdue\./)
 assert.match(late,/<h2 id="rv-decided-conn">Decided reviews<\/h2>/)
 assert.match(late,/data-decision="reject">Waivers: Declined by rv-c, [^<]*2026[^<]*\. Reason: No reason recorded/)
 assert.match(late,/Aid &lt;i&gt;limit&lt;\/i&gt;: Approved by rv-a, [^<]*\. Reason: Replay &lt;b&gt;checked&lt;\/b&gt;/)
 assert.match(late,/Holds: Asked for changes by rv-b/)
 assert.ok(late.indexOf('Waivers: Declined')<late.indexOf('Aid &lt;')&&late.indexOf('Aid &lt;')<late.indexOf('Holds: Asked'),'newest first')
 assert.doesNotMatch(late,/undefined|NaN|<i>limit/)
 assert.match(toHtml(api.render(policyWorkspaceResource.id,{drafts:[]},st)),/No review has been decided on a draft you can read\./)
 const many=Array.from({length:23},(_,i)=>({id:`m${i}`,author:{id:'a'},status:'rejected',policy:{title:`P${i}`,version:1},reviews:[{actorId:'r',decision:'reject',rationale:'no',at:new Date(Date.UTC(2026,11,1,0,i)).toISOString()}]}))
 const bounded=toHtml(api.render(policyWorkspaceResource.id,{drafts:many},st))
 assert.equal((bounded.match(/data-decision="reject"/g)||[]).length,20)
 assert.match(bounded,/3 older decisions are not shown\./)
 const es=toHtml(api.render(policyWorkspaceResource.id,{drafts:[{...base,overdue:true},...decided]},{...st,preferences:{...st.preferences,language:'es-US',locale:'es-US'}}))
 assert.match(es,/Vencida desde el [^<]*2026/)
 assert.match(es,/1 está vencida\./)
 assert.match(es,/Revisiones decididas/)
 assert.match(es,/Waivers: Rechazado por rv-c, [^<]*\. Motivo: /)
 const derived=toHtml(api.render(policyWorkspaceResource.id,{drafts:[{...base,dueAt:undefined}]},st))
 assert.match(derived,/data-due="target"/)
 assert.match(derived,/This is a sample target and is not enforced/)
})
test('the connected Simulation lab shows before and after counts, flipped cases with reasons, the run version and a case-set picker only when there is more than one set (8.20.21)',()=>{
 const run={runId:'lab1-run-3',version:3,at:'2026-12-22T15:00:00.000Z',caseSet:'history',caseCount:12,comparison:{before:{require_approval:12},after:{deny:9,require_approval:3},flipped:[{caseRef:1,workUnitIds:['unit-a'],direction:'stricter',reason:'outcome',before:{outcome:'require_approval',consentScopes:[],approverRoles:['advisor']},after:{outcome:'deny',consentScopes:[],approverRoles:[]}},{caseRef:2,workUnitIds:['unit-b'],direction:'mixed',reason:'consent',before:{outcome:'allow'},after:{outcome:'require_consent'}}],flippedTotal:9,flippedLimit:20}}
 const draft={id:'lab1',author:{id:'author-9'},status:'draft',revision:2,policy:{title:'Consent rule',version:2},simulation:{summary:{replayed:12,unchanged:3,looser:0,stricter:9},run},caseSets:[{id:'synthetic'},{id:'history',count:12}],capabilities:{write:true,actions:['simulate']}}
 const labState={...state,route:'policy-simulation',viewState:{}}
 const page=toHtml(api.render(policyWorkspaceResource.id,{drafts:[draft]},labState))
 assert.match(page,/data-run-version="3"/)
 assert.match(page,/Run 3 on [^<]*2026[^<]*, 12 cases replayed\./)
 assert.match(page,/data-lab-before[^]*0 allowed, 12 need approval/)
 assert.match(page,/data-lab-after[^]*0 allowed, 3 need approval, 0 recommend only, 0 need consent, 9 denied/)
 assert.match(page,/9 cases flip\. 2 are listed; cases are shown without names or identifiers\./)
 assert.match(page,/data-flipped-case="1"[^>]*>Case 1, unit-a: stricter, the outcome changes\. Before: needs approval\. After: denied\./)
 assert.match(page,/Case 2, unit-b: mixed, a different consent is required\. Before: allowed\. After: needs consent\./)
 assert.match(page,/Authorized historical requests/)
 assert.match(page,/data-live|data-source="live"/)
 assert.doesNotMatch(page,/proposalId|undefined|NaN|\[object/)
 // The picker lives in the run form and only with more than one set.
 const editing={...labState,viewState:{editDraftId:'lab1'}}
 const withPicker=toHtml(api.render(policyWorkspaceResource.id,{drafts:[draft]},editing))
 assert.match(withPicker,/<fieldset data-case-set><legend>Case set<\/legend>/)
 assert.match(withPicker,/name="caseSet" value="synthetic" checked \/> Saved synthetic scenarios<\/label><label><input type="radio" name="caseSet" value="history"\s*\/> Authorized historical requests/)
 const single=toHtml(api.render(policyWorkspaceResource.id,{drafts:[{...draft,caseSets:[{id:'synthetic'}]}]},editing))
 assert.doesNotMatch(single,/data-case-set/)
 assert.doesNotMatch(toHtml(api.render(policyWorkspaceResource.id,{drafts:[{...draft,caseSets:undefined}]},editing)),/data-case-set/)
 const none=toHtml(api.render(policyWorkspaceResource.id,{drafts:[{...draft,simulation:{summary:{replayed:0,unchanged:0,looser:0,stricter:0},run:{...run,comparison:{before:{},after:{},flipped:[],flippedTotal:0,flippedLimit:20}}}}]},labState))
 assert.match(none,/No replayed case changes outcome\./)
 const old=toHtml(api.render(policyWorkspaceResource.id,{drafts:[{...draft,simulation:{summary:draft.simulation.summary}}]},labState))
 assert.match(old,/recorded before counts by outcome were kept/)
 // The latest run is attached to the review packet.
 const packet=toHtml(api.render(policyWorkspaceResource.id,{drafts:[{...draft,status:'in_review',submittedAt:'2026-12-20T12:00:00.000Z'}]},{...state,route:'policy-review',viewState:{}}))
 assert.match(packet,/data-packet="lab1"[^]*data-run-version="3"[^]*data-flipped-case="1"/)
 const es=toHtml(api.render(policyWorkspaceResource.id,{drafts:[draft]},{...labState,preferences:{...labState.preferences,language:'es-US',locale:'es-US'}}))
 assert.match(es,/Ejecución 3 del [^<]*2026[^<]*, 12 casos reproducidos\./)
 assert.match(es,/Cambian 9 casos\. Se muestran 2;/)
 assert.match(es,/Caso 1, unit-a: más estricto, cambia el resultado\. Antes: requiere aprobación\. Después: denegado\./)
})
