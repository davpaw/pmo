import test from 'node:test'
import assert from 'node:assert/strict'

import { STEP_UP_AIROUTER_REQUIRES, STEP_UP_ENV_PROMPTS, STEP_UP_ROTATION, stepUpSetupAdapter } from './step-up-adapter.js'
import { getNextSetupPrompt } from './catalog-adapter.js'
import { answerSetupPrompt, assessSetupReadiness, createSetupRun, installSetupModules, selectSetupModule, setModuleConfiguration } from './setup-run.js'

const AT = '2026-10-22T10:00:00Z'
const DIRECT = {
  step_up_provider_route: 'direct',
  step_up_provider_url: 'https://sms.northstar.edu/send',
  step_up_provider_key_reference: 'vault://northstar/step-up/provider-key',
  step_up_message_model_choice: 'gateway',
}
const AIROUTER = { step_up_provider_route: 'airouter', step_up_provider_key_reference: 'vault://northstar/step-up/airouter-key', step_up_message_model_choice: 'named', step_up_message_model: 'chat-multilingual' }
const fresh = () => selectSetupModule(createSetupRun({ selectedModules: ['step-up'], createdAt: AT }), { moduleId: 'step-up' }).run
const answer = (run, promptId, value) => {
  const result = answerSetupPrompt(run, { promptId, value, at: AT })
  assert.deepEqual(result.errors, [], promptId)
  return result.run
}
const answered = (answers = DIRECT) => Object.entries(answers).reduce((run, [promptId, value]) => answer(run, promptId, value), fresh())
const askedFor = (answers) => {
  let run = fresh()
  const asked = []
  for (let prompt = getNextSetupPrompt(run, [stepUpSetupAdapter]); prompt; prompt = getNextSetupPrompt(run, [stepUpSetupAdapter])) {
    asked.push(prompt.id)
    run = answer(run, prompt.id, answers[prompt.id])
  }
  return asked
}
const configure = (run) => setModuleConfiguration(run, { moduleId: 'step-up', config: stepUpSetupAdapter.buildConfig(run), at: AT }).run

test('a direct provider is asked for its address, key reference and model choice, in that order', () => {
  assert.deepEqual(askedFor(DIRECT), ['step_up_provider_route', 'step_up_provider_url', 'step_up_provider_key_reference', 'step_up_message_model_choice'])
})

test('AIRouter needs no address, and a named model is asked for by name', () => {
  assert.deepEqual(askedFor(AIROUTER), ['step_up_provider_route', 'step_up_provider_key_reference', 'step_up_message_model_choice', 'step_up_message_model'])
})

test('installing records references, the route and a rotation note, and names every setting', () => {
  let run = configure(answered())
  run = assessSetupReadiness(run, { adapters: [stepUpSetupAdapter], at: AT }).run
  const installed = installSetupModules(run, { adapters: [stepUpSetupAdapter], at: AT })
  assert.deepEqual(installed.errors, [])
  const { resources } = installed.run.moduleInstallations['step-up']
  assert.equal(resources.connectionState, 'configured_not_activated')
  assert.equal(resources.route, 'direct')
  assert.equal(resources.providerHost, 'sms.northstar.edu')
  assert.equal(resources.messageModel, null)
  assert.deepEqual(resources.credentialReferences, { HIGHERED_STEPUP_PROVIDER_KEY: 'vault://northstar/step-up/provider-key' })
  assert.deepEqual(resources.rotationGuide, STEP_UP_ROTATION)
  assert.deepEqual(resources.envKeys, ['HIGHERED_STEPUP_PROVIDER', 'HIGHERED_STEPUP_PROVIDER_URL', 'HIGHERED_STEPUP_PROVIDER_KEY'])
  assert.match(resources.failureBehaviour, /denied/)
  assert.match(resources.modelInput, /never sent to a model/)
})

