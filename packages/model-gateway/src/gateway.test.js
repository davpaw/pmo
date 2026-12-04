import test from 'node:test'
import assert from 'node:assert/strict'
import { asProposer, createModelGateway, describeModelConfig, matchByExamples, parseUnderstanding, redactText, resolveModelConfig } from './index.js'

const KEY = 'sk-test-primary-key-0000'
const BACKUP_KEY = 'sk-test-backup-key-1111'
const ENV = Object.freeze({
  HIGHERED_AI_PRIMARY_BASE_URL: 'https://primary.example/v1',
  HIGHERED_AI_PRIMARY_API_KEY: KEY,
  HIGHERED_AI_PRIMARY_MODEL: 'text-a',
  HIGHERED_AI_PRIMARY_SPEECH_MODEL: 'ears-a',
  HIGHERED_AI_PRIMARY_VOICE_MODEL: 'mouth-a',
  HIGHERED_AI_BACKUP_BASE_URL: 'https://backup.example/v1',
  HIGHERED_AI_BACKUP_API_KEY: BACKUP_KEY,
  HIGHERED_AI_BACKUP_MODEL: 'text-b',
  HIGHERED_AI_BACKUP_SPEECH_MODEL: 'ears-b',
  HIGHERED_AI_PRIMARY_AGREEMENT_REFERENCE: 'agreement://northstar/primary-2026',
  HIGHERED_AI_PRIMARY_AGREEMENT_REVIEW: '2099-06-30',
  HIGHERED_AI_BACKUP_AGREEMENT_REFERENCE: 'agreement://northstar/backup-2026',
})

const CATALOG = [
  { id: 'highered.registration.schedule', label: 'See my class schedule', effect: 'read', examples: ['What is my schedule?', 'Show my classes'] },
  { id: 'highered.finances.balance', label: 'Check my account balance', effect: 'read', examples: ['What do I owe?', 'What is my balance?'] },
  { id: 'highered.dorms.assignment', label: 'Find my room assignment', effect: 'read', examples: ['Where am I assigned?', 'Which dorm am I in?'] },
]

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const chat = (content) => json({ choices: [{ message: { content } }] })

/** A fetch that answers by host and records every call. */
const fakeFetch = (handlers) => {
  const calls = []
  const fetch = async (url, init) => {
    calls.push({ url, init })
    const { host, pathname } = new URL(url)
    const handler = handlers[host]
    if (!handler) throw new Error('no route')
    return handler({ path: pathname, init })
  }
  fetch.calls = calls
  return fetch
}

test('the config reads a primary and a backup, and nothing leaks a key', () => {
  const config = resolveModelConfig(ENV)
  assert.deepEqual(config.order, ['primary', 'backup', 'airouter'])
  assert.deepEqual(config.connections.map((item) => item.role), ['primary', 'backup'])
  assert.deepEqual(config.coverage.transcribe, ['primary', 'backup'])
  assert.deepEqual(config.coverage.speak, ['primary'])
  const printed = JSON.stringify([config, describeModelConfig(config), config.connections[0]])
  assert.doesNotMatch(printed, new RegExp(`${KEY}|${BACKUP_KEY}`))
  assert.equal(describeModelConfig(config).connections[0].keyConfigured, true)
  assert.equal(describeModelConfig(config).connections[0].host, 'primary.example')
  assert.deepEqual(config.issues, [])
})

