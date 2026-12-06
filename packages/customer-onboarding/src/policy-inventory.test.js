import test from 'node:test'
import assert from 'node:assert/strict'
import { policyInventoryExample } from './policy-inventory.js'
import { validatePolicyRequirement } from '../../../src/contracts/policy.js'

test('synthetic requirement examples cannot be mistaken for approved institution coverage', () => {
  const example = policyInventoryExample()
  assert.equal(example.synthetic, true)
  assert.equal(example.coverage, 'unknown')
  assert.deepEqual(example.configuration.assignments, [])
  assert.deepEqual(example.configuration.requirements, [])
  assert.ok(validatePolicyRequirement(example.proposedRequirement).length)
  example.configuration.organizations.length = 0
  assert.equal(policyInventoryExample().configuration.organizations.length, 2)
})

test('synthetic reminder example is disabled and never supplies recipient authority or credentials',()=>{
 const example=policyInventoryExample()
 assert.equal(example.assuranceExample.enabled,false);assert.equal(example.assuranceExample.destination,'policy-workspace-inbox');assert.equal(example.assuranceExample.evidenceRetention,'retain-audit-history');assert.deepEqual(example.configuration.assignments,[])
})
