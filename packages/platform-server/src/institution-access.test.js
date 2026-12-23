import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {ACTORS,createHarness,START} from './test-harness.js'
import {ACCESS_POLICY_VERSION} from '../../../src/contracts/access-policy.js'
import {createPlatformStorage} from './file-storage.js'
ACTORS.push({id:'operator-1',roles:['operations-manager']},{id:'access-1',roles:['access-admin']},{id:'operator-mixed',roles:['operations-manager','student']})
const ops='highered.operations.facility-status',admissions='highered.admissions.application-status'
const rule=(id,roles,workUnits,operations=['read'],effect='allow',subjects={mode:'self'})=>({id,effect,principals:{roles,actors:[]},scope:{workspaces:[],workUnits},operations,subjects})
const policy=(rules,more={})=>({schemaVersion:ACCESS_POLICY_VERSION,id:'institution-access',version:1,title:'Institution approved access',effectiveFrom:'2026-01-01',effectiveUntil:null,rules,...more})
const fixture=t=>{let reads=0;const h=createHarness({accessPolicy:false,seedPolicies:[],apiOptions:{readHandlers:{[ops]:()=>({reads:++reads}),[admissions]:({subject})=>({subject})}}});t.after(()=>fs.rmSync(h.dir,{recursive:true,force:true}));return h}
const publish=async(h,value)=>{
 const made=await h.call('admin-1','POST','/v1/platform/access-policy/drafts',{body:{policy:value,changeNote:'Review this explicit institutional access change.'}});assert.equal(made.status,201,JSON.stringify(made.body));const{draft}=made.body
 const review=await h.call('reviewer-1','POST',`/v1/platform/access-policy/drafts/${draft.id}/review`,{body:{expectedRevision:draft.revision,rationale:'Independently checked scope, subject and policy effect.'}});assert.equal(review.status,200,JSON.stringify(review.body))
 const done=await h.call('admin-1','POST',`/v1/platform/access-policy/drafts/${draft.id}/publish`,{body:{expectedRevision:draft.revision}});assert.equal(done.status,200,JSON.stringify(done.body));return done.body.publication
}
test('identity alone grants no workspace; reviewed policy can add or revoke access without changing the role',async t=>{
 const h=fixture(t)
 for(const actor of ['operator-1','access-1','admin-1'])assert.equal((await h.call(actor,'GET','/v1/operations/facility-status')).body.error.code,'ACCESS_POLICY_MISSING')
 const self=await h.call('operator-1','GET','/v1/platform/auth/session');assert.deepEqual(self.body.actor.roles,['operations-manager']);assert.deepEqual(self.body.scopes,[])
 const made=await h.call('admin-1','POST','/v1/platform/access-policy/drafts',{body:{policy:policy([rule('ops-read',['operations-manager'],[ops])]),changeNote:'Grant only an explicit read of operations status.'}})
 const id=made.body.draft.id,body={expectedRevision:1,rationale:'The author must not self-approve a grant.'}
 assert.equal((await h.call('admin-1','POST',`/v1/platform/access-policy/drafts/${id}/review`,{body})).body.error.code,'SEPARATION_OF_DUTIES')
 assert.notEqual((await h.call('admin-1','POST',`/v1/platform/access-policy/drafts/${id}/publish`,{body:{expectedRevision:1}})).status,200)
 assert.equal((await h.call('reviewer-1','POST',`/v1/platform/access-policy/drafts/${id}/review`,{body})).status,200)
 assert.equal((await h.call('admin-1','POST',`/v1/platform/access-policy/drafts/${id}/publish`,{body:{expectedRevision:1}})).status,200)
 assert.equal((await h.call('operator-1','GET','/v1/operations/facility-status')).status,200)
 assert.equal((await h.call('access-1','GET','/v1/operations/facility-status')).status,403)
 assert.equal((await h.call('operator-1','POST','/v1/operations/work-order',{body:{}})).status,403,'a read grant is not proposal authority')
 const expanded=await publish(h,policy([rule('ops-read',['operations-manager'],[ops]),rule('later-task',['operations-manager'],[admissions])]))
 assert.equal((await h.call('operator-1','GET','/v1/admissions/application-status')).status,200,'institution may grant an existing identity a later task')
 const token=h.tokens['operator-1'];h.restart();assert.equal((await h.call('operator-1','GET','/v1/admissions/application-status')).status,200)
 assert.equal((await h.call('admin-1','POST','/v1/platform/access-policy/revoke',{body:{version:expanded.policy.version,rationale:'Remove the current institutional grant immediately.'}})).status,200)
 assert.equal(h.tokens['operator-1'],token);assert.equal((await h.call('operator-1','GET','/v1/operations/facility-status')).body.error.code,'ACCESS_POLICY_REVOKED','revocation cannot fall back to version one')
 assert.ok(h.api.audit.entries().some(row=>row.event.type==='access_policy.published'))
})
test('effective dates, expiry, deny across mixed roles and authenticated issuance cutoffs are enforced',async t=>{
 const h=fixture(t)
 await publish(h,policy([rule('read',['operations-manager'],[ops])]))
 await publish(h,policy([rule('read',['operations-manager'],[ops]),rule('mixed-deny',['student'],[ops],['read'],'deny',{mode:'any'})],{effectiveFrom:'2026-10-19',effectiveUntil:'2026-10-20'}))
 assert.equal((await h.call('operator-mixed','GET','/v1/operations/facility-status')).status,200,'scheduled successor does not activate early')
 h.clock.time=Date.parse('2026-10-19T00:00:00Z');h.renewTokens()
 assert.equal((await h.call('operator-mixed','GET','/v1/operations/facility-status')).status,403,'one matching deny overrides another role grant')
 h.clock.time=Date.parse('2026-10-20T00:00:00Z');h.renewTokens()
 assert.equal((await h.call('operator-1','GET','/v1/operations/facility-status')).body.error.code,'ACCESS_POLICY_INACTIVE','expiry never revives an older grant')
 const after=new Date(h.clock.time+1000).toISOString()
 await publish(h,policy([{...rule('fresh',['operations-manager'],[ops]),identityNotBefore:after}],{effectiveFrom:'2026-10-20'}))
 assert.equal((await h.call('operator-1','GET','/v1/operations/facility-status')).status,403)
 h.advance(2000);h.renewTokens();assert.equal((await h.call('operator-1','GET','/v1/operations/facility-status')).status,200)
})
test('draft and baseline edits stale approvals and signed receipts detect changed or rolled-back grant state',async t=>{
 const h=fixture(t),value=policy([rule('read',['operations-manager'],[ops])])
 const made=(await h.call('admin-1','POST','/v1/platform/access-policy/drafts',{body:{policy:value,changeNote:'Prepare a reviewed narrow access grant.'}})).body.draft
 assert.equal((await h.call('reviewer-1','POST',`/v1/platform/access-policy/drafts/${made.id}/review`,{body:{expectedRevision:1,rationale:'Review the exact initial access revision.'}})).status,200)
 assert.equal((await h.call('admin-1','PUT',`/v1/platform/access-policy/drafts/${made.id}`,{body:{policy:{...value,title:'Changed scope explanation'},expectedRevision:1,changeNote:'Revise the authored policy before publication.'}})).status,200)
 assert.notEqual((await h.call('admin-1','POST',`/v1/platform/access-policy/drafts/${made.id}/publish`,{body:{expectedRevision:2}})).status,200)
 await publish(h,value)
 assert.equal((await h.call('reviewer-1','POST',`/v1/platform/access-policy/drafts/${made.id}/review`,{body:{expectedRevision:2,rationale:'An old draft cannot approve a changed baseline.'}})).body.error.code,'ASSURANCE_STALE')
 const storage=createPlatformStorage({root:h.dir}).policy,state=JSON.parse(storage.getItem('institution-access-v1'));state.published[0].policy.rules[0].operations.push('propose');storage.setItem('institution-access-v1',JSON.stringify(state))
 h.restart();assert.equal((await h.call('operator-1','GET','/v1/operations/facility-status')).body.error.code,'ACCESS_POLICY_CORRUPT')
})

