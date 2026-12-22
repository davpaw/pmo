import test from 'node:test'
import assert from 'node:assert/strict'
import {toHtml} from '@highered/shared-ui'
import {renderPolicyMonitor} from './policy-monitor.js'
const body={schemaVersion:'2026-12-06.policy-assurance.v1',at:'2026-12-06',counts:{policies:1000,findings:1,conflicts:1,gaps:0},coverage:{universe:'unknown',denominator:0,reports:[]},ownerQueue:[],queues:[{policyId:'safe',version:1,title:'<img src=x>',reason:'overdue-review',ownerId:'owner'}],reminders:[{policyId:'safe',version:1,status:'failed',error:'INBOX_DELIVERY_FAILED'}],monitor:{enabled:false},unassessed:['External legal interpretation'],canReassess:true}
test('monitor renders traceable scopes and explicit unknowns safely in the selected locale',()=>{
 const page=toHtml(renderPolicyMonitor(body,{preferences:{language:'es',locale:'de-DE'}}))
 assert.match(page,/Resumen de garantías|Se desconoce/);assert.match(page,/1\.000/);assert.match(page,/&lt;img/);assert.doesNotMatch(page,/<img src=x>/);assert.match(page,/INBOX_DELIVERY_FAILED/);assert.match(page,/policy-assurance-reassess/)
 const unavailable=toHtml(renderPolicyMonitor({...body,schemaVersion:'unknown'},{preferences:{}}));assert.match(unavailable,/role="alert"/);assert.doesNotMatch(unavailable,/policy-assurance-reassess/)
})
import {studioMessages} from './studio-copy.js'
const listed={...body,policyListTotal:60,policyList:[
 {policyId:'p1',version:3,title:'<b>Grades</b>',ownerId:'registrar-1',effectiveFrom:'2026-03-01',changes:[{version:3,at:'2026-03-02T10:00:00Z',by:'author-9'},{version:2,at:'2026-02-01',by:null}]},
 {policyId:'p2',version:1,title:'Consent',ownerId:null,effectiveFrom:null,changes:[]}]}
test('connected overview lists owner, effective date and the latest two changes, with Not recorded for gaps',()=>{
 const en=toHtml(renderPolicyMonitor(listed,{preferences:{language:'en-US',locale:'en-US'}}))
 assert.match(en,/Owner: registrar-1/);assert.match(en,/In force since Mar 1, 2026/);assert.match(en,/version 3 by author-9/);assert.match(en,/Feb 1, 2026: version 2 by Not recorded/)
 assert.match(en,/Owner: Not recorded/);assert.match(en,/In force since Not recorded/);assert.match(en,/No changes are recorded/);assert.match(en,/Showing 2 policies of 60/)
 assert.match(en,/&lt;b&gt;Grades/);assert.doesNotMatch(en,/<b>Grades/)
 const es=toHtml(renderPolicyMonitor(listed,{preferences:{language:'es-US',locale:'es-US'}}))
 assert.match(es,/Responsable: registrar-1/);assert.match(es,/Vigente desde/);assert.match(es,/versión 3 por author-9/);assert.match(es,/Responsable: No registrado/);assert.match(es,/Se muestran 2 políticas de 60/)
 assert.equal((en.split('data-assurance-policies')[1].split('</section>')[0].match(/data-action="policy-workspace-open"/g)||[]).length,2)
 assert.doesNotMatch(toHtml(renderPolicyMonitor(body,{preferences:{}})),/assurance-policies/,'older servers without the list render as before')
})
test('the overview messages exist in both languages with the same keys',()=>{
 const en=studioMessages({language:'en-US'}),es=studioMessages({language:'es-US'})
 for(const key of ['ovPolicies','ovPoliciesNote','ovOwner','ovEffective','ovChangesHeading','ovChange','ovNoChanges','ovNotRecorded','ovShowing'])assert.notEqual(toHtml(es.m(key,{owner:'x',date:'d',version:1,by:'b',shown:2,total:9})),toHtml(en.m(key,{owner:'x',date:'d',version:1,by:'b',shown:2,total:9})),key)
})