test('the AIRouter route records what AIRouter must have, and the named model', () => {
  const run = configure(answered(AIROUTER))
  assert.deepEqual(stepUpSetupAdapter.validate(run), [])
  const { resources } = stepUpSetupAdapter.install(run)
  assert.equal(resources.providerHost, null)
  assert.equal(resources.messageModel, 'chat-multilingual')
  assert.deepEqual(resources.requiresEnvKeys, [...STEP_UP_AIROUTER_REQUIRES])
  assert.deepEqual(resources.envKeys, ['HIGHERED_STEPUP_PROVIDER', 'HIGHERED_STEPUP_PROVIDER_KEY', 'HIGHERED_STEPUP_MESSAGE_MODEL'])
})

test('a raw key is refused and never echoed', () => {
  const raw = 'f3a9c1d5e7b24680a1b2c3d4e5f60718293a4b5c6d7e8f90'
  const result = answerSetupPrompt(fresh(), { promptId: 'step_up_provider_key_reference', value: raw, at: AT })
  assert.equal(result.run, null)
  assert.equal(JSON.stringify(result).includes(raw), false)
  assert.equal(answerSetupPrompt(fresh(), { promptId: 'step_up_provider_key_reference', value: 'my-provider-key', at: AT }).run, null)
})

test('the provider address must be https, or http on this machine, with no credentials, query or fragment', () => {
  for (const url of ['http://sms.northstar.edu/send', 'https://user:pw@sms.northstar.edu/send', 'https://sms.northstar.edu/send?key=1', 'https://sms.northstar.edu/send#x', 'sms.northstar.edu']) {
    assert.match(stepUpSetupAdapter.validate(configure(answered({ ...DIRECT, step_up_provider_url: url }))).join(' '), /Provider address/, url)
  }
  assert.deepEqual(stepUpSetupAdapter.validate(configure(answered({ ...DIRECT, step_up_provider_url: 'http://localhost:8099/send' }))), [])
  assert.deepEqual(stepUpSetupAdapter.validate(configure(answered())), [])
})

test('a model name with odd characters is refused', () => {
  const run = configure(answered({ ...AIROUTER, step_up_message_model: 'chat model; drop' }))
  assert.match(stepUpSetupAdapter.validate(run).join(' '), /Model name/)
})

test('replacing the provider key asks for the old one to be revoked before the connection is ready', () => {
  let run = configure(answered())
  run = answer(run, 'step_up_provider_key_reference', 'vault://northstar/step-up/provider-key-2')
  assert.equal(stepUpSetupAdapter.getPrompts(run)[0].id, 'step_up_provider_key_reference_revoked')
  run = configure(run)
  assert.match(stepUpSetupAdapter.validate(run).join(' '), /previous step-up provider key must be revoked/)
  run = configure(answer(run, 'step_up_provider_key_reference_revoked', 'yes'))
  assert.deepEqual(stepUpSetupAdapter.validate(run), [])
})

test('detection reports key names only, and suggests AIRouter when it is already enabled', () => {
  const quiet = stepUpSetupAdapter.detect({ env: { HIGHERED_STEPUP_PROVIDER_KEY: 'never-reported' } })
  assert.deepEqual(quiet.detections, { stepUpEnvKeysPresent: ['HIGHERED_STEPUP_PROVIDER_KEY'], stepUpAirouterAvailable: false })
  assert.equal(JSON.stringify(quiet).includes('never-reported'), false)
  assert.deepEqual(quiet.suggestions, [])
  const ready = stepUpSetupAdapter.detect({ env: { HIGHERED_AI_AIROUTER_ENABLED: 'true', HIGHERED_AI_AIROUTER_BASE_URL: 'https://airouter.example.edu' } })
  assert.equal(ready.detections.stepUpAirouterAvailable, true)
  assert.match(ready.suggestions[0], /AIRouter/)
  assert.deepEqual(Object.values(STEP_UP_ENV_PROMPTS).sort(), ['step_up_message_model', 'step_up_provider_key_reference', 'step_up_provider_route', 'step_up_provider_url'])
})
