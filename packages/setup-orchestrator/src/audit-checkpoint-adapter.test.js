import test from 'node:test'
import assert from 'node:assert/strict'

import {
  AUDIT_CHECKPOINT_ENV, AUDIT_CHECKPOINT_PROMPTS, AUDIT_CHECKPOINT_RECOVERY, AUDIT_CHECKPOINT_ROUTINE, auditCheckpointSetupAdapter,
} from './audit-checkpoint-adapter.js'
import { getNextSetupPrompt } from './catalog-adapter.js'
import { answerSetupPrompt, assessSetupReadiness, createSetupRun, installSetupModules, selectSetupModule, setModuleConfiguration } from './setup-run.js'

const AT = '2026-11-05T10:00:00Z'
const LOCATION = '/mnt/audit-anchor/northstar/audit-checkpoints.jsonl'
const REWRITER = 'Platform operations, with a second person approving'
const answer = (run, promptId, value) => {
  const result = answerSetupPrompt(run, { promptId, value, at: AT })
  assert.deepEqual(result.errors, [], promptId)
  return result.run
}
const fresh = () => selectSetupModule(createSetupRun({ selectedModules: ['audit-checkpoint'], createdAt: AT }), { moduleId: 'audit-checkpoint' }).run
const answered = (location = LOCATION, rewriter = REWRITER) => answer(answer(fresh(), AUDIT_CHECKPOINT_PROMPTS.location, location), AUDIT_CHECKPOINT_PROMPTS.rewriter, rewriter)
const configured = (run) => setModuleConfiguration(run, { moduleId: 'audit-checkpoint', config: auditCheckpointSetupAdapter.buildConfig(run), at: AT }).run

test('the location and who may rewrite it are asked for, and once both are answered nothing more is', () => {
  const run = fresh()
  assert.equal(getNextSetupPrompt(run, [auditCheckpointSetupAdapter]).id, 'audit_checkpoint_location')
  const withLocation = answer(run, AUDIT_CHECKPOINT_PROMPTS.location, LOCATION)
  assert.equal(getNextSetupPrompt(withLocation, [auditCheckpointSetupAdapter]).id, 'audit_checkpoint_rewriter')
  assert.equal(getNextSetupPrompt(answered(), [auditCheckpointSetupAdapter]), null)
})

test('installing records the location, who may rewrite it, the recovery step and that it is required outside local mode', () => {
  const run = configured(answered())
  assert.deepEqual(auditCheckpointSetupAdapter.validate(run), [])
  const { resources } = auditCheckpointSetupAdapter.install(run)
  assert.equal(resources.location, LOCATION)
  assert.equal(resources.mayRewrite, REWRITER)
  assert.equal(resources.recovery, AUDIT_CHECKPOINT_RECOVERY)
  assert.match(resources.recovery, /Restore the audit ledger from a backup that still contains the checkpointed entry/)
  assert.match(resources.recovery, /moves the checkpoint file aside/)
  assert.equal(resources.requiredOutsideLocalMode, true)
  assert.equal(resources.startupRoutine, AUDIT_CHECKPOINT_ROUTINE)
  assert.match(resources.startupRoutine, /refuses to start without PLATFORM_AUDIT_CHECKPOINT_FILE/)
  assert.deepEqual(resources.envKeys, ['PLATFORM_AUDIT_CHECKPOINT_FILE'])
  assert.deepEqual(Object.keys(AUDIT_CHECKPOINT_ENV), resources.envKeys)
  assert.equal('credentialReferences' in resources, false, 'a location is not a secret, so no vault reference')
})

test('the module goes through readiness and installation like the others', () => {
  const ready = assessSetupReadiness(configured(answered()), { adapters: [auditCheckpointSetupAdapter], at: AT }).run
  const installed = installSetupModules(ready, { adapters: [auditCheckpointSetupAdapter], at: AT })
  assert.equal(installed.run.moduleInstallations['audit-checkpoint'].resources.location, LOCATION)
})

test('a relative location is refused, and so is a missing person or role who may rewrite it', () => {
  const relative = configured(answered('anchor/checkpoints.jsonl'))
  assert.match(auditCheckpointSetupAdapter.validate(relative).join(' '), /must be an absolute path/)
  assert.deepEqual(auditCheckpointSetupAdapter.install(relative).errors, auditCheckpointSetupAdapter.validate(relative))
  assert.deepEqual(auditCheckpointSetupAdapter.validate(configured(answered('C:\\anchor\\checkpoints.jsonl'))), [], 'a drive path is absolute')
  const noOne = configured(answer(fresh(), AUDIT_CHECKPOINT_PROMPTS.location, LOCATION))
  assert.match(auditCheckpointSetupAdapter.validate(noOne).join(' '), /who may rewrite or truncate/)
})

test('detection reports only whether the setting is present, never its value', () => {
  const present = auditCheckpointSetupAdapter.detect({ env: { PLATFORM_AUDIT_CHECKPOINT_FILE: LOCATION } })
  assert.deepEqual(present.detections, { auditCheckpointPresent: true })
  assert.deepEqual(present.suggestions, [])
  const absent = auditCheckpointSetupAdapter.detect({ env: {} })
  assert.deepEqual(absent.detections, { auditCheckpointPresent: false })
  assert.match(absent.suggestions[0], /will not start in production without it/)
  assert.equal(JSON.stringify([present, absent]).includes(LOCATION), false)
})
