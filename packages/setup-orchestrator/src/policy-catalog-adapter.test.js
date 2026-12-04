import test from 'node:test'
import assert from 'node:assert/strict'
import { policyCatalogSetupAdapter as adapter } from './policy-catalog-adapter.js'

test('policy inventory setup requires named stewardship and reviewed organizational responsibility', () => {
  assert.ok(adapter.validate({}).length)
  const run = { answers: { policy_catalog_owner: 'policy-owner', policy_requirements_owner: 'compliance-owner', policy_catalog_scope_review: 'confirmed' } }
  assert.deepEqual(adapter.validate(run), [])
  assert.deepEqual(adapter.getPrompts(run), [])
  const result = adapter.install(run).resources
  assert.equal(result.coverage, 'unknown_until_approved_requirements')
  assert.deepEqual(result.credentialReferences, {})
  assert.match(result.instructions, /rotation/)
  assert.ok(adapter.validate({ answers: { ...run.answers, policy_catalog_owner: 'invalid identifier' } }).length)
})
