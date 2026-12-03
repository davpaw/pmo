import test from 'node:test'
import assert from 'node:assert/strict'

import { COLUMN_KEY_ROTATION, COLUMN_KEY_ROUTINE, COLUMN_PROTECTION_ENV_PROMPTS, columnProtectionSetupAdapter } from './column-protection-adapter.js'
import { getNextSetupPrompt } from './catalog-adapter.js'
import { answerSetupPrompt, createSetupRun, selectSetupModule, setModuleConfiguration } from './setup-run.js'

const AT = '2026-12-02T10:00:00Z'
const COLUMNS = 'vault://northstar/platform/column-keys'
const PEPPERS = 'vault://northstar/platform/hash-peppers'
const answer = (run, promptId, value) => {
  const result = answerSetupPrompt(run, { promptId, value, at: AT })
  assert.deepEqual(result.errors, [], promptId)
  return result.run
}
const fresh = () => selectSetupModule(createSetupRun({ selectedModules: ['column-protection'], createdAt: AT }), { moduleId: 'column-protection' }).run
const configured = (run) => setModuleConfiguration(run, { moduleId: 'column-protection', config: columnProtectionSetupAdapter.buildConfig(run), at: AT }).run

test('setup asks where the column keys and peppers are kept and records the references, never a key', () => {
  assert.equal(getNextSetupPrompt(fresh(), [columnProtectionSetupAdapter]).id, 'column_keys_reference')
  const run = configured(answer(answer(fresh(), 'column_keys_reference', COLUMNS), 'hash_peppers_reference', PEPPERS))
  assert.equal(getNextSetupPrompt(run, [columnProtectionSetupAdapter]), null)
  assert.deepEqual(columnProtectionSetupAdapter.validate(run), [])
  const { resources } = columnProtectionSetupAdapter.install(run)
  assert.deepEqual(resources.credentialReferences, { HIGHERED_COLUMN_KEYS: COLUMNS, HIGHERED_HASH_PEPPERS: PEPPERS })
  assert.equal(resources.startupRoutine, COLUMN_KEY_ROUTINE)
  assert.deepEqual(resources.rotationGuide, COLUMN_KEY_ROTATION)
  assert.match(resources.rotationGuide.HIGHERED_HASH_PEPPERS, /never remove a pepper/)
  assert.deepEqual(resources.envKeys, Object.keys(COLUMN_PROTECTION_ENV_PROMPTS))
  const pasted = answerSetupPrompt(fresh(), { promptId: 'column_keys_reference', value: '{"vault://x/y":"c1:AAAA"}', at: AT })
  assert.ok(pasted.errors.length)
})

test('rotating the column keys asks for confirmation that the columns were re-sealed', () => {
  let run = answer(answer(fresh(), 'column_keys_reference', COLUMNS), 'hash_peppers_reference', PEPPERS)
  run = answer(run, 'column_keys_reference', `${COLUMNS}-2027`)
  assert.deepEqual(columnProtectionSetupAdapter.getPrompts(run).map((prompt) => prompt.id), ['column_keys_resealed'])
  assert.match(columnProtectionSetupAdapter.validate(configured(run)).join(' '), /re-sealed/)
  run = configured(answer(run, 'column_keys_resealed', 'yes'))
  assert.deepEqual(columnProtectionSetupAdapter.validate(run), [])
  assert.equal(columnProtectionSetupAdapter.install(run).resources.rotation.HIGHERED_COLUMN_KEYS.rotations, 1)
  assert.deepEqual(columnProtectionSetupAdapter.detect({ env: { HIGHERED_COLUMN_KEYS: '{"secret":1}' } }).detections, { columnKeysPresent: true, hashPeppersPresent: false })
})