test('independently recorded identity/policy matrix holds before grant, after grant and after revocation',async t=>{
 const {ACCESS_POLICY_EXPECTATIONS}=await import('./access-policy-expectations.js'),h=fixture(t)
 for(const row of ACCESS_POLICY_EXPECTATIONS.filter(row=>row.stage==='missing'))assert.equal((await h.call(row.actor,'GET','/v1/operations/facility-status')).status,row.status,row.name)
 const made=await publish(h,policy([rule('ops-read',['operations-manager'],[ops]),rule('student-deny',['student'],[ops],['read'],'deny',{mode:'any'})]))
 for(const row of ACCESS_POLICY_EXPECTATIONS.filter(row=>row.stage==='granted'))assert.equal((await h.call(row.actor,'GET','/v1/operations/facility-status')).status,row.status,row.name)
 await h.call('admin-1','POST','/v1/platform/access-policy/revoke',{body:{version:made.policy.version,rationale:'Withdraw this published grant without changing identities.'}})
 for(const row of ACCESS_POLICY_EXPECTATIONS.filter(row=>row.stage==='revoked'))assert.equal((await h.call(row.actor,'GET','/v1/operations/facility-status')).status,row.status,row.name)
})
test('access grants cannot bypass protected-role, peer, assignment or proxy ceilings',async t=>{
 let touched=0;const h=createHarness({accessPolicy:false,seedPolicies:[],apiOptions:{readHandlers:{'highered.student-health.appointment':()=>({touched:++touched}),[admissions]:()=>({touched:++touched})}}});t.after(()=>fs.rmSync(h.dir,{recursive:true,force:true}))
 await publish(h,policy([rule('broad',['advisor','proxy','student','operations-manager'],['highered.student-health.appointment',admissions],['read','propose'], 'allow',{mode:'any'})]))
 for(const actor of ['advisor-1','operator-1','proxy-1'])assert.equal((await h.call(actor,'GET','/v1/student-health/appointment',{query:{subject:'student-1',accessReason:'A proposed policy cannot waive protected role floors.'}})).status,403)
 assert.equal((await h.call('student-1','GET','/v1/admissions/application-status',{query:{subject:'student-2'}})).status,403)
 assert.equal(touched,0,'protected or peer data was never touched')
})
test('published access is rechecked on approval after awaited evidence and before owner execution',async t=>{
 let wait=false,release,started;const began=new Promise(resolve=>started=resolve),held=new Promise(resolve=>release=resolve)
 const h=createHarness({accessPolicy:false,apiOptions:{factsProvider:async()=>{if(wait){started();await held}return{}}}});t.after(()=>fs.rmSync(h.dir,{recursive:true,force:true}))
 const unit='highered.academics.academic-plan',rules=[rule('student',['student'],[unit],['read','inspect','propose','approve','execute']),rule('advisor',['advisor'],[unit],['read','inspect','approve','execute'], 'allow',{mode:'any'})]
 const grant=await publish(h,policy(rules))
 const request=await h.call('student-1','POST','/v1/academics/academic-plan',{body:{}});assert.equal(request.status,202,JSON.stringify(request.body));const id=request.body.proposal.id
 assert.equal((await h.call('student-1','POST',`/v1/platform/proposals/${id}/approve`,{body:{rationale:'A grant never permits self approval.'}})).status,403)
 wait=true;const approval=h.call('advisor-1','POST',`/v1/platform/proposals/${id}/approve`,{body:{rationale:'Independent advisor review with current evidence.'}})
 await began
 await h.call('admin-1','POST','/v1/platform/access-policy/revoke',{body:{version:grant.policy.version,rationale:'Remove approval authority while evidence is being read.'}})
 release();assert.equal((await approval).status,403,'authority is checked again after the await')
 assert.equal(h.api.proposals.snapshot().find(row=>row.id===id).status,'awaiting_approval')
 await assert.rejects(h.api.executeApprovedProposal(id,{actor:{id:'advisor-1',kind:'person',roles:['advisor']},session:{authenticated:true,scopes:[]}}),{code:'ACCESS_POLICY_DENIED'})
})

