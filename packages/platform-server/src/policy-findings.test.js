import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createPolicy,POLICY_METADATA_VERSION} from '../../../src/contracts/policy.js'
import {POLICY_SCENARIO_VERSION} from './policy-simulation.js'
import {createHarness} from './test-harness.js'
const metadata={schemaVersion:POLICY_METADATA_VERSION,institutionId:'north',organizationIds:['north'],includeDescendants:true,ownerId:'author-1',workspaceIds:['records'],moduleIds:['records'],categories:['privacy'],frameworks:['ferpa'],jurisdictions:[],roles:[],populations:[],dataClasses:[],duration:'ongoing',enforcement:'mapped',reviewBy:'2031-01-01',timezone:'UTC',sources:[{id:'source',reference:'example://source',section:'1',approvedBy:'admin-1'}],relationship:{mode:'accumulate'},allowOverride:false,ruleMappings:[{ruleId:'release',sourceId:'source',testIds:['consent-case']}]}
const policy=()=>createPolicy({id:'release',title:'Consent for release',kind:'consent',effect:'require_consent',consentScope:'records-release',effectiveFrom:'2030-01-01',objective:'Respect consent',explanation:'Get consent before release.',appliesTo:{workUnitIds:['highered.records.transcript']},metadata})
const scenario=outcome=>({schemaVersion:POLICY_SCENARIO_VERSION,id:'consent-case',at:'2030-01-01T00:00:00Z',proposal:{steps:[{workUnitId:'highered.records.transcript',payload:{}}]},context:{actor:{id:'synthetic-author',roles:['student']},subject:{id:'synthetic-student'},policyScope:{institutionId:'north',organizationId:'north',ancestorIds:[]},consent:{scopes:[]}},expected:{outcome}})
const fixture=async t=>{
 const h=createHarness({seedPolicies:[]});t.after(()=>fs.rmSync(h.dir,{recursive:true,force:true}))
 const configuration={ownerId:'author-1',requirementsOwnerId:'author-1',organizations:[{id:'north',institutionId:'north',parentId:null}],assignments:[{actorId:'author-1',institutionId:'north',organizationIds:['north'],actions:['read','write']},{actorId:'reviewer-1',institutionId:'north',organizationIds:['north'],actions:['read','review']}],requirements:[]}
 assert.equal((await h.call('admin-1','POST','/v1/platform/policy-catalog/configuration',{body:{configuration}})).status,200)
 const made=await h.call('author-1','POST','/v1/platform/policies/drafts',{body:{policy:policy(),changeNote:'Test source-aware consent policy.'}})
 assert.equal(made.status,201,JSON.stringify(made.body))
 return{h,draft:made.body.draft,configuration}
}
test('findings persist, enforce scope/revisions, and resolve only after a fresh actual retest',async t=>{
 const{h,draft}=await fixture(t),path=`/v1/platform/policies/drafts/${draft.id}`
 const run=await h.call('author-1','POST',`${path}/simulate`,{body:{scenarios:[scenario('allow')]}})
 assert.equal(run.status,200,JSON.stringify(run.body))
 let findings=(await h.call('author-1','GET','/v1/platform/policy-findings')).body.rows
 let finding=findings.find(row=>row.type==='expected-decision-mismatch');assert.ok(finding)
 assert.equal((await h.call('reviewer-2','GET','/v1/platform/policy-findings')).body.rows.length,0)
 assert.equal((await h.call('reviewer-2','POST',`/v1/platform/policy-findings/${finding.id}/actions`,{body:{action:'assign',expectedRevision:finding.revision,ownerId:'author-1',dueAt:'2030-01-02'}})).status,403)
 assert.notEqual((await h.call('reviewer-1','POST',`/v1/platform/policy-findings/${finding.id}/actions`,{body:{action:'dismiss',expectedRevision:finding.revision,rationale:'A blocking result must remain open.'}})).status,200)
 const assigned=await h.call('author-1','POST',`/v1/platform/policy-findings/${finding.id}/actions`,{body:{action:'assign',expectedRevision:finding.revision,ownerId:'author-1',dueAt:'2030-01-02'}})
 assert.equal(assigned.status,200,JSON.stringify(assigned.body));const oldRevision=finding.revision;finding=assigned.body.finding
 assert.notEqual((await h.call('author-1','POST',`/v1/platform/policy-findings/${finding.id}/actions`,{body:{action:'assign',expectedRevision:oldRevision,ownerId:'author-1',dueAt:'2030-01-02'}})).status,200)
 let saved=(await h.call('author-1','GET',`${path}/scenarios`)).body.scenarioSet
 assert.equal((await h.call('author-1','POST',`${path}/scenarios`,{body:{expectedRevision:saved.revision,expectedDraftRevision:draft.revision,scenarios:[],at:'2030-01-01'}})).status,200)
 const omitted=await h.call('author-1','POST',`/v1/platform/policy-findings/${finding.id}/actions`,{body:{action:'retest',expectedRevision:finding.revision}})
 assert.equal(omitted.body.error?.code,'ASSURANCE_STALE','removing the original test is not a successful retest')
 saved=(await h.call('author-1','GET',`${path}/scenarios`)).body.scenarioSet
 assert.equal((await h.call('author-1','POST',`${path}/scenarios`,{body:{expectedRevision:saved.revision,expectedDraftRevision:draft.revision,scenarios:[scenario('require_consent')],at:'2030-01-01'}})).status,200)
 assert.equal((await h.call('author-1','GET','/v1/platform/policies/drafts')).body.drafts[0].assuranceStale,true,'case edits invalidate old assurance')
 const resolved=await h.call('author-1','POST',`/v1/platform/policy-findings/${finding.id}/actions`,{body:{action:'retest',expectedRevision:finding.revision}})
 assert.equal(resolved.status,200,JSON.stringify(resolved.body));assert.equal(resolved.body.finding.status,'resolved')
 assert.equal((await h.call('reviewer-1','GET',`${path}/scenarios`)).status,403,'raw case inputs are author-only')
 assert.equal((await h.call('reviewer-2','GET',`${path}/scenarios`)).status,403)
 assert.doesNotMatch(JSON.stringify((await h.call('reviewer-1','GET','/v1/platform/policy-findings')).body),/inputs|synthetic-author/)
 assert.ok(h.api.audit.entries().some(row=>row.event.type==='policy.finding_retest'))
})
test('comparison is a read-only report and cannot grant review/publication authority',async t=>{
 const{h,draft}=await fixture(t)
 const before=JSON.stringify([h.api.policies.history(),h.api.policies.listDrafts(),h.api.proposals.list(),h.api.audit.entries()])
 const body={draftIds:[draft.id],scenarios:[scenario('require_consent')],at:'2030-01-01'}
 const first=await h.call('author-1','POST','/v1/platform/policies/compare',{body}),second=await h.call('author-1','POST','/v1/platform/policies/compare',{body})
 assert.equal(first.status,200);assert.deepEqual(first.body,second.body)
 assert.equal((await h.call('author-1','POST','/v1/platform/policies/compare',{body:{...body,expectedRevisions:{[draft.id]:99}}})).body.error?.code,'REVISION_CONFLICT')
 assert.equal(JSON.stringify([h.api.policies.history(),h.api.policies.listDrafts(),h.api.proposals.list(),h.api.audit.entries()]),before)
 assert.equal((await h.call('reviewer-2','POST','/v1/platform/policies/compare',{body})).status,403)
 assert.equal((await h.call('author-1','POST',`/v1/platform/policies/drafts/${draft.id}/publish`,{body:{}})).status,409)
})

