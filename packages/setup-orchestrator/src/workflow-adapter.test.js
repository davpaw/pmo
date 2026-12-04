import test from 'node:test'
import assert from 'node:assert/strict'
import { workflowSetupAdapter as adapter } from './workflow-adapter.js'
test('workflow setup requires operator verification of existing storage and independent identity boundaries without collecting secrets', () => {
  assert.equal(adapter.install({}).errors.length, 2)
  const answers = { workflow_storage_confirmed: 'confirmed', workflow_identity_confirmed: 'confirmed' }
  assert.deepEqual(adapter.getPrompts({ answers }), [])
  const installed = adapter.install({ answers }).resources
  assert.deepEqual(installed.envKeys, [])
  assert.deepEqual(installed.credentialReferences, {})
  assert.equal(installed.policy.independentReview, true)
  assert.match(installed.instructions, /do not execute/)
  assert.match(installed.instructions, /rotation/)
  assert.equal(adapter.validate({ moduleConfig: { workflow: { storageConfirmed: 'true', identityConfirmed: true } } }).length, 1)
})
