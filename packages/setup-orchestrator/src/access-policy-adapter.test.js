import test from 'node:test'
import assert from 'node:assert/strict'
import {accessPolicySetupAdapter as adapter} from './access-policy-adapter.js'
import {ACCESS_POLICY_VERSION} from '../../../src/contracts/access-policy.js'
test('access setup exports only an unapproved proposal and requires identity migration and independent review',()=>{
 assert.ok(adapter.validate({}).length)
 const proposal={schemaVersion:ACCESS_POLICY_VERSION,id:'institution-access',version:1,title:'Institution access proposal',effectiveFrom:'2026-12-07',effectiveUntil:null,rules:[]},answers={access_policy_json:JSON.stringify(proposal),access_policy_identity_review:'confirmed',access_policy_independent_review:'confirmed'}
 assert.deepEqual(adapter.validate({answers}),[]);const resources=adapter.install({answers}).resources
 assert.equal(resources.connectionState,'configured_not_activated');assert.deepEqual(resources.proposal,proposal);assert.deepEqual(resources.credentialReferences,{})
 assert.match(resources.instructions,/revoke|revocation/);assert.match(resources.instructions,/rotation/)
 assert.ok(adapter.validate({answers:{...answers,access_policy_json:JSON.stringify({...proposal,token:'forbidden'})}}).length)
})
