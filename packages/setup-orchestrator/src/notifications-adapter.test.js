import test from 'node:test'
import assert from 'node:assert/strict'
import { NOTIFY_ENV, NOTIFY_PROMPTS, notificationsSetupAdapter as adapter } from './notifications-adapter.js'
import { createSetupRun, answerSetupPrompt, setModuleConfiguration } from './setup-run.js'

const fresh = () => createSetupRun({ selectedModules: [adapter.id] })
const URL_OK = 'https://gateway.college.edu/v1/registry/workflows/highered.notification/invoke'
const REFERENCE = 'vault://college/notifications/token'
const answered = (values) => {
  let run = fresh()
  for (const [promptId, value] of Object.entries(values)) run = answerSetupPrompt(run, { promptId, value }).run
  return setModuleConfiguration(run, { moduleId: adapter.id, config: adapter.buildConfig(run) }).run
}

test('notifications are optional: unconnected it asks one question, validates and installs as not connected', () => {
  assert.deepEqual(adapter.getPrompts(fresh()).map((prompt) => prompt.id), [NOTIFY_PROMPTS.enabled])
  const off = answered({ [NOTIFY_PROMPTS.enabled]: 'no' })
  assert.deepEqual(adapter.validate(off), [])
  assert.equal(adapter.install(off).resources.notificationsState, 'not_connected')
  assert.match(adapter.install(off).resources.failureMode, /retried with backoff/)
})

test('connected, it needs an invoke endpoint, a vault reference and the college\'s confirmation', () => {
  const partial = answered({ [NOTIFY_PROMPTS.enabled]: 'yes' })
  assert.deepEqual(adapter.getPrompts(partial).map((prompt) => prompt.id), [NOTIFY_PROMPTS.url, NOTIFY_PROMPTS.credential, NOTIFY_PROMPTS.consent])
  assert.equal(adapter.validate(partial).length, 3)
  assert.ok(adapter.install(partial).errors.length)
  for (const bad of ['http://gateway.college.edu/v1/registry/workflows/x/invoke', 'https://user:pw@gateway.college.edu/v1/registry/workflows/x/invoke', 'https://gateway.college.edu/feed']) {
    const run = answered({ [NOTIFY_PROMPTS.enabled]: 'yes', [NOTIFY_PROMPTS.url]: bad, [NOTIFY_PROMPTS.credential]: REFERENCE, [NOTIFY_PROMPTS.consent]: 'yes' })
    assert.match(adapter.validate(run).join(' '), /HTTPS endpoint/, bad)
  }
})

test('setup records the delivery provider, the vault reference, consent scopes and how to rotate, and refuses a raw credential', () => {
  const run = answered({ [NOTIFY_PROMPTS.enabled]: 'yes', [NOTIFY_PROMPTS.url]: URL_OK, [NOTIFY_PROMPTS.credential]: REFERENCE, [NOTIFY_PROMPTS.consent]: 'yes' })
  assert.deepEqual(adapter.validate(run), [])
  const { resources } = adapter.install(run)
  assert.equal(resources.notificationsState, 'configured_not_activated')
  assert.equal(resources.endpoint, URL_OK)
  assert.deepEqual(resources.envKeys, Object.values(NOTIFY_ENV))
  assert.deepEqual(resources.credentialReferences, { [NOTIFY_ENV.credential]: REFERENCE })
  assert.deepEqual(resources.consentScopes, ['notifications:email', 'notifications:sms'])
  assert.match(resources.rotationGuide, /revoke the old token/)
  assert.match(resources.deliveryContract, /idempotency key/)
  assert.match(resources.deliveryContract, /never holds a rationale/)
  assert.match(resources.failureMode, /never during their quiet hours/)
  assert.equal(answerSetupPrompt(run, { promptId: NOTIFY_PROMPTS.credential, value: 'raw-credential' }).run, null)
  const rotated = answerSetupPrompt(run, { promptId: NOTIFY_PROMPTS.credential, value: 'vault://college/notifications/token2' }).run
  assert.match(adapter.validate(rotated).join(' '), /must be revoked/)
  const testCredential = ['test', 'only', 'credential'].join('-')
  assert.equal(JSON.stringify(adapter.detect({ env: { [NOTIFY_ENV.credential]: testCredential } })).includes(testCredential), false)
  assert.deepEqual(adapter.detect({ env: { [NOTIFY_ENV.url]: URL_OK } }).detections.notificationKeysPresent, [NOTIFY_ENV.url])
})
