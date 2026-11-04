import test from 'node:test'
import assert from 'node:assert/strict'
import { CAMPUS_CONNECTIONS } from '../../../src/contracts/campus-connections.js'
import { campusConnectionsSetupAdapter as adapter } from './campus-connections-adapter.js'
import { createSetupRun, answerSetupPrompt, setModuleConfiguration } from './setup-run.js'
const fresh = () => createSetupRun({ selectedModules: [adapter.id] })
test('connections are individually optional and disconnected by default', () => {
  assert.equal(adapter.getPrompts(fresh()).length, Object.keys(CAMPUS_CONNECTIONS).length)
  assert.deepEqual(adapter.validate(fresh()), [])
  assert.deepEqual(adapter.install(fresh()).resources.connections, {})
})
test('setup records only vault references, explicit consent, contracts and rotation instructions', () => {
  let run = fresh()
  for (const id of Object.keys(CAMPUS_CONNECTIONS)) {
    for (const [suffix, value] of [['enabled', 'yes'], ['url', CAMPUS_CONNECTIONS[id].direction === 'write' ? `https://college.edu/v1/registry/workflows/${id}/invoke` : `https://college.edu/${id}`], ['token_reference', `vault://college/${id}/token`], ['consent', 'yes']]) run = answerSetupPrompt(run, { promptId: `campus_${id}_${suffix}`, value }).run
  }
  run = setModuleConfiguration(run, { moduleId: adapter.id, config: adapter.buildConfig(run) }).run
  assert.deepEqual(adapter.validate(run), [])
  const { resources } = adapter.install(run)
  assert.equal(Object.keys(resources.connections).length, Object.keys(CAMPUS_CONNECTIONS).length)
  assert.match(resources.rotationGuide, /revoke the old token/)
  assert.match(resources.deliveryContract, /idempotencyKey/)
  assert.equal(answerSetupPrompt(run, { promptId: 'campus_dining_token_reference', value: 'raw-credential' }).run, null)
  const rotated = answerSetupPrompt(run, { promptId: 'campus_dining_token_reference', value: 'vault://college/dining/token2' }).run
  assert.match(adapter.validate(rotated).join(' '), /must be revoked/)
  assert.equal(adapter.getPrompts(rotated).some((p) => p.id.endsWith('_revoked')), true)
  const testCredential = ['test', 'only', 'credential'].join('-')
  assert.equal(JSON.stringify(adapter.detect({ env: { HIGHERED_DINING_TOKEN: testCredential } })).includes(testCredential), false)
})
test('no connection is ready with a credential in the URL or without consent', () => {
  const run = { ...fresh(), answers: { campus_dining_enabled: 'yes', campus_dining_url: 'https://user:secret@college.edu/feed', campus_dining_token_reference: 'vault://college/dining/token', campus_dining_consent: 'no' } }
  assert.equal(adapter.validate(run).length, 2)
  assert.ok(adapter.install(run).errors.length)
})