test('nonblocking risk acceptance persists, is independent, expires and cannot survive a changed baseline',async()=>{
 const {createMemoryStorage}=await import('@highered/demo-state')
 const {createPolicyFindings}=await import('./policy-findings.js')
 const storage=createMemoryStorage(),published=[],events=[]
 let time='2026-10-18T12:00:00Z'
 const row={id:'draft-test',revision:1,status:'draft',author:{id:'author'},policy:{id:'test-policy',version:1,metadata:{institutionId:'north',organizationIds:['north']}},simulation:{binding:{candidate:'pinned'},at:time,analysis:{findings:[{id:'warning',code:'coverage-warning',severity:'warning',blocking:false,message:'Unassessed coverage.'}]}},assuranceStale:false}
 const policies={listDrafts:()=>[structuredClone(row)],history:()=>structuredClone(published)}
 const catalog={findingScope:policy=>structuredClone(policy.metadata),can:actor=>['author','reviewer'].includes(actor.id),revision:()=> 'configured',ownerAllowed:id=>id==='author'}
 const make=()=>createPolicyFindings({storage,policies,catalog,now:()=>time,audit:(...event)=>events.push(event)})
 let findings=make();const author={kind:'person',id:'author',roles:['policy-author','policy-reviewer']},reviewer={kind:'person',id:'reviewer',roles:['policy-reviewer']}
 findings.ingest(author,row.id)
 let finding=findings.list(author).rows[0]
 const accept={action:'accept-risk',expectedRevision:finding.revision,rationale:'Independent review of bounded residual risk.',expiresAt:'2026-10-19T12:00:00Z'}
 assert.throws(()=>findings.act(author,finding.id,accept),{code:'ROLE_REQUIRED'},'mixed author/reviewer cannot accept their own risk')
 finding=findings.act(reviewer,finding.id,accept)
 assert.equal(finding.status,'accepted');assert.equal(finding.acceptance.scope.institutionId,'north')
 findings=make();assert.equal(findings.list(reviewer).rows[0].status,'accepted','durable after restart')
 time='2026-10-20T12:00:00Z';assert.equal(findings.list(reviewer).rows[0].status,'open','acceptance expires')
 published.push({id:'new-baseline',version:2});assert.equal(findings.list(reviewer).rows[0].status,'stale')
 assert.throws(()=>findings.act(reviewer,finding.id,{action:'dismiss',expectedRevision:finding.revision,rationale:'Must not dismiss stale evidence.'}),{code:'ROLE_REQUIRED'})
 storage.setItem('policy-findings-v1','corrupt');const broken=make();assert.throws(()=>broken.list(reviewer),{code:'POLICY_STORE_CORRUPT'})
 assert.ok(events.length)
})

