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
