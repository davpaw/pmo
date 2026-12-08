import test from 'node:test'
import assert from 'node:assert/strict'
import {ACCESS_POLICY_VERSION,accessPolicyErrors} from './access-policy.js'
export const exampleAccessPolicy=()=>({schemaVersion:ACCESS_POLICY_VERSION,id:'institution-access',version:1,title:'Explicit institution access',effectiveFrom:'2026-01-01',effectiveUntil:null,rules:[{id:'operations-health',effect:'allow',principals:{roles:['operations-manager'],actors:[]},scope:{workspaces:['operations'],workUnits:[]},operations:['read'],subjects:{mode:'self'}}]})
test('access contract requires explicit bounded selectors and preserves fail-closed semantics',()=>{
 const policy=exampleAccessPolicy();assert.deepEqual(accessPolicyErrors(policy),[])
 for(const value of [{...policy,schemaVersion:'other'},{...policy,effectiveUntil:'2025-01-01'},{...policy,credential:'forbidden'},{...policy,rules:[{...policy.rules[0],scope:{workspaces:[],workUnits:[]}}]},{...policy,rules:[{...policy.rules[0],operations:['admin']}]}])assert.ok(accessPolicyErrors(value).length)
})
