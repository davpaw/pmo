import test from 'node:test'
import assert from 'node:assert/strict'
import { atlasAccessActivationErrors, ATLAS_ACCESS_ACTIVATION } from './atlas-access-setup.js'
test('Atlas activation requires a reference and every independently verified prerequisite', () => {
  assert.equal(atlasAccessActivationErrors({}).length, 7)
  const config = { credentialReference: 'vault://college/atlas/admin', authorityVerified: true, adminRoleVerified: true, sessionSigningVerified: true, policyVerified: true, transportVerified: true, rotationVerified: true }
  assert.deepEqual(atlasAccessActivationErrors(config), [])
  assert.ok(atlasAccessActivationErrors({ ...config, authorityVerified: false }).length)
  assert.match(ATLAS_ACCESS_ACTIVATION.rotation, /existing Atlas cookie/)
})
