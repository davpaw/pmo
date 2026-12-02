import test from 'node:test'
import assert from 'node:assert/strict'

import { RECORD_ENCRYPTION_ENV_PROMPTS, RECORD_KEY_LOSS, RECORD_KEY_ROTATION, RECORD_KEY_ROUTINE, recordEncryptionSetupAdapter } from './record-encryption-adapter.js'
import { getNextSetupPrompt } from './catalog-adapter.js'
import { answerSetupPrompt, createSetupRun, selectSetupModule, setModuleConfiguration } from './setup-run.js'

const AT = '2026-12-02T10:00:00Z'
const REFERENCE = 'vault://northstar/platform/record-key'
const answer = (run, promptId, value) => {
  const result = answerSetupPrompt(run, { promptId, value, at: AT })
  assert.deepEqual(result.errors, [], promptId)
  return result.run
}
const fresh = () => selectSetupModule(createSetupRun({ selectedModules: ['record-encryption'], createdAt: AT }), { moduleId: 'record-encryption' }).run
const configured = (run) => setModuleConfiguration(run, { moduleId: 'record-encryption', config: recordEncryptionSetupAdapter.buildConfig(run), at: AT }).run

test('only the record key reference is asked for at first, and setup records the reference, never a key', () => {
  assert.equal(getNextSetupPrompt(fresh(), [recordEncryptionSetupAdapter]).id, 'record_key_reference')
  const run = configured(answer(fresh(), 'record_key_reference', REFERENCE))
  assert.equal(getNextSetupPrompt(run, [recordEncryptionSetupAdapter]), null)
  assert.deepEqual(recordEncryptionSetupAdapter.validate(run), [])
  const { resources } = recordEncryptionSetupAdapter.install(run)
  assert.deepEqual(resources.credentialReferences, { HIGHERED_RECORD_KEY: REFERENCE })
  assert.equal(resources.requiredOutsideLocalMode, true)
  assert.equal(resources.startupRoutine, RECORD_KEY_ROUTINE)
  assert.equal(resources.lostKey, RECORD_KEY_LOSS)
  assert.deepEqual(resources.rotationGuide, RECORD_KEY_ROTATION)
  assert.match(resources.rotationGuide.HIGHERED_RECORD_KEY, /re-seals every record/)
  assert.match(resources.rotationGuide.HIGHERED_RECORD_KEY, /never deleted, for as long as any backup/)
  assert.deepEqual(resources.envKeys, Object.keys(RECORD_ENCRYPTION_ENV_PROMPTS))
})

test('a key pasted instead of a reference is refused', () => {
  const pasted = `k1:${Buffer.alloc(32, 7).toString('base64')}`
  const result = answerSetupPrompt(fresh(), { promptId: 'record_key_reference', value: pasted, at: AT })
  assert.match(result.errors.join(' '), /vault:\/\/ reference; never enter the credential itself/)
  assert.ok(!JSON.stringify(result.run ?? {}).includes(pasted.slice(3)))
  // And a run configured with anything but a reference does not validate.
  assert.deepEqual(recordEncryptionSetupAdapter.validate({ answers: {}, moduleConfig: { 'record-encryption': { keyReference: 'env:HIGHERED_RECORD_KEY' } } }), ['Record encryption key must be a vault reference'])
})

test('a rotation asks for the retired keys and for confirmation that every record was re-sealed; the old key is retired, not revoked', () => {
  let run = answer(fresh(), 'record_key_reference', REFERENCE)
  run = answer(run, 'record_key_reference', `${REFERENCE}-2027`)
  assert.equal(run.credentialRotations.record_key_reference.rotations, 1)
  assert.deepEqual(recordEncryptionSetupAdapter.getPrompts(run).map((prompt) => prompt.id), ['record_retired_keys_reference', 'record_key_resealed'])
  assert.ok(!recordEncryptionSetupAdapter.getPrompts(run).some((prompt) => /revoked/.test(prompt.id)))
  assert.deepEqual(recordEncryptionSetupAdapter.validate(configured(run)).length, 2)
  run = answer(run, 'record_retired_keys_reference', 'vault://northstar/platform/record-keys-retired')
  run = answer(run, 'record_key_resealed', 'no')
  assert.match(recordEncryptionSetupAdapter.validate(configured(run)).join(' '), /re-sealed/)
  run = answer(run, 'record_key_resealed', 'yes')
  run = configured(run)
  assert.deepEqual(recordEncryptionSetupAdapter.validate(run), [])
  const { resources } = recordEncryptionSetupAdapter.install(run)
  assert.deepEqual(resources.credentialReferences, { HIGHERED_RECORD_KEY: `${REFERENCE}-2027`, HIGHERED_RECORD_KEYS_RETIRED: 'vault://northstar/platform/record-keys-retired' })
  assert.equal(resources.rotation.HIGHERED_RECORD_KEY.rotations, 1)
})

test('detect reports by name only', () => {
  const found = recordEncryptionSetupAdapter.detect({ env: { HIGHERED_RECORD_KEY: 'k1:secret-value' } })
  assert.deepEqual(found.detections, { recordKeyPresent: true, retiredRecordKeysPresent: false })
  assert.ok(!JSON.stringify(found).includes('secret-value'))
  assert.match(recordEncryptionSetupAdapter.detect({ env: {} }).suggestions[0], /will not start in production/)
})