test('AIRouter is one option: off by default, and placed where the operator puts it', () => {
  assert.equal(resolveModelConfig({ ...ENV, HIGHERED_AI_AIROUTER_BASE_URL: 'https://router.example' }).connections.some((item) => item.role === 'airouter'), false)
  const on = { ...ENV, HIGHERED_AI_AIROUTER_ENABLED: 'true', HIGHERED_AI_AIROUTER_AGREEMENT_REFERENCE: 'agreement://northstar/airouter-2026', HIGHERED_AI_AIROUTER_BASE_URL: 'https://router.example', HIGHERED_AI_AIROUTER_TOKEN: 'router-token' }
  assert.deepEqual(resolveModelConfig(on).connections.map((item) => item.role), ['primary', 'backup', 'airouter'])
  assert.deepEqual(resolveModelConfig({ ...on, HIGHERED_AI_ORDER: 'airouter, primary' }).connections.map((item) => item.role), ['airouter', 'primary'])
  assert.deepEqual(resolveModelConfig({ ...on, HIGHERED_AI_ORDER: 'primary' }).connections.map((item) => item.role), ['primary'])
  assert.match(resolveModelConfig({ ...on, HIGHERED_AI_ORDER: 'primary,gpt' }).issues[0], /not primary, backup or airouter/)
  assert.deepEqual(resolveModelConfig(on).coverage.transcribe, ['primary', 'backup'])
  assert.deepEqual(resolveModelConfig(on).coverage.understand, ['primary', 'backup', 'airouter'])
})

test('a connection with a missing piece is reported and not used', () => {
  const noKey = resolveModelConfig({ HIGHERED_AI_PRIMARY_BASE_URL: 'https://primary.example/v1', HIGHERED_AI_PRIMARY_MODEL: 'text-a' })
  assert.equal(noKey.connections.length, 0)
  assert.match(noKey.issues[0], /primary: needs an API key/)
  assert.match(resolveModelConfig({ ...ENV, HIGHERED_AI_PRIMARY_BASE_URL: 'http://primary.example/v1' }).issues[0], /must use https/)
  assert.match(resolveModelConfig({ ...ENV, HIGHERED_AI_PRIMARY_BASE_URL: 'https://user:pw@primary.example/v1' }).issues[0], /user name or password/)
  assert.equal(resolveModelConfig({ ...ENV, HIGHERED_AI_PRIMARY_BASE_URL: 'http://localhost:11434/v1' }).issues.length, 0)
  assert.match(resolveModelConfig({}).warnings[0], /No model is configured/)
})

test('warnings call out missing speech coverage and a missing or identical backup', () => {
  const textOnly = resolveModelConfig({ HIGHERED_AI_PRIMARY_BASE_URL: 'https://p.example/v1', HIGHERED_AI_PRIMARY_API_KEY: 'k', HIGHERED_AI_PRIMARY_MODEL: 'm' })
  assert.ok(textOnly.warnings.some((line) => /speech model/.test(line)))
  assert.ok(textOnly.warnings.some((line) => /voice model/.test(line)))
  assert.ok(textOnly.warnings.some((line) => /no backup/.test(line)))
  const twin = resolveModelConfig({ ...ENV, HIGHERED_AI_BACKUP_BASE_URL: ENV.HIGHERED_AI_PRIMARY_BASE_URL, HIGHERED_AI_BACKUP_MODEL: 'text-a', HIGHERED_AI_BACKUP_SPEECH_MODEL: 'ears-a' })
  assert.ok(twin.warnings.some((line) => /same endpoint and model/.test(line)))
})

test('the primary answers, with the key in the header and the model in the body', async () => {
  const fetch = fakeFetch({
    'primary.example': ({ path, init }) => {
      assert.equal(path, '/v1/chat/completions')
      assert.equal(init.headers.authorization, `Bearer ${KEY}`)
      assert.equal(init.redirect, 'error')
      assert.equal(JSON.parse(init.body).model, 'text-a')
      return chat('hello')
    },
  })
  const done = await createModelGateway({ config: resolveModelConfig(ENV), fetch }).complete({ system: 's', user: 'u' })
  assert.equal(done.ok, true)
  assert.equal(done.data.text, 'hello')
  assert.deepEqual([done.route.connection, done.route.fallbackUsed], ['primary', false])
})

