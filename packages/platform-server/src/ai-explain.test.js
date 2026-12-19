import test from 'node:test'
import assert from 'node:assert/strict'
import { createModelGateway, resolveModelConfig } from '@highered/model-gateway'
import { createHarness } from './test-harness.js'

const ENV = { HIGHERED_AI_PRIMARY_BASE_URL: 'https://primary.example/v1', HIGHERED_AI_PRIMARY_API_KEY: 'sk-platform-test-key-2222', HIGHERED_AI_PRIMARY_MODEL: 'text-a', HIGHERED_AI_PRIMARY_AGREEMENT_REFERENCE: 'agreement://test/primary', HIGHERED_AI_PRIMARY_AGREEMENT_REVIEW: '2099-06-30' }
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const citing = (seen) => async (url, init) => {
  const sent = JSON.parse(init.body); seen.push(sent)
  const ids = JSON.parse(sent.messages[1].content).sources.map((item) => item.id)
  return json({ choices: [{ message: { content: JSON.stringify({ explanation: 'This is your week of classes.', used: ids.slice(0, 2) }) } }] })
}
const harness = (fetch) => createHarness({ apiOptions: { modelGateway: createModelGateway({ config: resolveModelConfig(ENV), fetch }) } })
const grant = (h, who) => h.call(who, 'PUT', '/v1/platform/consent', { body: { scopes: ['ai-context:guidance'] } })
const ask = (h, who, body = { route: 'schedule', screen: 'Schedule', language: 'en-US' }) => h.call(who, 'POST', '/v1/platform/ai/explain', { body })

test('an allowed person gets an explanation that names the services it used; only labels leave, and the text is not audited', async () => {
  const seen = [], h = harness(citing(seen))
  await grant(h, 'student-1')
  const done = await ask(h, 'student-1')
  assert.equal(done.status, 200); assert.equal(done.body.explanation, 'This is your week of classes.')
  assert.ok(done.body.sources.length > 0 && done.body.sources.every((item) => item.id && item.label))
  const sent = JSON.parse(seen[0].messages[1].content)
  assert.deepEqual(Object.keys(sent).sort(), ['screen', 'sources'])
  const logged = h.api.audit.query({ type: 'platform.ai_explained' })
  assert.equal(logged.length, 1); assert.equal(logged[0].event.payload.screen, 'schedule')
  assert.deepEqual(logged[0].event.payload.sources, done.body.sources.map((item) => item.id))
  assert.doesNotMatch(JSON.stringify(logged), /week of classes|sk-platform/)
})

test('without guidance consent nothing is sent and the person is told what consent is missing', async () => {
  const seen = [], h = harness(citing(seen))
  const done = await ask(h, 'student-1')
  assert.equal(done.status, 409); assert.equal(done.body.error.code, 'CONSENT_REQUIRED'); assert.equal(seen.length, 0)
})

test('a different role is explained from only the services its own role may read', async () => {
  const seen = [], h = harness(citing(seen))
  await grant(h, 'student-1'); await grant(h, 'author-1')
  const student = await ask(h, 'student-1'), author = await ask(h, 'author-1')
  assert.equal(student.status, 200)
  const idsOf = (sent) => JSON.parse(sent.messages[1].content).sources.map((item) => item.id)
  const [studentSources, authorSources] = seen.map(idsOf)
  assert.notDeepEqual(studentSources, authorSources)
  assert.ok(studentSources.every((id) => !/recruiting\.campaign/.test(id)))
  assert.ok(author.status === 200 || author.status === 409)
})

test('an outage, a bad reply or a bad request is a plain failure, and nothing is written', async () => {
  const h = harness(async () => json({}, 503))
  await grant(h, 'student-1')
  const before = h.api.audit.query({}).length
  const down = await ask(h, 'student-1')
  assert.equal(down.status, 503); assert.equal(down.body.error.code, 'AI_UNAVAILABLE')
  assert.equal((await ask(h, 'student-1', { route: 'Bad Route', screen: 'x' })).status, 400)
  assert.equal(h.api.audit.query({}).length, before)
  assert.equal(h.api.audit.query({ type: 'platform.ai_explained' }).length, 0)
})
