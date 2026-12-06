import test from 'node:test'
import assert from 'node:assert/strict'
import {policyFindingActionErrors} from './policy-assurance.js'
test('finding acceptance is independent, bounded and never waives a blocking finding',()=>{
 const input={action:'accept-risk',expectedRevision:1,rationale:'Reviewed the bounded residual risk.',expiresAt:'2026-12-10'},options={at:'2026-12-05'}
 assert.deepEqual(policyFindingActionErrors(input,options),[])
 assert.ok(policyFindingActionErrors(input,{...options,blocking:true}).length)
 assert.ok(policyFindingActionErrors({...input,expiresAt:'2026-12-01'},options).length)
 assert.ok(policyFindingActionErrors({...input,expiresAt:'2028-01-01'},options).length)
 assert.ok(policyFindingActionErrors({...input,expectedRevision:0},options).length)
 assert.ok(policyFindingActionErrors({...input,rationale:'ok'},options).length)
})
