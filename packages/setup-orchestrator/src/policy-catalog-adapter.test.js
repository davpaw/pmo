import test from 'node:test'
import assert from 'node:assert/strict'
import { policyCatalogSetupAdapter as adapter } from './policy-catalog-adapter.js'

test('policy inventory setup requires named stewardship and reviewed organizational responsibility', () => {
  assert.ok(adapter.validate({}).length)
  const run = { answers: { policy_catalog_owner: 'policy-owner', policy_requirements_owner: 'compliance-owner', policy_catalog_scope_review: 'confirmed', policy_assurance_mode:'disabled' } }
  assert.deepEqual(adapter.validate(run), [])
  assert.deepEqual(adapter.getPrompts(run), [])
  const result = adapter.install(run).resources
  assert.equal(result.coverage, 'unknown_until_approved_requirements')
  assert.deepEqual(result.credentialReferences, {})
  assert.match(result.instructions, /rotation/)
  assert.ok(adapter.validate({ answers: { ...run.answers, policy_catalog_owner: 'invalid identifier' } }).length)
})

test('assurance setup exports a bounded inbox schedule for separate administrator approval',()=>{
 const assurance={enabled:true,timezone:'Europe/London',hour:9,leadDays:14,repeatDays:7,reminderRetentionDays:90,evidenceRetention:'retain-audit-history',destination:'policy-workspace-inbox',routes:[{organizationId:'campus',recipientIds:['reviewer']}]}
 const answers={policy_catalog_owner:'owner',policy_requirements_owner:'requirements-owner',policy_catalog_scope_review:'confirmed',policy_assurance_mode:'configure',policy_assurance_json:JSON.stringify(assurance)}
 const result=adapter.install({answers}).resources
 assert.deepEqual(result.assurance,assurance);assert.equal(result.assuranceConfigurationRoute,'/v1/platform/policy-assurance/configuration');assert.equal(result.assuranceActivation,'requires_authenticated_administrator_configuration');assert.deepEqual(result.credentialReferences,{})
 assert.ok(adapter.validate({answers:{...answers,policy_assurance_json:JSON.stringify({...assurance,token:'forbidden'})}}).length)
 const disabled=adapter.install({answers:{...answers,policy_assurance_mode:'disabled'}}).resources
 assert.equal(disabled.assurance.enabled,false);assert.deepEqual(disabled.assurance.routes,[])
})