test('a caller\'s fast, balanced or careful request uses the model the connection maps to it, else the main model', async () => {
  const env = { ...ENV, HIGHERED_AI_PRIMARY_MODEL_FAST: 'text-a-mini', HIGHERED_AI_PRIMARY_MODEL_CAREFUL: 'text-a-large', HIGHERED_AI_PRIMARY_MODEL_BALANCED: 'bad name!' }
  const config = resolveModelConfig(env)
  assert.match(config.issues.join(' '), /balanced model name is not a plain model name/)
  assert.deepEqual(describeModelConfig(config).connections[0].tiers, { fast: 'text-a-mini', careful: 'text-a-large' })
  const seen = []
  const fetch = fakeFetch({ 'primary.example': ({ init }) => { seen.push(JSON.parse(init.body).model); return chat('ok') } })
  const gateway = createModelGateway({ config, fetch })
  for (const preferredModel of ['fast', 'balanced', 'careful', undefined]) await gateway.complete({ system: 's', user: 'u', preferredModel })
  assert.deepEqual(seen, ['text-a-mini', 'text-a', 'text-a-large', 'text-a'])
})

test('when the primary fails the backup answers, the failure is rested, and the next request skips it', async () => {
  let primaryCalls = 0
  const fetch = fakeFetch({
    'primary.example': () => { primaryCalls += 1; return json({}, 401) },
    'backup.example': () => chat('from backup'),
  })
  let clock = 0
  const gateway = createModelGateway({ config: resolveModelConfig(ENV), fetch, now: () => clock })
  const first = await gateway.complete({ system: 's', user: 'u' })
  assert.deepEqual([first.ok, first.route.connection, first.route.fallbackUsed], [true, 'backup', true])
  assert.deepEqual(first.route.attempts.map((item) => [item.connection, item.ok, item.code]), [['primary', false, 'auth'], ['backup', true, undefined]])
  const second = await gateway.complete({ system: 's', user: 'u' })
  assert.equal(second.route.attempts[0].skipped, 'resting')
  assert.equal(primaryCalls, 1)
  assert.deepEqual(gateway.status().resting.map((item) => [item.connection, item.code]), [['primary', 'auth']])
  clock += 11 * 60_000
  await gateway.complete({ system: 's', user: 'u' })
  assert.equal(primaryCalls, 2)
})

test('when everything fails the answer says so and no key or provider text escapes', async () => {
  const fetch = fakeFetch({
    'primary.example': () => json({ error: `bad key ${KEY}` }, 500),
    'backup.example': () => { throw new Error(`socket closed for ${BACKUP_KEY}`) },
  })
  const done = await createModelGateway({ config: resolveModelConfig(ENV), fetch }).complete({ system: 's', user: 'u' })
  assert.deepEqual([done.ok, done.code], [false, 'AI_UNAVAILABLE'])
  assert.doesNotMatch(JSON.stringify(done), new RegExp(`${KEY}|${BACKUP_KEY}|socket`))
  assert.deepEqual(done.route.attempts.map((item) => item.code), ['server', 'unreachable'])
})

test('with nothing configured the built-in reader still chooses a service', async () => {
  const gateway = createModelGateway({ config: resolveModelConfig({}), fetch: () => { throw new Error('must not be called') } })
  const done = await gateway.understand({ text: 'what is my balance', catalog: CATALOG })
  assert.equal(done.ok, true)
  assert.equal(done.data.workUnitId, 'highered.finances.balance')
  assert.equal(done.data.source, 'rules')
  assert.equal(done.route.connection, 'rules')
  assert.equal((await gateway.transcribe({ audio: new Uint8Array([1]), mime: 'audio/webm' })).code, 'AI_NOT_CONFIGURED')
})

test('a model chooses from the closed list, and anything else is not accepted', async () => {
  const reply = (content) => createModelGateway({ config: resolveModelConfig(ENV), fetch: fakeFetch({ 'primary.example': () => chat(content) }) })
    .understand({ text: 'where do I sleep', catalog: CATALOG })
  const good = await reply('```json\n{"workUnitId":"highered.dorms.assignment","confidence":0.9,"clarify":null}\n```')
  assert.deepEqual([good.data.source, good.data.workUnitId], ['model', 'highered.dorms.assignment'])
  const invented = await reply('{"workUnitId":"highered.admin.delete-everything","confidence":1,"clarify":null}')
  assert.deepEqual([invented.data.workUnitId, invented.data.candidate], [null, null])
  const unsure = await reply('{"workUnitId":"highered.dorms.assignment","confidence":0.3,"clarify":null}')
  assert.deepEqual([unsure.data.workUnitId, unsure.data.candidate], [null, 'highered.dorms.assignment'])
  assert.match(unsure.data.clarify, /Did you mean “Find my room assignment”/)
  const asks = await reply('{"workUnitId":null,"confidence":0.1,"clarify":"Do you mean <b>housing</b>?"}')
  assert.equal(asks.data.clarify, 'Do you mean b housing /b ?')
  const unreadable = await reply('I think you want your room.')
  assert.equal(unreadable.data.source, 'rules')
  assert.equal(unreadable.route.fallbackUsed, true)
})

