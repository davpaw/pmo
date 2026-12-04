import test from 'node:test'
import assert from 'node:assert/strict'

import { AI_ROUTER_ENV_PROMPTS, AI_ROUTER_ROTATION, aiRouterSetupAdapter } from './ai-router-adapter.js'
import { getNextSetupPrompt } from './catalog-adapter.js'
import { answerSetupPrompt, assessSetupReadiness, createSetupRun, installSetupModules, selectSetupModule, setModuleConfiguration } from './setup-run.js'

const AT = '2026-11-05T10:00:00Z'
const ANSWERS = { ai_router_base_url: 'https://airouter.northstar.edu', ai_router_token_reference: 'vault://northstar/airouter/token', ai_router_agreement: 'yes', ai_router_agreement_reference: 'agreement://northstar/airouter/2026', ai_router_agreement_review: '2027-06-30' }
const fresh = () => selectSetupModule(createSetupRun({ selectedModules: ['ai-router'], createdAt: AT }), { moduleId: 'ai-router' }).run
const answer = (run, promptId, value) => {
  const result = answerSetupPrompt(run, { promptId, value, at: AT })
  assert.deepEqual(result.errors, [], promptId)
  return result.run
}
const answered = (answers = ANSWERS) => Object.entries(answers).reduce((run, [promptId, value]) => answer(run, promptId, value), fresh())
const configure = (run) => setModuleConfiguration(run, { moduleId: 'ai-router', config: aiRouterSetupAdapter.buildConfig(run), at: AT }).run

test('the address, the token reference and the agreement reference are asked for, in that order', () => {
  let run = fresh()
  const asked = []
  for (let prompt = getNextSetupPrompt(run, [aiRouterSetupAdapter]); prompt; prompt = getNextSetupPrompt(run, [aiRouterSetupAdapter])) {
    asked.push(prompt.id)
    run = answer(run, prompt.id, ANSWERS[prompt.id])
  }
  assert.deepEqual(asked, ['ai_router_base_url', 'ai_router_token_reference', 'ai_router_agreement', 'ai_router_agreement_reference', 'ai_router_agreement_review'])
})

test('installing records the reference, who holds the token and how it is rotated, and names every setting', () => {
  let run = assessSetupReadiness(configure(answered()), { adapters: [aiRouterSetupAdapter], at: AT }).run
  const installed = installSetupModules(run, { adapters: [aiRouterSetupAdapter], at: AT })
  assert.deepEqual(installed.errors, [])
  const { resources } = installed.run.moduleInstallations['ai-router']
  assert.equal(resources.host, 'airouter.northstar.edu')
  assert.match(resources.heldBy, /platform server only/i)
  assert.match(resources.browserPath, /platform completion route/)
  assert.deepEqual(resources.credentialReferences, { HIGHERED_AI_AIROUTER_TOKEN: 'vault://northstar/airouter/token' })
  assert.equal(resources.agreement.reference, 'agreement://northstar/airouter/2026')
  assert.equal(resources.agreement.reviewBy, '2027-06-30')
  assert.deepEqual(resources.rotationGuide, AI_ROUTER_ROTATION)
  assert.deepEqual(resources.envKeys, ['HIGHERED_AI_AIROUTER_ENABLED', 'HIGHERED_AI_AIROUTER_BASE_URL', 'HIGHERED_AI_AIROUTER_TOKEN', 'HIGHERED_AI_AIROUTER_AGREEMENT_REFERENCE', 'HIGHERED_AI_AIROUTER_AGREEMENT_REVIEW'])
  assert.equal(resources.envKeys.some((key) => key.startsWith('VITE_')), false)
})

