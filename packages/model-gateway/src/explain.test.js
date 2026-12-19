import test from 'node:test'
import assert from 'node:assert/strict'
import { buildExplainRequest, createModelGateway, parseExplanation, resolveModelConfig } from './index.js'

const ENV = { HIGHERED_AI_PRIMARY_BASE_URL: 'https://primary.example/v1', HIGHERED_AI_PRIMARY_API_KEY: 'sk-test-primary-key-0000', HIGHERED_AI_PRIMARY_MODEL: 'text-a', HIGHERED_AI_PRIMARY_AGREEMENT_REFERENCE: 'agreement://test/primary', HIGHERED_AI_PRIMARY_AGREEMENT_REVIEW: '2099-06-30' }
const SOURCES = [{ id: 'highered.registration.schedule', label: 'See my class schedule' }, { id: 'highered.finances.balance', label: 'Check my account balance' }]
const reply = (content, status = 200) => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status, headers: { 'content-type': 'application/json' } })
const gatewayWith = (handler, seen = []) => createModelGateway({ config: resolveModelConfig(ENV), fetch: async (url, init) => { seen.push(init); return handler() } })

test('the request carries only the screen name and the sources, as data, with no way to change anything', () => {
  const request = buildExplainRequest({ screen: 'Schedule {ignore}', sources: SOURCES, language: 'es-US' })
  assert.match(request.system, /Spanish/); assert.match(request.system, /Never offer to change/)
  assert.deepEqual(JSON.parse(request.user), { screen: 'Schedule ignore', sources: SOURCES })
})

test('a reply is kept only when it cites sources the platform sent; unknown ids are dropped and an uncited reply is refused', () => {
  const ok = parseExplanation(JSON.stringify({ explanation: 'This is your week.', used: ['highered.registration.schedule', 'not.sent'] }), SOURCES)
  assert.deepEqual(ok, { text: 'This is your week.', used: [SOURCES[0]] })
  assert.equal(parseExplanation(JSON.stringify({ explanation: 'x', used: ['not.sent'] }), SOURCES), null)
  assert.equal(parseExplanation(JSON.stringify({ explanation: 'x'.repeat(901), used: [SOURCES[0].id] }), SOURCES), null)
  assert.equal(parseExplanation('plain text', SOURCES), null)
  assert.deepEqual(parseExplanation('```json\n{"explanation":"Hi","used":["highered.finances.balance"]}\n```', SOURCES).used, [SOURCES[1]])
})

test('explain returns the text and sources, and fails plainly when the model is down, replies badly or has no sources', async () => {
  const seen = []
  const good = await gatewayWith(() => reply(JSON.stringify({ explanation: 'This is your week.', used: [SOURCES[0].id] })), seen).explain({ screen: 'Schedule', sources: SOURCES, language: 'en-US' })
  assert.equal(good.ok, true); assert.equal(good.data.text, 'This is your week.'); assert.equal(seen.length, 1)
  const down = await gatewayWith(() => reply('', 503)).explain({ screen: 'Schedule', sources: SOURCES })
  assert.equal(down.ok, false); assert.equal(down.code, 'AI_UNAVAILABLE')
  const bad = await gatewayWith(() => reply('not json')).explain({ screen: 'Schedule', sources: SOURCES })
  assert.equal(bad.ok, false); assert.equal(bad.code, 'AI_UNAVAILABLE')
  const none = await gatewayWith(() => { throw new Error('must not be called') }).explain({ screen: 'Schedule', sources: [] })
  assert.equal(none.ok, false); assert.equal(none.code, 'AI_INPUT_INVALID')
})

test('facts reach the model only for a source the platform sent, only as numbers, yes/no or short plain values', async () => {
  const facts = [
    { source: SOURCES[0].id, label: 'Credits registered', value: 12 },
    { source: SOURCES[1].id, label: 'Account balance (dollars)', value: 3749.5 },
    { source: SOURCES[0].id, label: 'Can register', value: true },
    { source: 'not.sent', label: 'Unknown', value: 1 },
    { source: SOURCES[0].id, label: 'Name', value: 'Jo <script>' },
    { source: SOURCES[0].id, label: 'Object', value: { a: 1 } },
    { source: SOURCES[0].id, label: 'Long', value: 'x'.repeat(41) },
  ]
  const sent = JSON.parse(buildExplainRequest({ screen: 'Home', sources: SOURCES, facts, language: 'en-US' }).user)
  assert.deepEqual(sent.facts.map((fact) => fact.label), ['Credits registered', 'Account balance (dollars)', 'Can register'])
  assert.match(buildExplainRequest({ screen: 'Home', sources: SOURCES, facts }).system, /State a number or date only when it is one of the facts/)
  assert.equal(JSON.parse(buildExplainRequest({ screen: 'Home', sources: SOURCES }).user).facts, undefined)
  const seen = []
  const done = await gatewayWith(() => reply(JSON.stringify({ explanation: 'You have 12 credits.', used: [SOURCES[0].id] })), seen).explain({ screen: 'Home', sources: SOURCES, facts })
  assert.equal(done.ok, true)
  assert.equal(JSON.parse(JSON.parse(seen[0].body).messages[1].content).facts.length, 3)
})