test('event subscriptions recheck current published policy before every delivery',async t=>{
 const {createEvent}=await import('../../../src/contracts/event.js'),h=fixture(t),seen=[]
 const grant=await publish(h,policy([{id:'ops-metadata',effect:'allow',principals:{roles:['operations-manager'],actors:[]},scope:{workspaces:['operations'],workUnits:[]},operations:['inspect'],subjects:{mode:'self'}}]))
 const stop=h.api.eventStore.subscribe('operations.*',event=>seen.push(event.id),{headers:{authorization:`Bearer ${h.tokens['operator-1']}`}});t.after(stop)
 const event=()=>createEvent({type:'operations.status_read',entityRefs:[{type:'person',id:'operator-1'}],actor:{id:'service',kind:'system'},at:START,payload:{workspaceId:'operations'}})
 h.api.eventStore.append(event());assert.equal(seen.length,1)
 await h.call('admin-1','POST','/v1/platform/access-policy/revoke',{body:{version:grant.policy.version,rationale:'Stop this metadata stream through current policy revocation.'}})
 h.api.eventStore.append(event());assert.equal(seen.length,1,'a previously authorized subscription cannot retain a revoked grant')
})

test('an actor-specific policy grant cannot preserve a revoked specialist approval role during awaited evidence',async t=>{
 let hold=false,live=true,start,release;const begun=new Promise(resolve=>start=resolve),waiting=new Promise(resolve=>release=resolve)
 const h=createHarness({accessPolicy:false,apiOptions:{personRoles:actor=>actor.id==='advisor-1'&&!live?[]:actor.roles,factsProvider:async()=>{if(hold){start();await waiting}return{}}}});t.after(()=>fs.rmSync(h.dir,{recursive:true,force:true}))
 const unit='highered.academics.academic-plan',student=rule('student',['student'],[unit],['read','inspect','propose']),advisor={...rule('advisor',[],[unit],['read','inspect','approve'], 'allow',{mode:'any'}),principals:{roles:[],actors:['advisor-1']}}
 await publish(h,policy([student,advisor]))
 const made=await h.call('student-1','POST','/v1/academics/academic-plan',{body:{}});assert.equal(made.status,202)
 hold=true;const pending=h.call('advisor-1','POST',`/v1/platform/proposals/${made.body.proposal.id}/approve`,{body:{rationale:'Review current authoritative academic evidence.'}})
 await begun;live=false;release()
 assert.equal((await pending).status,403);assert.equal(h.api.proposals.snapshot()[0].status,'awaiting_approval')
})

