import test from 'node:test'
import assert from 'node:assert/strict'

import { REPORTS_MODEL_TIER_KEYS, REPORTS_ROTATION, reportsSetupAdapter } from './reports-adapter.js'
import { getNextSetupPrompt } from './catalog-adapter.js'
import { answerSetupPrompt, createSetupRun, selectSetupModule, setModuleConfiguration } from './setup-run.js'

const AT = '2026-11-05T10:00:00Z'
const ANSWERS = { reports_seal_key_reference: 'vault://northstar/reports/seal-key' }
const answer = (run, promptId, value) => {
  const result = answerSetupPrompt(run, { promptId, value, at: AT })
  assert.deepEqual(result.errors, [], promptId)
  return result.run
}
const fresh = () => selectSetupModule(createSetupRun({ selectedModules: ['reports-library'], createdAt: AT }), { moduleId: 'reports-library' }).run
const answered = () => Object.entries(ANSWERS).reduce((run, [id, value]) => answer(run, id, value), fresh())

test('the seal key reference is asked for', () => {
  let run = fresh()
  const asked = []
  for (let prompt = getNextSetupPrompt(run, [reportsSetupAdapter]); prompt; prompt = getNextSetupPrompt(run, [reportsSetupAdapter])) {
    asked.push(prompt.id)
    run = answer(run, prompt.id, ANSWERS[prompt.id])
  }
  assert.deepEqual(asked, ['reports_seal_key_reference'])
})

test('installing records a reference, the tier names and how the key is replaced, never a key', () => {
  const run = setModuleConfiguration(answered(), { moduleId: 'reports-library', config: reportsSetupAdapter.buildConfig(answered()), at: AT }).run
  assert.deepEqual(reportsSetupAdapter.validate(run), [])
  const { resources } = reportsSetupAdapter.install(run)
  assert.deepEqual(resources.credentialReferences, { HIGHERED_REPORTS_SEAL_KEY: ANSWERS.reports_seal_key_reference })
  assert.deepEqual(resources.rotationGuide, REPORTS_ROTATION)
  assert.deepEqual(resources.envKeys, ['HIGHERED_REPORTS_SEAL_KEY', ...REPORTS_MODEL_TIER_KEYS])
  assert.equal(REPORTS_MODEL_TIER_KEYS.length, 6)
  assert.match(resources.keeping, /stops the server rather than starting empty/)
})

test('a raw key is refused and never echoed; detection names keys without reading values', () => {
  const raw = 'f3a9c1d5e7b24680a1b2c3d4e5f60718293a4b5c6d7e8f90'
  const result = answerSetupPrompt(fresh(), { promptId: 'reports_seal_key_reference', value: raw, at: AT })
  assert.equal(result.run, null)
  assert.equal(JSON.stringify(result).includes(raw), false)
  const found = reportsSetupAdapter.detect({ env: { HIGHERED_REPORTS_SEAL_KEY: raw, HIGHERED_AI_PRIMARY_MODEL_FAST: 'small' } })
  assert.deepEqual(found.detections.reportsEnvKeysPresent, ['HIGHERED_REPORTS_SEAL_KEY', 'HIGHERED_AI_PRIMARY_MODEL_FAST'])
  assert.equal(JSON.stringify(found).includes(raw), false)
})
