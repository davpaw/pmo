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
