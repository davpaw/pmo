import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { curriculumLeadModule, committeeModule, deanModule, programsResources, programsApi } from './index.js'
const modules=[curriculumLeadModule,committeeModule,deanModule]
const response=(body,status=200)=>({status,json:async()=>body})
const map={data:{found:true,revisions:[{id:'server-revision',majorName:'Server program',change:'Add a seminar',newlyRequired:'fewer than 5',reviewer:'curriculum-committee'}]}}
const proposed=(extra={})=>({id:'server-proposal',revision:'r1',status:'awaiting_approval',workUnitIds:['highered.programs.requirement-change'],decision:{requiredApprovals:[{role:'curriculum-committee'}]},...extra})
const rig=(actor={id:'lead',roles:['curriculum-lead']},routes={})=>{
 const calls=[];const store=createHost({modules,platform:{url:'https://college.example',fetchImpl:async(url,options={})=>{
  const u=new URL(url), path=u.pathname+u.search,method=options.method||'GET';calls.push({path,method,body:options.body?JSON.parse(options.body):undefined})
  if(u.pathname==='/v1/platform/auth/session')return actor===401?response({error:{code:'AUTHENTICATION_REQUIRED'}},401):response({actor})
  let value=routes[method+' '+path]??routes[path]??(path==='/v1/programs/curriculum-map'?map:path==='/v1/platform/proposals'?{proposals:[]}:path==='/v1/platform/inbox'?{queue:[],recent:[]}:undefined)
  if(typeof value==='function')value=await value(options)
  return Array.isArray(value)?response(value[1],value[0]):value===undefined?response({error:{code:'NOT_FOUND'}},404):response(value)
 }}});return {store,calls,writes:()=>calls.filter(call=>call.method!=='GET')}
}
const page=store=>renderAppHtml(store.getState(),store.meta)
const form=(values={},dataset={})=>({dataset,elements:{namedItem:name=>({value:values[name]||''})}})
const submit=(store,name,values,dataset,action)=>store.meta.bindings.submit[name](store,form(values,dataset),{submitter:{value:action}})
const settle=()=>new Promise(resolve=>setTimeout(resolve,0))
const SEEDS=/CR-100|CR-102|Alex Rivera|Fixture data|Emergency Medicine/

test('configured roles use server records and never construct local actions',async()=>{
 const {store,writes}=rig();await store.ready
 assert.match(page(store),/Server program/);assert.doesNotMatch(page(store),SEEDS)
 for(const name of ['requestReview','setReviewRules','decide'])assert.equal(store[name],undefined)
 assert.equal(store.setRole('dean').ok,false);assert.equal(writes().length,0)
})
test('missing, failed, denied, unloaded and partial reads cannot offer a program mutation or reveal seed data',async()=>{
 for(const read of [[200,{data:{found:false}}],[403,{error:{code:'FORBIDDEN'}}],[501,{error:{code:'NOT_IMPLEMENTED'}}],[503,{error:{code:'UNAVAILABLE'}}],[200,{data:{loaded:false}}],[200,{data:{partial:true,revisions:[]}}]]){
  const {store,writes}=rig(undefined,{'/v1/programs/curriculum-map':read});await store.ready
  assert.doesNotMatch(page(store),SEEDS);assert.doesNotMatch(page(store),/data-form="programs-propose"/)
  const done=await submit(store,'programs-propose',{reference:'server-revision',rationale:'A reason'},{kind:'requirement-change'});assert.equal(done.ok,false);assert.equal(writes().length,0)
 }
 const {store}=rig(401);await store.ready;assert.equal(store.getState().actor,null);assert.doesNotMatch(page(store),SEEDS)
})
test('requests are one server proposal and preserve authoritative ids without performing execution',async()=>{
 let count=0;const {store,writes}=rig(undefined,{'POST /v1/programs/requirement-change':()=>{count++;return [202,{proposal:proposed()}]}});await store.ready
 const values={reference:'server-revision',rationale:'Review the changed requirement.'}, dataset={kind:'requirement-change'}
 const first=await submit(store,'programs-propose',values,dataset);const again=await submit(store,'programs-propose',values,dataset)
 assert.equal(first.body.proposal.id,'server-proposal');assert.equal(again,first);assert.equal(count,1);assert.match(page(store),/server-proposal/)
 assert.deepEqual(writes()[0].body.payload,{revisionId:'server-revision'});assert.ok(!('approverRole' in writes()[0].body));assert.equal(programsApi.allows('/v1/platform/proposals/server-proposal/execute','POST'),false)
 store.setConnection(false);assert.equal((await submit(store,'programs-propose',values,dataset)).code,'NOT_READY');assert.equal(count,1)
})
test('only current program decisions can be submitted; stale and foreign proposals are refused locally',async()=>{
 let revision='r1';const {store,writes}=rig({id:'reviewer',roles:['curriculum-committee']},{'/v1/platform/inbox':()=>({queue:[proposed({revision}),proposed({id:'foreign',workUnitIds:['highered.finances.payment-plan']})]}),'POST /v1/platform/proposals/server-proposal/approve':()=>{revision='r2';return {proposal:proposed({revision,status:'approved'})}}});await store.ready
 assert.equal(store.getState().role,'curriculum-committee');assert.doesNotMatch(page(store),/>foreign</)
 const values={rationale:'The impact is acceptable.'};const data={id:'server-proposal',revision:'r1'}
 assert.equal((await submit(store,'programs-decision',values,data,'approve')).status,200)
 assert.equal((await submit(store,'programs-decision',values,data,'reject')).code,'PROPOSAL_CHANGED')
 assert.equal((await submit(store,'programs-decision',values,{id:'foreign',revision:'r1'},'approve')).code,'PROPOSAL_CHANGED')
 assert.equal(writes().length,1);assert.equal(writes()[0].body.baseRevision,'r1');assert.doesNotMatch(page(store),/value="execute"/)
})
test('impact uses suppressed server projections, never raw small counts or person rows',async()=>{
 const {store}=rig(undefined,{'/v1/programs/curriculum-map?revisionId=server-revision':{data:{found:true,majorName:'Server program',change:'A seminar',basis:'modeled',counts:{students:2,newlyRequired:1},shown:{students:'fewer than 5',alreadyCompleted:'0',newlyRequired:'fewer than 5'},catalogReleaseId:'server-release',assumptions:['Recorded courses only.'],students:[{name:'PRIVATE CANARY'}]}}});await store.ready
 await store.meta.bindings.click['programs-impact'](store,{dataset:{id:'server-revision'}})
 assert.match(page(store),/fewer than 5/);assert.doesNotMatch(page(store),/PRIVATE CANARY|newly required<\/dt><dd><span>1/)
 store.setPreferences({language:'es-US',locale:'es-ES'});assert.match(page(store),/menos de 5/)
})
test('rule editing remains explicitly unavailable and native form controls carry labels',async()=>{
 const {store}=rig({id:'dean',roles:['dean']});await store.ready;store.navigate('rules');await settle()
 assert.match(page(store),/Reading or changing the review threshold has no connected operation/);assert.doesNotMatch(page(store),/rules-configure|rule-dean-from/)
 const lead=rig();await lead.store.ready;assert.match(page(lead.store),/label for="programs-requirement-change-reference"/);assert.match(page(lead.store),/type="submit"/)
})
