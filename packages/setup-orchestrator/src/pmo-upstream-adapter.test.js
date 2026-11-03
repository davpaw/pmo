import test from 'node:test'
import assert from 'node:assert/strict'
import { pmoUpstreamSetupAdapter as adapter } from './pmo-upstream-adapter.js'
import { createSetupRun, answerSetupPrompt } from './setup-run.js'
test('PMO setup uses existing authentication and does not claim remote verification',()=>{
 const run={answers:{pmo_upstream_revision:'a'.repeat(40),pmo_upstream_auth:'gh'}}
 assert.deepEqual(adapter.getPrompts(run),[]);assert.deepEqual(adapter.validate(run),[])
 const installed=adapter.install(run).resources
 assert.equal(installed.repository,'davpaw/pmo');assert.equal(installed.connectionState,'configured_not_verified');assert.deepEqual(installed.credentialReferences,{})
 assert.match(installed.rotationInstructions,/revoke/)
 assert.ok(adapter.validate({answers:{...run.answers,pmo_upstream_revision:'main'}}).length)
})
test('PMO vault token rotation requires revocation and never accepts raw credentials',()=>{
 let run=createSetupRun({selectedModules:['pmo-upstream']})
 for(const [promptId,value] of Object.entries({pmo_upstream_revision:'b'.repeat(40),pmo_upstream_auth:'vault',pmo_upstream_token_reference:'vault://institution/pmo/token'})) run=answerSetupPrompt(run,{promptId,value}).run
 assert.deepEqual(adapter.validate(run),[])
 run=answerSetupPrompt(run,{promptId:'pmo_upstream_token_reference',value:'vault://institution/pmo/replacement'}).run
 assert.match(adapter.validate(run).join(),/revoked/)
 run=answerSetupPrompt(run,{promptId:'pmo_upstream_token_reference_revoked',value:'yes'}).run
 assert.deepEqual(adapter.validate(run),[])
 assert.equal(answerSetupPrompt(run,{promptId:'pmo_upstream_token_reference',value:'not-a-vault-reference'}).run,null)
})