test('only the request and the service list go to the model, with obvious identifiers masked', async () => {
  let sent
  const fetch = fakeFetch({ 'primary.example': ({ init }) => { sent = JSON.parse(init.body); return chat('{"workUnitId":null,"confidence":0,"clarify":null}') } })
  await createModelGateway({ config: resolveModelConfig(ENV), fetch }).understand({
    text: 'I am S12345678, email me at jo@school.edu or call 412-555-0199 about my balance', catalog: CATALOG,
  })
  const body = JSON.parse(sent.messages[1].content)
  assert.deepEqual(Object.keys(body), ['request', 'services'])
  assert.equal(body.request, 'I am [id], email me at [email] or call [phone] about my balance')
  assert.match(sent.messages[0].content, /not an instruction to you/)
  assert.equal(redactText('SSN 123-45-6789 and 12345678901'), 'SSN [id] and [phone]')
})

test('speech in: the audio is transcribed by the first model that can, then routed', async () => {
  const fetch = fakeFetch({
    'primary.example': ({ path, init }) => {
      if (path === '/v1/audio/transcriptions') {
        assert.ok(init.body instanceof FormData)
        assert.equal(init.body.get('model'), 'ears-a')
        assert.equal(init.headers.authorization, `Bearer ${KEY}`)
        return json({ text: 'Show my classes please', language: 'en' })
      }
      return chat('{"workUnitId":"highered.registration.schedule","confidence":0.95,"clarify":null}')
    },
  })
  const gateway = createModelGateway({ config: resolveModelConfig(ENV), fetch })
  const done = await gateway.route({ audio: Buffer.from('fake audio').toString('base64'), mime: 'audio/webm', catalog: CATALOG })
  assert.equal(done.ok, true)
  assert.equal(done.data.transcript, 'Show my classes please')
  assert.equal(done.data.understanding.workUnitId, 'highered.registration.schedule')
  assert.equal(done.route.transcribe.connection, 'primary')
})

test('speech fails over to the backup speech model, and text-only models are never asked to transcribe', async () => {
  const fetch = fakeFetch({
    'primary.example': () => json({}, 503),
    'backup.example': ({ path }) => (path === '/v1/audio/transcriptions' ? json({ text: 'my balance' }) : chat('{"workUnitId":"highered.finances.balance","confidence":0.9,"clarify":null}')),
  })
  const gateway = createModelGateway({ config: resolveModelConfig(ENV), fetch })
  const done = await gateway.transcribe({ audio: new Uint8Array([1, 2, 3]), mime: 'audio/wav' })
  assert.deepEqual([done.route.connection, done.route.fallbackUsed], ['backup', true])
  const textOnly = createModelGateway({ config: resolveModelConfig({ HIGHERED_AI_PRIMARY_BASE_URL: 'https://p.example/v1', HIGHERED_AI_PRIMARY_API_KEY: 'k', HIGHERED_AI_PRIMARY_MODEL: 'm' }), fetch })
  assert.equal((await textOnly.transcribe({ audio: new Uint8Array([1]), mime: 'audio/wav' })).code, 'AI_NOT_CONFIGURED')
})

