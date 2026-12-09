import test from 'node:test'
import assert from 'node:assert/strict'
import { REMINDER_ENV, REMINDER_PROMPTS as P, remindersSetupAdapter as adapter } from './reminders-adapter.js'
import { createSetupRun, answerSetupPrompt, setModuleConfiguration } from './setup-run.js'

const answered = (values) => {
  let run = createSetupRun({ selectedModules: [adapter.id] })
  for (const [promptId, value] of Object.entries(values)) run = answerSetupPrompt(run, { promptId, value }).run
  return setModuleConfiguration(run, { moduleId: adapter.id, config: adapter.buildConfig(run) }).run
}
const TEXT = { [P.enabled]: 'yes', [P.url]: 'https://channels.college.edu', [P.token]: 'vault://college/channels/token', [P.smsConfirmed]: 'yes', [P.smtpEnabled]: 'no', [P.utcOffset]: '-300' }

test('reminders are optional: off asks one question and installs as not connected', () => {
  assert.deepEqual(adapter.getPrompts(createSetupRun({ selectedModules: [adapter.id] })).map((p) => p.id), [P.enabled])
  const off = answered({ [P.enabled]: 'no' })
  assert.deepEqual(adapter.validate(off), [])
  assert.equal(adapter.install(off).resources.remindersState, 'not_connected')
})

test('connected: needs an HTTPS address, a vault reference, the owner confirmation and an offset', () => {
  const partial = answered({ [P.enabled]: 'yes' })
  assert.ok(adapter.validate(partial).length >= 4)
  for (const bad of ['http://channels.college.edu', 'https://u:p@channels.college.edu']) {
    assert.match(adapter.validate(answered({ ...TEXT, [P.url]: bad })).join(' '), /HTTPS address/)
  }
  assert.match(adapter.validate(answered({ ...TEXT, [P.utcOffset]: '9999' })).join(' '), /offset/)
  assert.equal(answerSetupPrompt(createSetupRun({ selectedModules: [adapter.id] }), { promptId: P.token, value: 'raw-secret' }).run, null)
})

test('text only: email stays simulated; keys and references are recorded and no value is held', () => {
  const run = answered(TEXT)
  assert.deepEqual(adapter.validate(run), [])
  const { resources } = adapter.install(run)
  assert.equal(resources.remindersState, 'configured_not_activated')
  assert.equal(resources.emailState, 'simulated')
  assert.deepEqual(resources.credentialReferences, { [REMINDER_ENV.token]: TEXT[P.token] })
  assert.ok(!resources.envKeys.includes(REMINDER_ENV.smtpHost))
  assert.match(resources.optIn, /opt-in was recorded when they accepted/)
  assert.match(resources.rotationGuide, /revoked|revoke/)
})

test('with SMTP it also needs host, port, two references and confirmation', () => {
  const partial = answered({ ...TEXT, [P.smtpEnabled]: 'yes' })
  assert.ok(adapter.validate(partial).length >= 5)
  const run = answered({ ...TEXT, [P.smtpEnabled]: 'yes', [P.smtpHost]: 'smtp.college.edu', [P.smtpPort]: '587', [P.smtpUser]: 'vault://college/smtp/user', [P.smtpPassword]: 'vault://college/smtp/password', [P.smtpConfirmed]: 'yes' })
  assert.deepEqual(adapter.validate(run), [])
  const { resources } = adapter.install(run)
  assert.equal(resources.emailState, 'configured_not_activated')
  assert.equal(Object.keys(resources.credentialReferences).length, 3)
  assert.ok(resources.envKeys.includes(REMINDER_ENV.smtpPassword))
  assert.equal(JSON.stringify(adapter.detect({ env: { [REMINDER_ENV.token]: 'abc-secret' } })).includes('abc-secret'), false)
})
