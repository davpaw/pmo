import test from 'node:test'
import assert from 'node:assert/strict'

import { AUDIT_ENV_PROMPTS, AUDIT_KEY_ROUTINE, AUDIT_ROTATION, auditKeySetupAdapter } from './audit-adapter.js'
import { getNextSetupPrompt } from './catalog-adapter.js'
import { answerSetupPrompt, assessSetupReadiness, createSetupRun, installSetupModules, selectSetupModule, setModuleConfiguration } from './setup-run.js'

const AT = '2026-11-04T10:00:00Z'
const REFERENCE = 'vault://northstar/platform/audit-signing-key'
const answer = (run, promptId, value) => {
  const result = answerSetupPrompt(run, { promptId, value, at: AT })
  assert.deepEqual(result.errors, [], promptId)
  return result.run
}
const fresh = () => selectSetupModule(createSetupRun({ selectedModules: ['audit-signing'], createdAt: AT }), { moduleId: 'audit-signing' }).run
const answered = (reference = REFERENCE) => answer(fresh(), 'audit_signing_key_reference', reference)

test('only the key reference is asked for, and once it is answered nothing more is', () => {
  const run = fresh()
  assert.equal(getNextSetupPrompt(run, [auditKeySetupAdapter]).id, 'audit_signing_key_reference')
  assert.equal(getNextSetupPrompt(answered(), [auditKeySetupAdapter]), null)
})

test('installing records the reference, how the key is replaced and that it is required outside local mode, never a key', () => {
  const run = setModuleConfiguration(answered(), { moduleId: 'audit-signing', config: auditKeySetupAdapter.buildConfig(answered()), at: AT }).run
  assert.deepEqual(auditKeySetupAdapter.validate(run), [])
  const { resources } = auditKeySetupAdapter.install(run)
  assert.deepEqual(resources.credentialReferences, { PLATFORM_AUDIT_HMAC_KEY: REFERENCE })
  assert.deepEqual(resources.rotationGuide, AUDIT_ROTATION)
  assert.match(resources.rotationGuide.PLATFORM_AUDIT_HMAC_KEY, /keep the old key/)
  assert.equal(resources.requiredOutsideLocalMode, true)
  assert.equal(resources.startupRoutine, AUDIT_KEY_ROUTINE)
  assert.match(resources.startupRoutine, /refuses to start without PLATFORM_AUDIT_HMAC_KEY/)
  assert.equal(resources.sessionLimitsRecordedBy, 'sign-in', 'the idle timeout is recorded by sign-in, not repeated here')
  assert.deepEqual(resources.envKeys, Object.keys(AUDIT_ENV_PROMPTS))
  assert.deepEqual(Object.keys(resources.rotation), ['PLATFORM_AUDIT_HMAC_KEY'])
})

test('the module goes through readiness and installation like the others', () => {
  const configured = setModuleConfiguration(answered(), { moduleId: 'audit-signing', config: auditKeySetupAdapter.buildConfig(answered()), at: AT }).run
  const ready = assessSetupReadiness(configured, { adapters: [auditKeySetupAdapter], at: AT }).run
  const installed = installSetupModules(ready, { adapters: [auditKeySetupAdapter], at: AT })
  assert.equal(installed.run.moduleInstallations['audit-signing'].resources.credentialReferences.PLATFORM_AUDIT_HMAC_KEY, REFERENCE)
})

test('a raw key is refused and never echoed', () => {
  const raw = 'f3a9c1d5e7b24680a1b2c3d4e5f60718293a4b5c6d7e8f90'
  const result = answerSetupPrompt(fresh(), { promptId: 'audit_signing_key_reference', value: raw, at: AT })
  assert.equal(result.run, null)
  assert.equal(JSON.stringify(result).includes(raw), false)
  const plain = answerSetupPrompt(fresh(), { promptId: 'audit_signing_key_reference', value: 'not-a-reference', at: AT })
  assert.equal(plain.run, null)
})

test('replacing the reference is dated, and the old key must be confirmed revoked before the module is ready', () => {
  let run = answered()
  run = answer(run, 'audit_signing_key_reference', 'vault://northstar/platform/audit-signing-key-2')
  assert.equal(auditKeySetupAdapter.getPrompts(run)[0].id, 'audit_signing_key_reference_revoked')
  assert.match(auditKeySetupAdapter.validate(run).join(' '), /previous audit signing key must be revoked/)
  run = answer(run, 'audit_signing_key_reference_revoked', 'yes')
  assert.deepEqual(auditKeySetupAdapter.validate(run), [])
  assert.equal(auditKeySetupAdapter.install(run).resources.rotation.PLATFORM_AUDIT_HMAC_KEY.rotations, 1)
})

test('detection reports only whether the key is set, never its value', () => {
  const secret = 'k'.repeat(40)
  const present = auditKeySetupAdapter.detect({ env: { PLATFORM_AUDIT_HMAC_KEY: secret } })
  assert.deepEqual(present.detections, { auditKeyPresent: true })
  assert.deepEqual(present.suggestions, [])
  const absent = auditKeySetupAdapter.detect({ env: {} })
  assert.deepEqual(absent.detections, { auditKeyPresent: false })
  assert.equal(JSON.stringify([present, absent]).includes(secret), false)
})