test('a raw token is refused and never echoed', () => {
  const raw = 'f3a9c1d5e7b24680a1b2c3d4e5f60718293a4b5c6d7e8f90'
  const result = answerSetupPrompt(fresh(), { promptId: 'ai_router_token_reference', value: raw, at: AT })
  assert.equal(result.run, null)
  assert.equal(JSON.stringify(result).includes(raw), false)
  assert.equal(answerSetupPrompt(fresh(), { promptId: 'ai_router_token_reference', value: 'my-token', at: AT }).run, null)
})

test('the address must be https, or http on this machine, with no credentials, query or fragment', () => {
  for (const url of ['http://airouter.northstar.edu', 'https://user:pw@airouter.northstar.edu', 'https://airouter.northstar.edu/?key=1', 'airouter.northstar.edu']) {
    assert.match(aiRouterSetupAdapter.validate(configure(answered({ ...ANSWERS, ai_router_base_url: url }))).join(' '), /AIRouter address/, url)
  }
  assert.deepEqual(aiRouterSetupAdapter.validate(configure(answered({ ...ANSWERS, ai_router_base_url: 'http://localhost:8000' }))), [])
})

test('replacing the token asks for the old one to be revoked before the connection is ready', () => {
  let run = configure(answered())
  run = answer(run, 'ai_router_token_reference', 'vault://northstar/airouter/token-2')
  assert.equal(aiRouterSetupAdapter.getPrompts(run)[0].id, 'ai_router_token_reference_revoked')
  run = configure(run)
  assert.match(aiRouterSetupAdapter.validate(run).join(' '), /previous AIRouter token must be revoked/)
  run = configure(answer(run, 'ai_router_token_reference_revoked', 'yes'))
  assert.deepEqual(aiRouterSetupAdapter.validate(run), [])
})

test('detection reports key names only, and tells the operator to drop a browser token', () => {
  const quiet = aiRouterSetupAdapter.detect({ env: { HIGHERED_AI_AIROUTER_TOKEN: 'never-reported' } })
  assert.deepEqual(quiet.detections, { aiRouterEnvKeysPresent: ['HIGHERED_AI_AIROUTER_TOKEN'], aiRouterBrowserTokenKeysPresent: [] })
  assert.equal(JSON.stringify(quiet).includes('never-reported'), false)
  assert.deepEqual(quiet.suggestions, [])
  const leaked = aiRouterSetupAdapter.detect({ env: { VITE_AIROUTER_API_TOKEN: 'never-reported-either' } })
  assert.deepEqual(leaked.detections.aiRouterBrowserTokenKeysPresent, ['VITE_AIROUTER_API_TOKEN'])
  assert.match(leaked.suggestions[0], /Remove VITE_AIROUTER_API_TOKEN/)
  assert.equal(JSON.stringify(leaked).includes('never-reported-either'), false)
  assert.deepEqual(Object.values(AI_ROUTER_ENV_PROMPTS).sort(), ['ai_router_agreement_reference', 'ai_router_agreement_review', 'ai_router_base_url', 'ai_router_token_reference'])
})

test('with no agreement AIRouter installs, records that it receives no free text, and asks nothing more about it', () => {
  const { ai_router_agreement_reference: _r, ai_router_agreement_review: _d, ...rest } = ANSWERS
  let run = configure(answered({ ...rest, ai_router_agreement: 'no' }))
  assert.equal(getNextSetupPrompt(run, [aiRouterSetupAdapter]), null)
  run = assessSetupReadiness(run, { adapters: [aiRouterSetupAdapter], at: AT }).run
  const { resources } = installSetupModules(run, { adapters: [aiRouterSetupAdapter], at: AT }).run.moduleInstallations['ai-router']
  assert.equal(resources.agreement.reference, null)
  assert.match(resources.agreement.freeText, /Never sent/)
})

test('an agreement review date must be a real date', () => {
  for (const date of ['next spring', '2027-02-30', '27-06-30']) {
    assert.match(aiRouterSetupAdapter.validate(configure(answered({ ...ANSWERS, ai_router_agreement_review: date }))).join(' '), /AIRouter agreement review date/, date)
  }
})
