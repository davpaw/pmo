import test from 'node:test'
import assert from 'node:assert/strict'
import { SIGNOUT_ENV, SIGNOUT_PROMPTS as P, signOutSetupAdapter as adapter } from './signout-adapter.js'
import { createSetupRun, answerSetupPrompt, setModuleConfiguration } from './setup-run.js'

const answered = (values) => {
  let run = createSetupRun({ selectedModules: [adapter.id] })
  for (const [promptId, value] of Object.entries(values)) run = answerSetupPrompt(run, { promptId, value }).run
  return setModuleConfiguration(run, { moduleId: adapter.id, config: adapter.buildConfig(run) }).run
}

test('every prompt is optional and the description is asked only after a mascot address', () => {
  const run = createSetupRun({ selectedModules: [adapter.id] })
  assert.deepEqual(adapter.getPrompts(run).map((p) => [p.id, p.required]), [[P.redirect, false], [P.mascot, false]])
  assert.ok(adapter.getPrompts(answered({ [P.mascot]: 'https://x.edu/m.png' })).some((p) => p.id === P.mascotAlt))
})

test('blank answers install no settings and no credential', () => {
  const { resources } = adapter.install(answered({ [P.redirect]: '', [P.mascot]: '' }))
  assert.deepEqual(resources.publicSettings, {})
  assert.deepEqual(resources.credentialReferences, {})
  assert.match(resources.instructions, /no rotation applies/)
})

test('valid answers install the keys', () => {
  const { resources } = adapter.install(answered({ [P.redirect]: 'https://www.x.edu/', [P.mascot]: 'https://x.edu/m.png', [P.mascotAlt]: 'The Panther' }))
  assert.deepEqual(resources.publicSettings, { [SIGNOUT_ENV.redirect]: 'https://www.x.edu/', [SIGNOUT_ENV.mascot]: 'https://x.edu/m.png', [SIGNOUT_ENV.mascotAlt]: 'The Panther' })
})

test('bad addresses and a missing description are refused', () => {
  assert.ok(adapter.install(answered({ [P.redirect]: 'http://x.edu' })).errors.length)
  assert.ok(adapter.install(answered({ [P.mascot]: 'https://x.edu/m.png' })).errors.some((e) => /describe/i.test(e)))
})