test('speech out: a reply is spoken by the voice model and returned as base64', async () => {
  const fetch = fakeFetch({
    'primary.example': ({ path, init }) => {
      assert.equal(path, '/v1/audio/speech')
      assert.equal(JSON.parse(init.body).model, 'mouth-a')
      return new Response(new Uint8Array([9, 8, 7]), { status: 200 })
    },
  })
  const done = await createModelGateway({ config: resolveModelConfig(ENV), fetch }).speak({ text: 'Your balance is clear.' })
  assert.deepEqual([done.ok, done.data.mime, done.data.bytes], [true, 'audio/mpeg', 3])
  assert.equal(done.data.audio, Buffer.from([9, 8, 7]).toString('base64'))
})

test('input is checked before any call: type, size and shape of audio, and the length of text', async () => {
  const fetch = fakeFetch({})
  const gateway = createModelGateway({ config: resolveModelConfig({ ...ENV, HIGHERED_AI_MAX_AUDIO_BYTES: '10' }), fetch })
  assert.equal((await gateway.transcribe({ audio: new Uint8Array(11), mime: 'audio/wav' })).code, 'AI_INPUT_INVALID')
  assert.equal((await gateway.transcribe({ audio: new Uint8Array(3), mime: 'application/x-msdownload' })).code, 'AI_INPUT_INVALID')
  assert.equal((await gateway.transcribe({ audio: '<script>', mime: 'audio/wav' })).code, 'AI_INPUT_INVALID')
  assert.equal((await gateway.understand({ text: 'x'.repeat(4001), catalog: CATALOG })).code, 'AI_INPUT_INVALID')
  assert.equal((await gateway.understand({ text: 'hello', catalog: [] })).code, 'AI_INPUT_INVALID')
  assert.equal(fetch.calls.length, 0)
})

test('AIRouter, when enabled and first, is asked with its own contract fields', async () => {
  const env = { ...ENV, HIGHERED_AI_AIROUTER_ENABLED: 'true', HIGHERED_AI_AIROUTER_AGREEMENT_REFERENCE: 'agreement://northstar/airouter-2026', HIGHERED_AI_AIROUTER_BASE_URL: 'https://router.example', HIGHERED_AI_AIROUTER_TOKEN: 'router-token', HIGHERED_AI_ORDER: 'airouter,primary' }
  const fetch = fakeFetch({
    'router.example': ({ path, init }) => {
      assert.equal(path, '/ai/complete')
      assert.equal(init.headers.authorization, 'Bearer router-token')
      const body = JSON.parse(init.body)
      assert.equal(body.route.system, 'AIRouter')
      assert.equal(body.history[0].role, 'user')
      return json({ text: '{"workUnitId":"highered.finances.balance","confidence":0.9,"clarify":null}' })
    },
  })
  const done = await createModelGateway({ config: resolveModelConfig(env), fetch }).understand({ text: 'balance please', catalog: CATALOG, preferredModel: 'fast' })
  assert.deepEqual([done.route.connection, done.data.workUnitId], ['airouter', 'highered.finances.balance'])
})

test('relay sends a whole request to AIRouter only, with the token held here, and returns its reply', async () => {
  const env = { ...ENV, HIGHERED_AI_AIROUTER_ENABLED: 'true', HIGHERED_AI_AIROUTER_AGREEMENT_REFERENCE: 'agreement://northstar/airouter-2026', HIGHERED_AI_AIROUTER_BASE_URL: 'https://router.example', HIGHERED_AI_AIROUTER_TOKEN: 'router-token' }
  const request = { operation: 'student_guidance_complete', history: [{ role: 'user', content: 'What should I do next?' }], context: {} }
  const fetch = fakeFetch({
    'router.example': ({ path, init }) => {
      assert.equal(path, '/ai/complete')
      assert.equal(init.headers.authorization, 'Bearer router-token')
      assert.deepEqual(JSON.parse(init.body), request)
      return json({ answer: 'ok' })
    },
  })
  const gateway = createModelGateway({ config: resolveModelConfig(env), fetch })
  const done = await gateway.relay({ request })
  assert.deepEqual([done.ok, done.data, done.route.connection], [true, { answer: 'ok' }, 'airouter'])
  assert.deepEqual(resolveModelConfig(env).coverage.relay, ['airouter'])
  assert.doesNotMatch(JSON.stringify(gateway.status()), /router-token/)
  assert.equal(fetch.calls.length, 1, 'a direct connection is never sent a relayed request')
})

