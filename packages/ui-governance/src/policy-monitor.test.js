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
