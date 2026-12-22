import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createPolicy,POLICY_METADATA_VERSION} from '../../../src/contracts/policy.js'
import {createHarness} from './test-harness.js'
import {createPolicyAssurance} from './policy-assurance-monitor.js'
import {createPlatformStorage} from './file-storage.js'
const metadata={schemaVersion:POLICY_METADATA_VERSION,institutionId:'north',organizationIds:['root'],includeDescendants:true,ownerId:'author-1',workspaceIds:['records'],moduleIds:['records'],categories:['privacy'],frameworks:['ferpa'],jurisdictions:[],roles:[],populations:[],dataClasses:[],duration:'temporary',enforcement:'mapped',reviewBy:'2026-10-17',timezone:'America/New_York',sources:[{id:'source',reference:'example://approved',section:'1',approvedBy:'admin-1'}],relationship:{mode:'accumulate'},allowOverride:false,expiryPlan:'Retain the protected parent after this temporary additional control expires.',ruleMappings:[]}
const policy=(changes={})=>createPolicy({id:'temporary-consent',title:'Temporary consent',kind:'consent',effect:'require_consent',consentScope:'records-release',effectiveFrom:'2026-10-01',effectiveUntil:'2026-10-19',objective:'Respect consent',explanation:'Additional temporary protection.',appliesTo:{workUnitIds:['highered.records.transcript']},metadata,...changes})
const configuration=()=>({ownerId:'author-1',requirementsOwnerId:'author-1',organizations:[{id:'root',institutionId:'north',parentId:null},{id:'campus',institutionId:'north',parentId:'root'},{id:'other',institutionId:'north',parentId:null}],assignments:[{actorId:'author-1',institutionId:'north',organizationIds:['root'],actions:['read','write']},{actorId:'reviewer-1',institutionId:'north',organizationIds:['campus'],actions:['read','review']},{actorId:'reviewer-2',institutionId:'north',organizationIds:['other'],actions:['read','review']}],requirements:[]})
const settings={enabled:true,timezone:'America/New_York',hour:8,leadDays:30,repeatDays:7,reminderRetentionDays:90,evidenceRetention:'retain-audit-history',destination:'policy-workspace-inbox',routes:[{organizationId:'campus',recipientIds:['reviewer-1']}]}
const fixture=async t=>{const h=createHarness({seedPolicies:[policy()]});t.after(()=>fs.rmSync(h.dir,{recursive:true,force:true}));const result=await h.call('admin-1','POST','/v1/platform/policy-catalog/configuration',{body:{configuration:configuration()}});assert.equal(result.status,200,JSON.stringify(result.body));return h}
test('synthetic institution overview traces inherited scope, unknown coverage and idempotent scoped reminders',async t=>{
 const h=await fixture(t)
 const overview=(await h.call('reviewer-1','GET','/v1/platform/policy-assurance')).body
 assert.equal(overview.counts.policies,1);assert.equal(overview.counts.overdueReviews,1);assert.equal(overview.counts.approachingExpiry,1)
 assert.equal(overview.coverage.universe,'unknown');assert.equal(overview.coverage.denominator,0)
 assert.equal(overview.queues[0].policyId,'temporary-consent');assert.equal(overview.ownerQueue.length,0)
 const inherited=await h.call('reviewer-1','GET','/v1/platform/policy-catalog/effective',{query:{institutionId:'north',organizationId:'campus',workspaceId:'records',moduleId:'records'}})
 assert.equal(inherited.body.rows[0].inherited,true)
 const grouped=await h.call('author-1','GET','/v1/platform/policy-catalog',{query:{framework:'ferpa',category:'privacy',groupBy:'framework'}})
 assert.equal(grouped.body.total,1)
 assert.equal((await h.call('author-1','POST','/v1/platform/policy-assurance/configuration',{body:{configuration:settings}})).status,403)
 assert.equal((await h.call('admin-1','POST','/v1/platform/policy-assurance/configuration',{body:{configuration:{...settings,routes:[{organizationId:'campus',recipientIds:['reviewer-2']}]}}})).status,403)
 assert.equal((await h.call('admin-1','POST','/v1/platform/policy-assurance/configuration',{body:{configuration:settings}})).status,200)
 const before=JSON.stringify([h.api.policies.history(),h.api.proposals.list()])
 let run=await h.call('admin-1','POST','/v1/platform/policy-assurance/run',{body:{}})
 assert.equal(run.status,200,JSON.stringify(run.body));assert.equal(run.body.delivered,2)
 assert.equal((await h.call('admin-1','POST','/v1/platform/policy-assurance/run',{body:{}})).body.delivered,0)
 let inbox=(await h.call('reviewer-1','GET','/v1/platform/policy-assurance')).body.reminders
 assert.equal(inbox.length,2);assert.ok(inbox.every(row=>row.status==='delivered'&&row.attempts===1))
 assert.equal((await h.call('reviewer-2','GET','/v1/platform/policy-assurance')).body.reminders.length,0)
 h.renewTokens();assert.equal((await h.call('admin-1','POST','/v1/platform/policy-assurance/run',{body:{}})).body.delivered,0,'restart does not duplicate inbox delivery')
 const config=configuration();config.assignments=config.assignments.filter(a=>a.actorId!=='reviewer-1')
 assert.equal((await h.call('admin-1','POST','/v1/platform/policy-catalog/configuration',{body:{configuration:config}})).status,200)
 assert.equal((await h.call('reviewer-1','GET','/v1/platform/policy-assurance')).body.reminders.length,0,'revocation hides previously delivered notices')
 assert.equal(JSON.stringify([h.api.policies.history(),h.api.proposals.list()]),before,'reminders never renew, publish or execute')
 assert.ok(h.api.audit.entries().some(row=>row.event.type==='policy.reminders_processed'))
})
test('local inbox failure is visible and retries the same id without duplicating successful delivery',async t=>{
 const h=await fixture(t),storage=createPlatformStorage({root:h.dir}).policy,events=[];let broken=true
 const make=()=>createPolicyAssurance({storage,policies:h.api.policies,catalog:h.api.policyCatalog,findings:h.api.policyFindings,now:()=>new Date(h.clock.time).toISOString(),audit:(...event)=>events.push(event),deliver:()=>{if(broken)throw Error('private transport details')}})
 const monitor=make();monitor.configure({id:'admin-1',kind:'person',roles:['institution-admin']},settings)
 assert.equal(monitor.tick().failed,2)
 const actor={id:'reviewer-1',kind:'person',roles:['policy-reviewer']},failed=monitor.overview(actor).reminders
 assert.ok(failed.every(row=>row.status==='failed'&&row.error==='INBOX_DELIVERY_FAILED'))
 assert.doesNotMatch(JSON.stringify(failed),/private transport/)
 broken=false;assert.equal(make().tick().delivered,2)
 const delivered=monitor.overview(actor).reminders
 assert.deepEqual(delivered.map(row=>row.id),failed.map(row=>row.id));assert.ok(delivered.every(row=>row.attempts===2))
 assert.equal(monitor.tick().delivered,0)
 h.advance(86400000);assert.equal(monitor.overview(actor).counts.expired,1)
 assert.equal(monitor.tick().delivered,1,'new expiry reason is delivered, while overdue-review waits the configured local-day interval')
 assert.equal(monitor.overview(actor).reminders.filter(row=>row.reason==='overdue-review').length,1)
 assert.equal(h.api.policies.history()[0].effectiveUntil,'2026-10-19','expiry is never renewed')
})
test('time and work-unit changes invalidate review bindings and monitoring reopens findings once with audit',async t=>{
 const h=await fixture(t)
 const made=await h.call('author-1','POST','/v1/platform/policies/drafts',{body:{policy:policy({id:'candidate',effectiveUntil:'2026-10-20',metadata:{...metadata,ruleMappings:[{ruleId:'candidate',sourceId:'source',testIds:['expected-case']}]}}),changeNote:'Add independent consent evidence.'}})
 assert.equal(made.status,201,JSON.stringify(made.body));const path=`/v1/platform/policies/drafts/${made.body.draft.id}`
 assert.equal((await h.call('author-1','POST',`${path}/simulate`,{body:{scenarios:[]}})).status,200)
 const first=(await h.call('author-1','GET','/v1/platform/policies/drafts')).body.drafts[0]
 assert.equal(first.assuranceStale,false)
 const original=JSON.stringify(h.api.policies.history())
 h.advance(86400000);h.renewTokens()
 assert.equal((await h.call('author-1','GET','/v1/platform/policies/drafts')).body.drafts[0].assuranceStale,true,'baseline expiry crosses an evidence boundary')
 assert.equal((await h.call('author-1','POST',`${path}/submit`,{body:{}})).body.error.code,'ASSURANCE_STALE')
 const before=h.api.audit.entries().length
 const result=await h.call('author-1','POST','/v1/platform/policy-assurance/reassess',{body:{}})
 assert.equal(result.status,200,JSON.stringify(result.body));assert.ok(result.body.reopened>0)
 assert.equal((await h.call('author-1','POST','/v1/platform/policy-assurance/reassess',{body:{}})).body.reopened,0)
 assert.ok(h.api.audit.entries().slice(before).some(row=>row.event.type==='policy.finding_reopened'))
 assert.equal(JSON.stringify(h.api.policies.history()),original)
 const {createPolicyRegistry}=await import('./policy-lifecycle.js'),{createMemoryStorage}=await import('@highered/demo-state')
 const storage=createMemoryStorage(),units=[{id:'test.read',moduleId:'records',effect:'read'}],actor={id:'author',kind:'person',roles:['policy-author']}
 const create=workUnits=>createPolicyRegistry({storage,workUnits,now:()=> '2026-10-18T12:00:00Z'})
 let registry=create(units);const d=registry.draft({actor,policy:createPolicy({id:'simple',kind:'autonomy',effect:'allow',effectiveFrom:'2026-01-01',explanation:'Prepare governed work.'}),changeNote:'Check registration inputs.'});registry.simulate(d.id,{actor});assert.equal(registry.listDrafts()[0].assuranceStale,false)
 registry=create([...units,{id:'test.new',moduleId:'records',effect:'read'}]);assert.equal(registry.listDrafts()[0].assuranceStale,true)
})

