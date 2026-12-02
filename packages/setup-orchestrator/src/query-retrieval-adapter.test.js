import test from 'node:test'
import assert from 'node:assert/strict'

import { QUERY_RETRIEVAL_ENV_PROMPTS, QUERY_RETRIEVAL_ROTATION, queryRetrievalSetupAdapter } from './query-retrieval-adapter.js'
import { getNextSetupPrompt } from './catalog-adapter.js'
import { answerSetupPrompt, assessSetupReadiness, createSetupRun, installSetupModules, selectSetupModule, setModuleConfiguration } from './setup-run.js'

const AT = '2026-12-02T10:00:00Z'
const ANSWERS = { query_service_url: 'https://query.northstar.edu', query_access_token_reference: 'vault://northstar/query/token' }
const fresh = () => selectSetupModule(createSetupRun({ selectedModules: ['query-retrieval'], createdAt: AT }), { moduleId: 'query-retrieval' }).run
const answer = (run, promptId, value) => {
  const result = answerSetupPrompt(run, { promptId, value, at: AT })
  assert.deepEqual(result.errors, [], promptId)
  return result.run
}
const answered = (answers = ANSWERS) => Object.entries(answers).reduce((run, [promptId, value]) => answer(run, promptId, value), fresh())
const configure = (run) => setModuleConfiguration(run, { moduleId: 'query-retrieval', config: queryRetrievalSetupAdapter.buildConfig(run), at: AT }).run

test('the address and the token reference are asked for, in that order', () => {
  let run = fresh()
  const asked = []
  for (let prompt = getNextSetupPrompt(run, [queryRetrievalSetupAdapter]); prompt; prompt = getNextSetupPrompt(run, [queryRetrievalSetupAdapter])) {
    asked.push(prompt.id)
    run = answer(run, prompt.id, ANSWERS[prompt.id])
  }
  assert.deepEqual(asked, ['query_service_url', 'query_access_token_reference'])
})

test('installing records the reference, who holds the token and how it is rotated; no setting is a browser secret', () => {
  const run = assessSetupReadiness(configure(answered()), { adapters: [queryRetrievalSetupAdapter], at: AT }).run
  const installed = installSetupModules(run, { adapters: [queryRetrievalSetupAdapter], at: AT })
  assert.deepEqual(installed.errors, [])
  const { resources } = installed.run.moduleInstallations['query-retrieval']
  assert.equal(resources.host, 'query.northstar.edu')
  assert.match(resources.heldBy, /platform server only/i)
  assert.match(resources.browserPath, /catalog-knowledge routes/)
  assert.deepEqual(resources.credentialReferences, { HIGHERED_QUERY_ACCESS_TOKEN: 'vault://northstar/query/token' })
  assert.deepEqual(resources.rotationGuide, QUERY_RETRIEVAL_ROTATION)
  assert.match(resources.rotationGuide.HIGHERED_QUERY_ACCESS_TOKEN, /revoke the old token/)
  assert.deepEqual(resources.envKeys, ['HIGHERED_QUERY_SERVICE_URL', 'HIGHERED_QUERY_ACCESS_TOKEN'])
  assert.match(resources.browserSetting, /no secret/)
})

test('a raw token is refused and never echoed', () => {
  const raw = 'f3a9c1d5e7b24680a1b2c3d4e5f60718293a4b5c6d7e8f90'
  const result = answerSetupPrompt(fresh(), { promptId: 'query_access_token_reference', value: raw, at: AT })
  assert.equal(result.run, null)
  assert.equal(JSON.stringify(result).includes(raw), false)
})

test('the address must be https, or http on this machine, with no credentials, query or fragment', () => {
  for (const url of ['http://query.northstar.edu', 'https://user:pw@query.northstar.edu', 'https://query.northstar.edu/?key=1', 'query.northstar.edu']) {
    assert.match(queryRetrievalSetupAdapter.validate(configure(answered({ ...ANSWERS, query_service_url: url }))).join(' '), /Query address/, url)
  }
  assert.deepEqual(queryRetrievalSetupAdapter.validate(configure(answered({ ...ANSWERS, query_service_url: 'http://localhost:8000' }))), [])
})

test('replacing the token asks for the old one to be revoked before the connection is ready', () => {
  let run = configure(answered())
  run = answer(run, 'query_access_token_reference', 'vault://northstar/query/token-2')
  assert.equal(queryRetrievalSetupAdapter.getPrompts(run)[0].id, 'query_access_token_reference_revoked')
  run = configure(run)
  assert.match(queryRetrievalSetupAdapter.validate(run).join(' '), /previous Query access token must be revoked/)
  run = configure(answer(run, 'query_access_token_reference_revoked', 'yes'))
  assert.deepEqual(queryRetrievalSetupAdapter.validate(run), [])
})

test('detection reports key names only, and tells the operator to drop the old browser Query settings', () => {
  const quiet = queryRetrievalSetupAdapter.detect({ env: { HIGHERED_QUERY_ACCESS_TOKEN: 'never-reported' } })
  assert.deepEqual(quiet.detections, { queryRetrievalEnvKeysPresent: ['HIGHERED_QUERY_ACCESS_TOKEN'], queryRetrievalBrowserKeysPresent: [] })
  assert.equal(JSON.stringify(quiet).includes('never-reported'), false)
  const leaked = queryRetrievalSetupAdapter.detect({ env: { ['VITE_QUERY_' + 'ACCESS_TOKEN']: 'never-reported-either', VITE_QUERY_SERVICE_URL: 'https://q' } })
  assert.equal(leaked.detections.queryRetrievalBrowserKeysPresent.length, 2)
  assert.match(leaked.suggestions[0], /platform server holds the Query address and token/)
  assert.equal(JSON.stringify(leaked).includes('never-reported-either'), false)
  assert.deepEqual(Object.values(QUERY_RETRIEVAL_ENV_PROMPTS).sort(), ['query_access_token_reference', 'query_service_url'])
})
