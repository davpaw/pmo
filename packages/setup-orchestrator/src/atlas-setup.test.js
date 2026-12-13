import test from 'node:test'
import assert from 'node:assert/strict'
import { atlasAccessSetupAdapter as adapter } from './atlas-setup.js'
import { createSetupRun, answerSetupPrompt } from './setup-run.js'
test('Atlas setup refuses missing authority and raw credentials; rotation requires revocation', () => {
  assert.ok(answerSetupPrompt(createSetupRun(), { promptId: 'atlas_admin_key_reference', value: 'Bearer ' + 'x'.repeat(40) }).errors.length)
  let run = createSetupRun({ selectedModules: ['atlas-access'] })
  assert.ok(adapter.install(run).errors.length)
  run = answerSetupPrompt(run, { promptId: 'atlas_admin_key_reference', value: 'vault://college/atlas/admin' }).run
  for (const key of ['authorityVerified', 'adminRoleVerified', 'sessionSigningVerified', 'policyVerified', 'transportVerified', 'rotationVerified']) run = answerSetupPrompt(run, { promptId: `atlas_${key}`, value: 'confirmed' }).run
  assert.deepEqual(adapter.validate(run), [])
  assert.equal(adapter.install(run).resources.connectionState, 'configured_not_activated')
  run = answerSetupPrompt(run, { promptId: 'atlas_admin_key_reference', value: 'vault://college/atlas/replacement' }).run
  assert.ok(adapter.validate(run).length)
  assert.ok(adapter.getPrompts(run).some(prompt => prompt.id === 'atlas_admin_key_reference_revoked'))
})