test('approved scoped requirements expose actual gaps across the half-open expiry boundary without operational effects',async t=>{
 const h=await fixture(t),config=configuration()
 config.requirements=[{id:'keep-consent',institutionId:'north',organizationIds:['root'],workspaceIds:['records'],moduleIds:['records'],policyIds:['temporary-consent'],testIds:['before','at','after'],ownerId:'author-1',approvedBy:'admin-1',approvedAt:'2026-10-18',obligation:'Retain consent across the temporary boundary.',sourceReference:'example://approved',expectedOutcome:'require_consent'},{id:'unmapped-workflow',institutionId:'north',organizationIds:['campus'],workspaceIds:['records'],moduleIds:['records'],policyIds:[],testIds:[],ownerId:'author-1',approvedBy:'admin-1',approvedAt:'2026-10-18',obligation:'Define the missing workflow control.',sourceReference:'example://approved',expectedOutcome:'require_approval'}]
 assert.equal((await h.call('admin-1','POST','/v1/platform/policy-catalog/configuration',{body:{configuration:config}})).status,200)
 const candidate=policy({id:'preparation',kind:'autonomy',effect:'allow',consentScope:null,effectiveUntil:null,metadata:{...metadata,duration:'ongoing',ruleMappings:[{ruleId:'preparation',sourceId:'source',testIds:['before','at','after']}]}})
 const made=await h.call('author-1','POST','/v1/platform/policies/drafts',{body:{policy:candidate,changeNote:'Check the effective expiry boundary.'}});assert.equal(made.status,201,JSON.stringify(made.body))
 const scenarios=['2026-10-18T23:59:59Z','2026-10-19T00:00:00Z','2026-10-19T00:00:01Z'].map((at,index)=>({schemaVersion:'2026-12-04.policy-scenario.v1',id:['before','at','after'][index],at,proposal:{steps:[{workUnitId:'highered.records.transcript'}]},context:{actor:{id:'synthetic',roles:['student']},subject:{id:'synthetic'},policyScope:{institutionId:'north',organizationId:'campus',ancestorIds:['root']},consent:{scopes:[]}},expected:{outcome:index===0?'require_consent':'allow'}}))
 const comparison={draftIds:[made.body.draft.id],scenarios,at:'2026-10-18T12:00:00Z'},before=JSON.stringify([h.api.policies.history(),h.api.proposals.list(),h.api.audit.entries()])
 const one=await h.call('author-1','POST','/v1/platform/policies/compare',{body:comparison}),two=await h.call('author-1','POST','/v1/platform/policies/compare',{body:comparison})
 assert.equal(one.status,200,JSON.stringify(one.body));assert.deepEqual(one.body,two.body);assert.equal(JSON.stringify([h.api.policies.history(),h.api.proposals.list(),h.api.audit.entries()]),before)
 const report=one.body.report
 assert.deepEqual(report.results.slice(0,3).map(result=>result.after.outcome),['require_consent','allow','allow'])
 assert.ok(report.coverage.rows.find(row=>row.id==='keep-consent').issues.includes('uncovered-required-action'))
 for(const gap of ['missing-policy','missing-test'])assert.ok(report.coverage.rows.find(row=>row.id==='unmapped-workflow').issues.includes(gap))
 assert.equal((await h.call('reviewer-1','GET','/v1/platform/policy-assurance')).body.coverage.denominator,2)
 assert.equal((await h.call('reviewer-2','GET','/v1/platform/policy-assurance')).body.coverage.denominator,0)
})

