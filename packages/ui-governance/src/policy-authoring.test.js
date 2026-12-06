import {POLICY_FINDING_VERSION} from '../../../src/contracts/policy-assurance.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {toHtml} from '@highered/shared-ui'
import {renderPolicyDrafts,renderPolicyReport,renderPolicyFindings,policyAuthoringBindings} from './policy-authoring.js'
const state={route:'policy-review',actor:{id:'reviewer'},preferences:{language:'en',locale:'de-DE',timeZone:'UTC'},viewState:{editDraftId:'d'}}
const draft={id:'d',revision:2,status:'in_review',author:{id:'author'},policy:{id:'p',title:'Policy <script>',version:2,metadata:{sources:[]}},requiredReviews:2,reviews:[],assuranceStale:false,capabilities:{write:false,actions:['review']}}
test('independent review packet shows source/scope and comparison evidence but no author or publication controls',()=>{
 const page=toHtml(renderPolicyDrafts({drafts:[draft]},state))
 assert.match(page,/Independent review packet|Previous published version|Candidate version/)
 assert.match(page,/data-form="policy-independent-review"/)
 assert.doesNotMatch(page,/data-form="policy-source-editor"|data-operation="publish"|<script>/)
 const stale=toHtml(renderPolicyDrafts({drafts:[{...draft,assuranceStale:true,capabilities:{actions:[]}}]},state))
 assert.doesNotMatch(stale,/data-form="policy-independent-review"/)
})
test('reports retain unknown coverage, bounds, independent decision dimensions and safe traces',()=>{
 const report={id:'pinned',mode:'prospective-effective-dates',pins:{at:'2030-01-01'},coverage:{status:'unknown'},bounds:{resultsTruncated:true},unassessed:['External obligations'],results:[{id:'case',at:'2030-01-01',scope:{organizationId:'north'},before:{requiredConsents:[]},after:{requiredConsents:['records'],approverRoles:['registrar']},changes:{dimensions:{requiredConsents:'changed',approverRoles:'changed'}},trace:[{explanation:'<img onerror=bad>'}]}]}
 const page=toHtml(renderPolicyReport(report,state));assert.match(page,/unknown|results Truncated|registrar|records/);assert.doesNotMatch(page,/<img/)
 assert.match(toHtml(renderPolicyFindings({schemaVersion:POLICY_FINDING_VERSION,rows:[],at:'2030-01-01',coverage:'unassessed'},state)),/does not establish that there are no issues/)
})
test('opening a review packet preserves review context rather than hiding the draft as another author’s work',()=>{
 const routes=[],store={getState:()=>state,setViewState:()=>({ok:true}),navigate:route=>routes.push(route)}
 policyAuthoringBindings.click['policy-edit-draft'](store,{dataset:{id:'d'}})
 assert.deepEqual(routes,['policy-review'])
})
