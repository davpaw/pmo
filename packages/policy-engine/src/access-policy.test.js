import test from 'node:test'
import assert from 'node:assert/strict'
import {evaluateAccessPolicy} from './access-policy.js'
import {ACCESS_POLICY_VERSION} from '../../../src/contracts/access-policy.js'
const rule=(id,effect,roles,subjects={mode:'any'})=>({id,effect,principals:{roles,actors:[]},scope:{workspaces:['operations'],workUnits:[]},operations:['read'],subjects})
const policy={schemaVersion:ACCESS_POLICY_VERSION,id:'institution-access',version:1,title:'Explicit access',effectiveFrom:'2026-01-01',effectiveUntil:'2027-01-01',rules:[rule('grant','allow',['operations-manager']),rule('deny','deny',['student'])]}
const input={policy,actor:{id:'operator',kind:'person',roles:['operations-manager']},unit:{id:'highered.operations.facility-status',workspaceId:'operations'},operation:'read',at:'2026-12-07',subject:'operator'}
test('published access is time-bound and explicit deny wins across mixed roles',()=>{
 assert.equal(evaluateAccessPolicy(input).allowed,true)
 assert.equal(evaluateAccessPolicy({...input,policy:null}).code,'ACCESS_POLICY_MISSING')
 assert.equal(evaluateAccessPolicy({...input,at:'2027-01-01'}).allowed,false)
 assert.equal(evaluateAccessPolicy({...input,operation:'approve'}).allowed,false)
 assert.equal(evaluateAccessPolicy({...input,actor:{...input.actor,roles:['operations-manager','student']}}).allowed,false)
 assert.equal(evaluateAccessPolicy({...input,actor:{...input.actor,kind:'agent'}}).allowed,false)
})
test('subject/context and authenticated identity cutoffs fail closed without pooling unrelated role authority',()=>{
 const policyFor=subjects=>({...policy,rules:[rule('grant','allow',['operations-manager'],subjects)]})
 assert.equal(evaluateAccessPolicy({...input,policy:policyFor({mode:'assigned'}),subject:'student',assigned:false,purpose:true}).allowed,false)
 assert.equal(evaluateAccessPolicy({...input,policy:policyFor({mode:'assigned'}),subject:'student',assigned:true,purpose:true}).allowed,true)
 const dated={...policy,rules:[{...policy.rules[0],identityNotBefore:'2026-12-01'}]}
 for(const issuedAt of [undefined,'2026-01-01'])assert.equal(evaluateAccessPolicy({...input,policy:dated,issuedAt}).allowed,false)
 assert.equal(evaluateAccessPolicy({...input,policy:dated,issuedAt:'2026-12-07'}).allowed,true)
})
