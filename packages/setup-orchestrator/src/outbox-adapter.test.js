import test from 'node:test'
import assert from 'node:assert/strict'
import { OUTBOX_ENV, OUTBOX_PROMPTS, outboxSetupAdapter as adapter } from './outbox-adapter.js'
import { createSetupRun, answerSetupPrompt, setModuleConfiguration } from './setup-run.js'

const fresh = () => createSetupRun({ selectedModules: [adapter.id] })
const URL_OK = 'https://gateway.college.edu/v1/registry/workflows/highered.action-package/invoke'
const answered = (values) => {
  let run = fresh()
  for (const [promptId, value] of Object.entries(values)) run = answerSetupPrompt(run, { promptId, value }).run
  return setModuleConfiguration(run, { moduleId: adapter.id, config: adapter.buildConfig(run) }).run
}

test('the outbox is optional: unconnected it asks one question, validates and installs as not connected', () => {
  assert.deepEqual(adapter.getPrompts(fresh()).map((prompt) => prompt.id), [OUTBOX_PROMPTS.enabled])
  const off = answered({ [OUTBOX_PROMPTS.enabled]: 'no' })
  assert.deepEqual(adapter.validate(off), [])
  assert.equal(adapter.install(off).resources.outboxState, 'not_connected')
  assert.match(adapter.install(off).resources.failureMode, /retried with backoff/)
})

test('connected, it needs an invoke endpoint, a vault reference and the receiving offices\' confirmation', () => {
  const partial = answered({ [OUTBOX_PROMPTS.enabled]: 'yes' })
  assert.deepEqual(adapter.getPrompts(partial).map((prompt) => prompt.id), [OUTBOX_PROMPTS.url, OUTBOX_PROMPTS.credential, OUTBOX_PROMPTS.consent])
  assert.equal(adapter.validate(partial).length, 3)
  assert.ok(adapter.install(partial).errors.length)
  for (const bad of ['http://gateway.college.edu/v1/registry/workflows/x/invoke', 'https://user:pw@gateway.college.edu/v1/registry/workflows/x/invoke', 'https://gateway.college.edu/feed', 'https://gateway.college.edu/v1/registry/workflows/x/invoke?a=1']) {
    const run = answered({ [OUTBOX_PROMPTS.enabled]: 'yes', [OUTBOX_PROMPTS.url]: bad, [OUTBOX_PROMPTS.credential]: 'vault://college/action-outbox/token', [OUTBOX_PROMPTS.consent]: 'yes' })
    assert.match(adapter.validate(run).join(' '), /HTTPS endpoint/, bad)
  }
})

test('setup records only the vault reference, the contract and how to rotate, and refuses a raw credential', () => {
  const run = answered({ [OUTBOX_PROMPTS.enabled]: 'yes', [OUTBOX_PROMPTS.url]: URL_OK, [OUTBOX_PROMPTS.credential]: 'vault://college/action-outbox/token', [OUTBOX_PROMPTS.consent]: 'yes' })
  assert.deepEqual(adapter.validate(run), [])
  const { resources } = adapter.install(run)
  assert.equal(resources.outboxState, 'configured_not_activated')
  assert.deepEqual(resources.envKeys, Object.values(OUTBOX_ENV))
  assert.deepEqual(resources.credentialReferences, { [OUTBOX_ENV.credential]: 'vault://college/action-outbox/token' })
  assert.match(resources.rotationGuide, /revoke the old token/)
  assert.match(resources.deliveryContract, /idempotency key/)
  assert.match(resources.deliveryContract, /never holds rationale/)
  assert.equal(answerSetupPrompt(run, { promptId: OUTBOX_PROMPTS.credential, value: 'raw-credential' }).run, null)
  const rotated = answerSetupPrompt(run, { promptId: OUTBOX_PROMPTS.credential, value: 'vault://college/action-outbox/token2' }).run
  assert.match(adapter.validate(rotated).join(' '), /must be revoked/)
  const testCredential = ['test', 'only', 'credential'].join('-')
  assert.equal(JSON.stringify(adapter.detect({ env: { [OUTBOX_ENV.credential]: testCredential } })).includes(testCredential), false)
  assert.deepEqual(adapter.detect({ env: { [OUTBOX_ENV.url]: URL_OK } }).detections.outboxKeysPresent, [OUTBOX_ENV.url])
})
