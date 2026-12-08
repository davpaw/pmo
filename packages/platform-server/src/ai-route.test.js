import test from 'node:test'
import assert from 'node:assert/strict'
import { createModelGateway, resolveModelConfig } from '@highered/model-gateway'
import { createHarness } from './test-harness.js'

const KEY = 'sk-platform-test-key-2222'
const ENV = {
  HIGHERED_AI_PRIMARY_BASE_URL: 'https://primary.example/v1',
  HIGHERED_AI_PRIMARY_API_KEY: KEY,
  HIGHERED_AI_PRIMARY_MODEL: 'text-a',
  HIGHERED_AI_PRIMARY_SPEECH_MODEL: 'ears-a',
  HIGHERED_AI_PRIMARY_AGREEMENT_REFERENCE: 'agreement://test/primary',
}
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** A gateway whose provider is a function; `seen` collects what was sent out. */
const gatewayWith = (handler, seen = []) => createModelGateway({
  config: resolveModelConfig(ENV),
  fetch: async (url, init) => { seen.push({ url, init }); return handler(new URL(url).pathname, init) },
})
const chooses = (id) => json({ choices: [{ message: { content: JSON.stringify({ workUnitId: id, confidence: 0.9, clarify: null }) } }] })
const grant = (h, who, scopes) => h.call(who, 'PUT', '/v1/platform/consent', { body: { scopes } })

test('without a model or consent, a request is read by the built-in rules and nothing is sent out', async () => {
  const seen = []
  const h = createHarness({ apiOptions: { modelGateway: gatewayWith(() => { throw new Error('must not be called') }, seen) } })
  const done = await h.call('student-1', 'POST', '/v1/platform/ai/route', { body: { text: 'Show my class schedule' } })
  assert.equal(done.status, 200)
  assert.equal(done.body.source, 'rules')
  assert.equal(done.body.modelUsed, false)
  assert.ok(done.body.service === null || typeof done.body.service.path === 'string')
  assert.equal(seen.length, 0)
})

test('with guidance consent the model chooses, only from services this role can reach, and what was said is not logged', async () => {
  const seen = []
  const h = createHarness({ apiOptions: { modelGateway: gatewayWith(() => chooses('highered.academics.academic-plan'), seen) } })
  await grant(h, 'student-1', ['ai-context:guidance'])
  const said = 'I would like to change my plan, my email is jo@school.edu'
  const done = await h.call('student-1', 'POST', '/v1/platform/ai/route', { body: { text: said } })
  assert.equal(done.status, 200)
  assert.equal(done.body.source, 'model')
  assert.equal(done.body.service.workUnitId, 'highered.academics.academic-plan')
  assert.equal(seen.length, 1)
  const catalog = JSON.parse(JSON.parse(seen[0].init.body).messages[1].content)
  assert.equal(catalog.request.includes('jo@school.edu'), false)
  assert.ok(catalog.services.length > 0)
  const logged = h.api.audit.query({ type: 'platform.ai_routed' })
  assert.equal(logged.length, 1)
  assert.equal(logged[0].event.payload.workUnitId, 'highered.academics.academic-plan')
  assert.equal(logged[0].event.payload.input, 'text')
  assert.doesNotMatch(JSON.stringify(logged), /change my plan|jo@school|sk-platform/)
})

test('a service the model names but the person cannot reach is not offered', async () => {
  const h = createHarness({ apiOptions: { modelGateway: gatewayWith(() => chooses('highered.recruiting.campaign')) } })
  await grant(h, 'student-1', ['ai-context:guidance'])
  const done = await h.call('student-1', 'POST', '/v1/platform/ai/route', { body: { text: 'open the responder board' } })
  assert.equal(done.status, 200)
  assert.equal(done.body.service, null)
})

test('all-workspaces catalog scope allows workflow authors to target any workspace service', async () => {
  const h = createHarness({ apiOptions: { modelGateway: gatewayWith(() => chooses('highered.recruiting.campaign')) } })
  await grant(h, 'author-1', ['ai-context:guidance'])
  const done = await h.call('author-1', 'POST', '/v1/platform/ai/route', { body: { text: 'create a recruiting campaign workflow', catalogScope: 'all-workspaces' } })
  assert.equal(done.status, 200)
  assert.equal(done.body.service.workUnitId, 'highered.recruiting.campaign')
})

