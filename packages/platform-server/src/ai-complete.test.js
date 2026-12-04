import test from 'node:test'
import assert from 'node:assert/strict'
import { createModelGateway, resolveModelConfig } from '@highered/model-gateway'
import { createHarness } from './test-harness.js'

const TOKEN = 'airouter-secret-token-3333'
const ENV = {
  HIGHERED_AI_AIROUTER_ENABLED: 'true',
  HIGHERED_AI_AIROUTER_BASE_URL: 'https://router.example',
  HIGHERED_AI_AIROUTER_TOKEN: TOKEN,
  HIGHERED_AI_AIROUTER_AGREEMENT_REFERENCE: 'agreement://test/airouter',
}
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const student = {
  persona: 'Full-time student',
  roles: ['student-full'],
  visibleModules: ['Registration', 'Finances'],
  liveStatus: { studyLoad: 'Full-time', financialAid: 'Active', workStudy: true },
  schedulePreferences: { earliestClassTime: '9:00 AM' },
}
/** The shape of a browser request: operational fields, the person's context, a question and a claimed profile. */
const payload = (task = 'general_guidance') => ({
  operation: 'student_guidance_complete',
  reason: 'Complete a governed student conversational turn.',
  systemPrompt: 'Stay inside student management.',
  task: 'text_analysis',
  route: { system: 'AIRouter', operation: 'student_guidance_complete' },
  history: [{ role: 'user', content: 'What should I do next?' }],
  context: { ...structuredClone(student), higherEdTask: task },
  clientProfile: { id: 'student-full', persona: student.persona, roles: student.roles },
})
const grant = (h, who, scopes) => h.call(who, 'PUT', '/v1/platform/consent', { body: { scopes } })

/** A harness whose AIRouter is a function; `seen` collects what reached it. */
const setup = (handler = () => json({ message: 'Here is what to do next.' }), env = ENV) => {
  const seen = []
  const modelGateway = createModelGateway({
    config: resolveModelConfig(env),
    fetch: async (url, init) => { seen.push({ url, init, body: JSON.parse(init.body) }); return handler(new URL(url).pathname, init) },
  })
  return { h: createHarness({ apiOptions: { modelGateway } }), seen }
}
const complete = (h, who, request) => h.call(who, 'POST', '/v1/platform/ai/complete', { body: request })

test('the platform holds the token: AIRouter gets it in a header, and the reply carries no trace of it', async () => {
  const { h, seen } = setup()
  const done = await complete(h, 'student-1', payload())
  assert.equal(done.status, 200)
  assert.deepEqual(done.body, { message: 'Here is what to do next.' })
  assert.equal(seen.length, 1)
  assert.equal(seen[0].init.headers.authorization, `Bearer ${TOKEN}`)
  assert.equal(seen[0].url, 'https://router.example/ai/complete')
  assert.doesNotMatch(JSON.stringify(done.body), new RegExp(TOKEN))
})

test('with no consent on the server only operational context leaves, whatever the page claims', async () => {
  const { h, seen } = setup()
  const request = { ...payload(), consentScopes: ['ai-context:financial', 'ai-context:identity'] }
  const done = await complete(h, 'student-1', request)
  assert.equal(done.status, 200)
  assert.deepEqual(Object.keys(seen[0].body.context).sort(), ['persona', 'roles', 'visibleModules'])
  assert.equal(seen[0].body.clientProfile.id, 'withheld')
  assert.doesNotMatch(JSON.stringify(seen[0].body), /Active|BIO-220|workStudy|"id":"student-full"|ai-context/)
  assert.ok(h.api.audit.query({ type: 'platform.ai_completed' })[0].event.payload.withheld.some((item) => item.path === 'liveStatus.financialAid' && item.reason === 'consent_required'))
})

test('consent held on the server releases its own class, and the person is the signed-in one', async () => {
  const { h, seen } = setup()
  await grant(h, 'student-1', ['ai-context:financial', 'ai-context:identity'])
  const done = await complete(h, 'student-1', payload())
  assert.equal(done.status, 200)
  assert.equal(seen[0].body.context.liveStatus.financialAid, 'Active')
  assert.equal(seen[0].body.context.liveStatus.studyLoad, undefined)
  assert.equal(seen[0].body.clientProfile.id, 'student-1')
})

test('a request that names a protected record is refused, nothing is sent, and the refusal is logged without the text', async () => {
  const { h, seen } = setup()
  await grant(h, 'student-1', ['ai-context:guidance', 'ai-context:schedule'])
  const request = payload()
  request.context.schedulePreferences = { ...request.context.schedulePreferences, therapyDay: 'Tuesday' }
  request.history = [{ role: 'user', content: 'please remember my diagnosis is private' }]
  const done = await complete(h, 'student-1', request)
  assert.equal(done.status, 422)
  assert.equal(done.body.error.code, 'RESTRICTED_FIELD')
  assert.equal(seen.length, 0)
  const logged = h.api.audit.query({ type: 'platform.ai_refused' })
  assert.equal(logged.length, 1)
  assert.deepEqual(logged[0].event.payload.paths, ['schedulePreferences.therapyDay'])
  assert.doesNotMatch(JSON.stringify(logged), /Tuesday|diagnosis|therapy day/)
  assert.equal(h.api.audit.query({ type: 'platform.ai_completed' }).length, 0)
})

test('an answered request is logged with what was sent and withheld, never the text or the token', async () => {
  const { h } = setup()
  await grant(h, 'student-1', ['ai-context:guidance'])
  await complete(h, 'student-1', payload('billing_help'))
  const logged = h.api.audit.query({ type: 'platform.ai_completed' })
  assert.equal(logged.length, 1)
  const entry = logged[0].event.payload
  assert.deepEqual([entry.outcome, entry.connection], ['answered', 'airouter'])
  assert.deepEqual(entry.egress.consentScopes, ['ai-context:guidance'])
  assert.ok(entry.withheldCount > 0)
  assert.ok(entry.withheld.every((item) => typeof item.path === 'string' && typeof item.reason === 'string'))
  assert.doesNotMatch(JSON.stringify(logged), new RegExp(`${TOKEN}|What should I do next|Here is what to do next`))
})

test('a request that is not an object is not sent', async () => {
  const { h, seen } = setup()
  for (const request of [undefined, {}, ['a']]) assert.equal((await complete(h, 'student-1', request)).status, 400)
  assert.equal(seen.length, 0)
})

test('an unauthenticated caller is turned away and nothing is sent', async () => {
  const { h, seen } = setup()
  const done = await complete(h, null, payload())
  assert.equal(done.status, 401)
  assert.equal(seen.length, 0)
})

test('with no AIRouter connection the answer is "not configured", so the browser keeps its local answer', async () => {
  const { h, seen } = setup(undefined, {})
  const done = await complete(h, 'student-1', payload())
  assert.equal(done.status, 501)
  assert.equal(done.body.error.code, 'AI_NOT_CONFIGURED')
  assert.equal(seen.length, 0)
  assert.equal(h.api.audit.query({ type: 'platform.ai_completed' }).length, 0)
})

test('when AIRouter refuses the token the caller sees an unavailable service and the failure is logged', async () => {
  const { h } = setup(() => json({ detail: `bad token ${TOKEN}` }, 401))
  const done = await complete(h, 'student-1', payload())
  assert.equal(done.status, 503)
  assert.equal(done.body.error.code, 'AI_UNAVAILABLE')
  assert.doesNotMatch(JSON.stringify(done.body), new RegExp(TOKEN))
  assert.equal(h.api.audit.query({ type: 'platform.ai_completed' })[0].event.payload.outcome, 'failed')
})