test('revocation while awaiting a read or proposal prevents data return and proposal persistence',async t=>{
 let release,entered
 const waiting=new Promise(resolve=>{entered=resolve}),pause=new Promise(resolve=>{release=resolve})
 const h=createHarness({accessPolicy:false,seedPolicies:[],apiOptions:{readHandlers:{[ops]:async()=>{entered();await pause;return{private:'not returned'}}}}})
 t.after(()=>fs.rmSync(h.dir,{recursive:true,force:true}))
 const publication=await publish(h,policy([rule('read',['operations-manager'],[ops])]))
 const pending=h.call('operator-1','GET','/v1/operations/facility-status');await waiting
 await h.call('admin-1','POST','/v1/platform/access-policy/revoke',{body:{version:publication.policy.version,rationale:'Withdraw access while the owning read is in flight.'}})
 release();const result=await pending;assert.equal(result.status,403);assert.equal(result.body.error.code,'ACCESS_POLICY_REVOKED');assert.equal(result.body.data,undefined)
 let releaseFacts,enteredFacts
 const factsEntered=new Promise(resolve=>{enteredFacts=resolve}),factsPause=new Promise(resolve=>{releaseFacts=resolve})
 const p=createHarness({accessPolicy:false,seedPolicies:[],apiOptions:{factsProvider:async()=>{enteredFacts();await factsPause;return{}}}})
 t.after(()=>fs.rmSync(p.dir,{recursive:true,force:true}))
 const unit='highered.operations.work-order',grant=await publish(p,policy([rule('propose',['operations-manager'],[unit],['propose'])]))
 const proposing=p.call('operator-1','POST','/v1/operations/work-order',{body:{}});await factsEntered
 await p.call('admin-1','POST','/v1/platform/access-policy/revoke',{body:{version:grant.policy.version,rationale:'Withdraw access while proposal facts are being loaded.'}})
 releaseFacts();assert.equal((await proposing).status,403);assert.equal(p.api.proposals.list().length,0)
})