test('all-workspaces catalog scope is ignored for non-authorized roles', async () => {
  const h = createHarness({ apiOptions: { modelGateway: gatewayWith(() => chooses('highered.recruiting.campaign')) } })
  await grant(h, 'student-1', ['ai-context:guidance'])
  const done = await h.call('student-1', 'POST', '/v1/platform/ai/route', { body: { text: 'open recruiting campaign tools', catalogScope: 'all-workspaces' } })
  assert.equal(done.status, 200)
  assert.equal(done.body.service, null)
})

test('audio needs voice consent first, then is transcribed and routed; the key never appears in a response', async () => {
  const seen = []
  const h = createHarness({
    apiOptions: {
      modelGateway: gatewayWith((path) => (path.endsWith('/audio/transcriptions') ? json({ text: 'change my plan', language: 'en' }) : chooses('highered.academics.academic-plan')), seen),
    },
  })
  const audio = Buffer.from('not really audio').toString('base64')
  const refused = await h.call('student-1', 'POST', '/v1/platform/ai/route', { body: { audio, mime: 'audio/webm' } })
  assert.equal(refused.status, 409)
  assert.deepEqual(refused.body.error.details.requiredConsents, ['ai-context:voice'])
  assert.equal(seen.length, 0)

  await grant(h, 'student-1', ['ai-context:voice', 'ai-context:guidance'])
  const done = await h.call('student-1', 'POST', '/v1/platform/ai/route', { body: { audio, mime: 'audio/webm' } })
  assert.equal(done.status, 200)
  assert.equal(done.body.transcript, 'change my plan')
  assert.equal(done.body.service.workUnitId, 'highered.academics.academic-plan')
  assert.equal(h.api.audit.query({ type: 'platform.ai_routed' })[0].event.payload.input, 'speech')
  assert.doesNotMatch(JSON.stringify(done.body), new RegExp(KEY))
})

test('voice consent alone transcribes but reads the words with the built-in rules', async () => {
  const seen = []
  const h = createHarness({ apiOptions: { modelGateway: gatewayWith((path) => (path.endsWith('/audio/transcriptions') ? json({ text: 'show my class schedule' }) : chooses('x')), seen) } })
  await grant(h, 'student-1', ['ai-context:voice'])
  const done = await h.call('student-1', 'POST', '/v1/platform/ai/route', { body: { audio: Buffer.from('a').toString('base64'), mime: 'audio/wav' } })
  assert.equal(done.status, 200)
  assert.equal(done.body.source, 'rules')
  assert.equal(seen.length, 1)
  assert.match(seen[0].url, /audio\/transcriptions/)
})

test('bad input is a 400, an unavailable model on audio is a 503, and nothing configured for audio is a 501', async () => {
  const h = createHarness({ apiOptions: { modelGateway: gatewayWith(() => json({}, 500)) } })
  await grant(h, 'student-1', ['ai-context:voice'])
  assert.equal((await h.call('student-1', 'POST', '/v1/platform/ai/route', { body: {} })).status, 400)
  assert.equal((await h.call('student-1', 'POST', '/v1/platform/ai/route', { body: { audio: '<x>', mime: 'audio/wav' } })).status, 400)
  assert.equal((await h.call('student-1', 'POST', '/v1/platform/ai/route', { body: { audio: Buffer.from('a').toString('base64'), mime: 'audio/wav' } })).status, 503)
  const none = createHarness()
  await grant(none, 'student-1', ['ai-context:voice'])
  assert.equal((await none.call('student-1', 'POST', '/v1/platform/ai/route', { body: { audio: Buffer.from('a').toString('base64'), mime: 'audio/wav' } })).status, 501)
})

test('only an administrator or auditor can see how the models are set up, and the key is not in it', async () => {
  const h = createHarness({ apiOptions: { modelGateway: gatewayWith(() => json({})) } })
  assert.equal((await h.call('student-1', 'GET', '/v1/platform/ai')).status, 403)
  const seen = await h.call('auditor-1', 'GET', '/v1/platform/ai')
  assert.equal(seen.status, 200)
  assert.deepEqual(seen.body.connections.map((item) => item.role), ['primary'])
  assert.doesNotMatch(JSON.stringify(seen.body), new RegExp(KEY))
  assert.equal((await h.call('admin-1', 'GET', '/v1/platform/ai')).status, 200)
})