test('malformed durable reminders fail visibly without preventing the operational policy registry from loading',async t=>{
 const h=await fixture(t),storage=createPlatformStorage({root:h.dir}).policy
 storage.setItem('policy-assurance-v1',JSON.stringify({version:1,configuration:null,reminders:[{status:'delivered',token:'must-not-be-exported'}]}))
 h.restart()
 assert.ok(h.api.policies.history().length)
 const result=await h.call('author-1','GET','/v1/platform/policy-assurance')
 assert.equal(result.body.error.code,'POLICY_STORE_CORRUPT');assert.doesNotMatch(JSON.stringify(result.body),/must-not-be-exported/)
})
test('overview lists each readable policy with owner, effective date and the latest two changes, bounded and scoped',async t=>{
 const h=await fixture(t)
 const mine=(await h.call('reviewer-1','GET','/v1/platform/policy-assurance')).body
 assert.equal(mine.policyListTotal,1)
 const row=mine.policyList[0]
 assert.equal(row.policyId,'temporary-consent');assert.equal(row.ownerId,'author-1');assert.equal(row.effectiveFrom,'2026-10-01')
 assert.equal(row.changes.length,1);assert.equal(row.changes[0].version,1);assert.ok(row.changes[0].at)
 assert.deepEqual(Object.keys(row).sort(),['changes','effectiveFrom','ownerId','policyId','title','version'])
 const other=(await h.call('reviewer-2','GET','/v1/platform/policy-assurance')).body
 assert.deepEqual([other.policyList,other.policyListTotal],[[],0],'a caller without the grant sees no policy row')
})
test('overview policy list is capped, never lists more than two changes per policy',async t=>{
 const many=Array.from({length:55},(_,n)=>policy({id:`bulk-${String(n).padStart(2,'0')}`,title:`Bulk ${n}`}))
 const h=createHarness({seedPolicies:many});t.after(()=>fs.rmSync(h.dir,{recursive:true,force:true}))
 const set=await h.call('admin-1','POST','/v1/platform/policy-catalog/configuration',{body:{configuration:configuration()}});assert.equal(set.status,200,JSON.stringify(set.body))
 const body=(await h.call('reviewer-1','GET','/v1/platform/policy-assurance')).body
 assert.equal(body.policyList.length,50);assert.equal(body.policyListTotal,55)
 assert.ok(body.policyList.every(row=>row.changes.length<=2))
})
test('overview lists only the latest two versions of a policy, newest first',async t=>{
 const versions=[1,2,3].map(version=>policy({id:'versioned',title:'Versioned',version,effectiveFrom:`2026-0${version}-01`,effectiveUntil:undefined,metadata:{...metadata,duration:'ongoing',reviewBy:'2027-12-01'}}))
 const h=createHarness({seedPolicies:versions});t.after(()=>fs.rmSync(h.dir,{recursive:true,force:true}))
 assert.equal((await h.call('admin-1','POST','/v1/platform/policy-catalog/configuration',{body:{configuration:configuration()}})).status,200)
 const row=(await h.call('reviewer-1','GET','/v1/platform/policy-assurance')).body.policyList.find(item=>item.policyId==='versioned')
 assert.deepEqual(row.changes.map(change=>change.version),[3,2]);assert.equal(row.version,3)
})