test('real author-reviewer flow keeps source versions, independent approval and operational state separate',async t=>{
 const h=createHarness({seedPolicies:[],apiOptions:{personRoles:actor=>actor.id==='author-1'?['policy-author','policy-reviewer']:actor.roles}})
 t.after(()=>fs.rmSync(h.dir,{recursive:true,force:true}))
 const configuration={ownerId:'author-1',requirementsOwnerId:'author-1',organizations:[{id:'north',institutionId:'north',parentId:null}],assignments:[{actorId:'author-1',institutionId:'north',organizationIds:['north'],actions:['read','write','review']},...['reviewer-1','reviewer-2'].map(actorId=>({actorId,institutionId:'north',organizationIds:['north'],actions:['read','review']}))],requirements:[]}
 assert.equal((await h.call('admin-1','POST','/v1/platform/policy-catalog/configuration',{body:{configuration}})).status,200)
 const made=await h.call('author-1','POST','/v1/platform/policies/drafts',{body:{policy:policy(),changeNote:'Source-aware independently reviewed rule.'}})
 assert.equal(made.status,201);const id=made.body.draft.id,path=`/v1/platform/policies/drafts/${id}`
 assert.equal((await h.call('author-1','POST',`${path}/simulate`,{body:{scenarios:[scenario('require_consent')]}})).status,200)
 const submitted=await h.call('author-1','POST',`${path}/submit`,{body:{}});assert.equal(submitted.status,200,JSON.stringify(submitted.body))
 const self=await h.call('author-1','POST',`${path}/review`,{body:{decision:'approve',rationale:'A mixed-role author must still not self-review.'}})
 assert.equal(self.status,403);assert.equal(self.body.error.code,'SEPARATION_OF_DUTIES')
 let packet=(await h.call('reviewer-1','GET','/v1/platform/policies/drafts')).body.drafts.find(d=>d.id===id)
 assert.ok(packet.capabilities.actions.includes('review'));assert.equal(packet.policy.metadata.sources[0].id,'source')
 for(const reviewer of ['reviewer-1','reviewer-2'].slice(0,packet.requiredReviews))assert.equal((await h.call(reviewer,'POST',`${path}/review`,{body:{decision:'approve',rationale:'Independently checked sources, scope and report.'}})).status,200)
 const operational=JSON.stringify(h.api.proposals.list())
 const published=await h.call('author-1','POST',`${path}/publish`,{body:{}})
 assert.equal(published.status,200,JSON.stringify(published.body));assert.equal(JSON.stringify(h.api.proposals.list()),operational)
 assert.ok(h.api.policies.history('release')[0].publication.reviewers.every(r=>r.actorId!=='author-1'))
 const listed=(await h.call('author-1','GET','/v1/platform/policy-catalog',{query:{history:'true'}})).body.rows.find(r=>r.id==='release')
 assert.equal(listed.provenance.authorId,'author-1','the history shows who wrote the version');assert.equal(listed.provenance.reason,'Source-aware independently reviewed rule.','and why');assert.equal(listed.publication.reviewers.length,packet.requiredReviews)
})