test('signed publication evidence rejects altered governance records and missing published state',async t=>{
 const h=fixture(t);await publish(h,policy([rule('read',['operations-manager'],[ops])]))
 const storage=createPlatformStorage({root:h.dir}).policy,original=storage.getItem('institution-access-v1'),state=JSON.parse(original)
 state.published[0].reviews[0].actorId='replacement-reviewer';storage.setItem('institution-access-v1',JSON.stringify(state))
 assert.equal((await h.call('operator-1','GET','/v1/operations/facility-status')).body.error.code,'ACCESS_POLICY_CORRUPT')
 const rolledBack=JSON.parse(original);rolledBack.published=[];storage.setItem('institution-access-v1',JSON.stringify(rolledBack))
 assert.equal((await h.call('operator-1','GET','/v1/operations/facility-status')).body.error.code,'ACCESS_POLICY_CORRUPT')
})

test('reviewed named service grants isolate sibling services and apply field masks at the API', async t => {
  const { DEMO_SERVICE_GRANTS } = await import('../../../src/contracts/access-policy.js')
  ACTORS.push({ id: 'provost-service', roles: ['provost'] }, { id: 'cfo-service', roles: ['cfo'] })
  const room = 'highered.operations.space-availability'
  const report = 'highered.reports.metric'
  const h = createHarness({ accessPolicy: false, seedPolicies: [], apiOptions: { readHandlers: {
    [room]: () => ({ found: true, rooms: [{ number: '101', building: 'Hill', hours: '9–5', maintenanceNotes: 'Repair lock', unknown: 'unclassified' }] }),
    [ops]: () => ({ found: true }),
    [report]: ({ query }) => ({ found: true, rows: [{ values: { [query.metric.split('.').at(-1)]: 37 }, sizes: { cohort: 111 } }] }),
  } } })
  t.after(() => fs.rmSync(h.dir, { recursive: true, force: true }))
  const get = (actor, path, query = {}) => h.call(actor, 'GET', '/v1/' + path, { query })
  assert.equal((await get('provost-service', 'reports/metric')).status, 403)
  const workspace = { ...rule('operations-workspace', ['operations-manager'], []), scope: { workspaces: ['operations'], workUnits: [] } }
  await publish(h, policy([workspace, ...DEMO_SERVICE_GRANTS]))
  const student = await get('student-1', 'operations/space-availability')
  assert.equal(student.status, 200)
  assert.deepEqual(student.body.data.rooms[0], { number: '101', building: 'Hill', hours: '9–5' })
  assert.equal((await get('operator-1', 'operations/space-availability')).body.data.rooms[0].maintenanceNotes, 'Repair lock')
  assert.equal((await get('operator-1', 'operations/facility-status')).status, 200)
  assert.equal((await get('student-1', 'operations/facility-status')).status, 403)
  const { scopes } = (await get('student-1', 'platform/auth/session')).body
  assert.ok(scopes.includes('highered:service:' + room + ':read'))
  assert.ok(!scopes.includes('highered:workspace:operations:read'))
  for (const [actor, visible, withheld] of [
    ['provost-service', 'enrollment.headcount', 'finance.active_payment_plans'],
    ['cfo-service', 'finance.active_payment_plans', 'enrollment.headcount'],
  ]) {
    const result = await get(actor, 'reports/metric', { metric: visible })
    assert.equal(result.status, 200)
    assert.deepEqual(result.body.data.rows, [{ values: { [visible.split('.').at(-1)]: 37 } }])
    assert.deepEqual((await get(actor, 'reports/metric', { metric: withheld })).body.data, { found: false })
    assert.equal((await get(actor, 'reports/dashboard')).status, 403)
  }
  const attribute = name => ({ name, type: 'string', cardinality: 'one', description: 'Room result field.', classification: 'public', personalData: false, authority: 'college', retention: 'P7Y' })
  const hours = { ...attribute('hours'), protection: { kind: 'mask', mask: { rule: 'full', unmaskedFor: ['operations-manager'] } } }
  h.api.dictionary.store.load({ version: 1, namespace: 'x_test_', types: [], extensions: [], entities: [{
    id: 'location', module: 'operations', workspace: 'operations', kind: 'delivered', title: 'Room',
    description: 'Room information.', status: 'approved', version: 1, owner: 'operations', source: 'college', supply: 'import',
    holdsPersonalData: false, changesOverTime: true, businessKeys: ['number'], attributes: [attribute('number'), hours],
  }] })
  assert.ok(!Object.hasOwn((await get('student-1', 'operations/space-availability')).body.data.rooms[0], 'hours'))
  assert.equal((await get('operator-1', 'operations/space-availability')).body.data.rooms[0].hours, '9–5')
})
