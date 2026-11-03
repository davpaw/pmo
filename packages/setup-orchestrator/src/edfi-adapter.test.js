import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { edfiSetupAdapter as adapter, EDFI_ENV_PROMPTS, EDFI_ROTATION, EDFI_RESOURCES, checkEdFiConnection } from './edfi-adapter.js'
import { createSetupRun, answerSetupPrompt, setModuleConfiguration, assessSetupReadiness, installSetupModules } from './setup-run.js'

const AT = '2026-11-02T12:00:00Z'
const configure = () => {
  let run = createSetupRun({ selectedModules: ['edfi'] })
  for (const [promptId, value] of Object.entries({ edfi_base_url: 'https://sis.example.edu/api', edfi_client_id_reference: 'vault://college/edfi/key', edfi_client_secret_reference: 'vault://college/edfi/secret', edfi_read_only_access: 'yes' })) {
    const result = answerSetupPrompt(run, { promptId, value, at: AT })
    assert.deepEqual(result.errors, [])
    run = result.run
  }
  return run
}
test('Ed-Fi setup maps all settings, records references only and installs through normal lifecycle', () => {
  let run = configure()
  assert.deepEqual(Object.keys(EDFI_ENV_PROMPTS).sort(), ['EDFI_BASE_URL', 'EDFI_CLIENT_ID', 'EDFI_CLIENT_SECRET'])
  assert.ok(Object.values(EDFI_ENV_PROMPTS).every((id) => adapter.getPrompts(createSetupRun({ selectedModules: ['edfi'] })).some((p) => p.id === id)))
  assert.deepEqual(adapter.validate(run), [])
  run = setModuleConfiguration(run, { moduleId: 'edfi', config: adapter.buildConfig(run) }).run
  const ready = assessSetupReadiness(run, { adapters: [adapter] })
  assert.deepEqual(ready.errors, [])
  const installed = installSetupModules(ready.run, { adapters: [adapter] })
  assert.deepEqual(installed.errors, [])
  const resources = adapter.install(run).resources
  assert.equal(resources.credentialReferences.EDFI_CLIENT_ID, 'vault://college/edfi/key')
  assert.equal(resources.rotationGuide, EDFI_ROTATION)
  assert.match(resources.rotationGuide, /client.invalidate\(\).*one sync.*delete the old key/)
  assert.match(resources.access, /read-only/)
})
test('raw client IDs and secrets are rejected before reaching run or audit state', () => {
  const run = configure()
  const before = JSON.stringify(run)
  for (const promptId of ['edfi_client_id_reference', 'edfi_client_secret_reference']) {
    for (const value of ['short-raw-value', 'abcdefghijklmnopqrstuvwxyz1234567890', 'Bearer testcredential123']) {
      const result = answerSetupPrompt(run, { promptId, value })
      assert.equal(result.run, null)
      assert.ok(result.errors.length)
      assert.ok(!JSON.stringify(result).includes(value))
      assert.equal(JSON.stringify(run), before)
    }
  }
  for (const value of ['https://user:password@example.edu', 'https://example.edu/?key=value', 'http://remote.example.edu', 'https://example.edu/#secret']) {
    assert.equal(answerSetupPrompt(run, { promptId: 'edfi_base_url', value }).run, null)
  }
})
test('each replacement reference records a dated rotation and requires revocation confirmation', () => {
  for (const key of ['EDFI_CLIENT_ID', 'EDFI_CLIENT_SECRET']) {
    const promptId = EDFI_ENV_PROMPTS[key]
    let run = answerSetupPrompt(configure(), { promptId, value: `vault://college/edfi/replacement-${key.toLowerCase()}`, at: AT }).run
    assert.equal(run.credentialRotations[promptId].lastRotatedAt, AT)
    assert.equal(adapter.install(run).errors.length, 1)
    assert.ok(adapter.getPrompts(run).some((p) => p.id === `${promptId}_revoked`))
    run = answerSetupPrompt(run, { promptId: `${promptId}_revoked`, value: 'yes' }).run
    assert.deepEqual(adapter.validate(run), [])
    assert.equal(adapter.install(run).resources.rotation[key].lastRotatedAt, AT)
  }
})
test('read-only confirmation and URL validation gate setup without detecting credential values', () => {
  const run = configure()
  run.answers.edfi_read_only_access = 'no'
  assert.ok(adapter.validate(run).some((finding) => finding.includes('read-only')))
  for (const baseUrl of ['http://localhost:1234/api', 'http://127.0.0.1:1234', 'http://[::1]:1234', 'https://sis.example.edu/api']) assert.equal(adapter.validate({ answers: { ...configure().answers, edfi_base_url: baseUrl } }).length, 0)
  const detected = adapter.detect({ env: { EDFI_BASE_URL: 'private-url', EDFI_CLIENT_ID: 'private-id', EDFI_CLIENT_SECRET: 'private-secret' } })
  assert.deepEqual(detected.detections.edfiEnvKeysPresent, Object.keys(EDFI_ENV_PROMPTS))
  assert.doesNotMatch(JSON.stringify(detected), /private-/)
})
test('server probe authenticates against a local mock and checks every read resource without returning records', async () => {
  const requests = []
  const server = createServer(async (req, res) => {
    requests.push({ method: req.method, url: req.url })
    if (req.method === 'POST') {
      let body = ''
      for await (const chunk of req) body += chunk
      const form = new URLSearchParams(body)
      assert.equal(form.get('grant_type'), 'client_credentials')
      assert.equal(req.headers.authorization, `Basic ${Buffer.from('resolved-key:resolved-secret').toString('base64')}`)
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify({ access_token: 'ephemeral-token' }))
    } else {
      assert.equal(req.headers.authorization, 'Bearer ephemeral-token')
      res.end('[{"private":"student data"}]')
    }
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  try {
    const config = { ...adapter.buildConfig(configure()), baseUrl: `http://127.0.0.1:${server.address().port}/api` }
    const result = await checkEdFiConnection(config, { resolveSecret: async (reference) => reference.endsWith('/key') ? 'resolved-key' : 'resolved-secret' })
    assert.equal(result.state, 'reachable')
    assert.equal(requests.length, EDFI_RESOURCES.length + 1)
    assert.deepEqual(requests.slice(1).map((r) => r.url), EDFI_RESOURCES.map((r) => `/api/data/v3/ed-fi/${r}?limit=1&offset=0`))
    assert.ok(requests.slice(1).every((r) => r.method === 'GET'))
    assert.doesNotMatch(JSON.stringify(result), /resolved-|ephemeral|student data/)
  } finally { await new Promise((resolve) => server.close(resolve)) }
})
test('probe reports authorization, availability and configuration failures without leaking remote text', async () => {
  const config = adapter.buildConfig(configure())
  for (const [status, state] of [[401, 'unauthorised'], [403, 'unauthorised'], [503, 'unreachable']]) {
    assert.deepEqual(await checkEdFiConnection(config, { resolveSecret: async () => 'transient', fetch: async () => ({ status, ok: false }) }), { state })
  }
  const result = await checkEdFiConnection(config, { resolveSecret: async () => { throw Error('private credentials') } })
  assert.deepEqual(result, { state: 'unreachable' })
  assert.deepEqual(await checkEdFiConnection({ ...config, baseUrl: 'http://remote.test' }), { state: 'invalid_configuration' })
  let calls = 0
  assert.deepEqual(await checkEdFiConnection(config, { resolveSecret: async () => 'transient', fetch: async () => ++calls === 1 ? { ok: true, json: async () => ({ access_token: 'temporary' }) } : { status: 403, ok: false } }), { state: 'unauthorised', resource: 'students' })
})