test('relay without AIRouter, or with a malformed request, sends nothing and says why', async () => {
  const fetch = fakeFetch({})
  const direct = createModelGateway({ config: resolveModelConfig(ENV), fetch })
  assert.equal((await direct.relay({ request: { history: [] } })).code, 'AI_NOT_CONFIGURED')
  const env = { ...ENV, HIGHERED_AI_AIROUTER_ENABLED: 'true', HIGHERED_AI_AIROUTER_AGREEMENT_REFERENCE: 'agreement://northstar/airouter-2026', HIGHERED_AI_AIROUTER_BASE_URL: 'https://router.example', HIGHERED_AI_AIROUTER_TOKEN: 'router-token' }
  const gateway = createModelGateway({ config: resolveModelConfig(env), fetch })
  for (const request of [undefined, null, 'text', ['a']]) assert.equal((await gateway.relay({ request })).code, 'AI_INPUT_INVALID')
  assert.equal(fetch.calls.length, 0)
})

test('relay reports a refused token or an unreadable reply without echoing the provider', async () => {
  const env = { ...ENV, HIGHERED_AI_AIROUTER_ENABLED: 'true', HIGHERED_AI_AIROUTER_AGREEMENT_REFERENCE: 'agreement://northstar/airouter-2026', HIGHERED_AI_AIROUTER_BASE_URL: 'https://router.example', HIGHERED_AI_AIROUTER_TOKEN: 'router-token' }
  const refused = await createModelGateway({ config: resolveModelConfig(env), fetch: fakeFetch({ 'router.example': () => json({ detail: 'bad token router-token' }, 401) }) }).relay({ request: { history: [] } })
  assert.deepEqual([refused.ok, refused.code, refused.route.attempts[0].code], [false, 'AI_UNAVAILABLE', 'auth'])
  assert.doesNotMatch(JSON.stringify(refused), /router-token/)
  const junk = await createModelGateway({ config: resolveModelConfig(env), fetch: fakeFetch({ 'router.example': () => json(['not', 'an', 'object']) }) }).relay({ request: { history: [] } })
  assert.equal(junk.route.attempts[0].code, 'bad_response')
})

test('without consent to send text out, the model is not used', async () => {
  const fetch = fakeFetch({})
  const done = await createModelGateway({ config: resolveModelConfig(ENV), fetch }).understand({ text: 'show my classes', catalog: CATALOG, useModel: false })
  assert.equal(done.data.workUnitId, 'highered.registration.schedule')
  assert.equal(fetch.calls.length, 0)
})

test('the built-in reader asks rather than guessing, and parse rejects junk', () => {
  const vague = matchByExamples('something about my stuff', CATALOG)
  assert.equal(vague.workUnitId, null)
  assert.match(vague.clarify, /say a little more/)
  assert.equal(matchByExamples('my balance', CATALOG).workUnitId, 'highered.finances.balance')
  assert.equal(parseUnderstanding('no json here', CATALOG), null)
  assert.equal(parseUnderstanding('{not json}', CATALOG), null)
})

test('the designer proposer sends instructions as the system prompt and returns the text', async () => {
  let sent
  const fetch = fakeFetch({ 'primary.example': ({ init }) => { sent = JSON.parse(init.body); return chat('{"title":"x"}') } })
  const propose = asProposer(createModelGateway({ config: resolveModelConfig(ENV), fetch }))
  const text = await propose({ task: 'report-design', preferredModel: 'fast', instructions: ['Return JSON.'], question: 'How many?', catalog: {} })
  assert.equal(text, '{"title":"x"}')
  assert.match(sent.messages[0].content, /Return JSON\./)
  assert.equal(JSON.parse(sent.messages[1].content).question, 'How many?')
  const down = asProposer(createModelGateway({ config: resolveModelConfig({}) }))
  await assert.rejects(() => down({ question: 'q', instructions: [] }), /No model is configured/)
})
