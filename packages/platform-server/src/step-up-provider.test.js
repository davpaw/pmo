import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_AIROUTER_PATH, STEP_UP_NOTICES, StepUpConfigError, stepUpProviderFromEnvironment } from './index.js'

const KEY = 'sk-test-provider-key-0001'
const direct = { HIGHERED_STEPUP_PROVIDER_URL: 'https://sms.example.edu/send', HIGHERED_STEPUP_PROVIDER_KEY: KEY }
const request = { actorId: 'registrar-1', channel: 'sms', code: '483920', challengeId: 'stepup-1', expiresAt: '2026-10-22T12:05:00.000Z', destination: '+15550101', language: 'es-MX' }
const NOW = Date.parse('2026-10-22T12:00:00.000Z')

/** A provider that records what it was sent and answers as told. */
const recorder = (answer = () => new Response('{"accepted":true}', { status: 200 })) => {
  const calls = []
  const fetchImpl = async (url, init) => { calls.push({ url, init, body: init?.body ? JSON.parse(init.body) : null }); return answer(url, init) }
  return { calls, fetchImpl }
}
const noModel = { complete: async () => ({ ok: false, code: 'AI_NOT_CONFIGURED' }) }
const modelSaying = (text, seen = []) => ({ complete: async (input) => { seen.push(input); return { ok: true, data: { text } } } })
const make = (env, extra = {}) => stepUpProviderFromEnvironment({ env, gateway: noModel, now: () => NOW, ...extra })

test('with no settings there is no provider and delivery fails closed', async () => {
  const provider = make({})
  assert.equal(provider.mode, 'off')
  assert.deepEqual(await provider.deliver(request), { ok: false, reason: 'provider_not_configured' })
  assert.deepEqual(provider.describe(), { mode: 'off', host: null, messageModel: null, keyConfigured: false })
})

test('half-set or wrong settings are refused at start', () => {
  assert.throws(() => make({ HIGHERED_STEPUP_PROVIDER_URL: direct.HIGHERED_STEPUP_PROVIDER_URL }), StepUpConfigError)
  assert.throws(() => make({ HIGHERED_STEPUP_PROVIDER_KEY: KEY }), /HIGHERED_STEPUP_PROVIDER_URL/)
  assert.throws(() => make({ ...direct, HIGHERED_STEPUP_PROVIDER: 'carrier-pigeon' }), /airouter or direct/)
  assert.throws(() => make({ ...direct, HIGHERED_STEPUP_PROVIDER_URL: 'http://sms.example.edu/send' }), /https/)
  assert.throws(() => make({ ...direct, HIGHERED_STEPUP_PROVIDER_URL: 'https://user:pw@sms.example.edu/send' }), StepUpConfigError)
  assert.throws(() => make({ HIGHERED_STEPUP_PROVIDER: 'airouter', HIGHERED_STEPUP_PROVIDER_KEY: KEY }), /HIGHERED_AI_AIROUTER_ENABLED/)
  assert.throws(() => make({ HIGHERED_STEPUP_PROVIDER: 'airouter', HIGHERED_STEPUP_PROVIDER_KEY: KEY, HIGHERED_AI_AIROUTER_ENABLED: 'true' }), /BASE_URL/)
})

test('AIRouter is used when it is enabled, and a direct provider otherwise', () => {
  const airouter = { HIGHERED_STEPUP_PROVIDER_KEY: KEY, HIGHERED_AI_AIROUTER_ENABLED: 'true', HIGHERED_AI_AIROUTER_BASE_URL: 'https://airouter.example.edu' }
  const offered = make(airouter)
  assert.equal(offered.mode, 'airouter')
  assert.equal(offered.describe().host, 'airouter.example.edu')
  assert.equal(make(direct).mode, 'direct')
  assert.equal(make({ ...airouter, ...direct }).mode, 'direct', 'an address named for the provider wins')
})

test('a code is posted to the provider with the key, the destination and the notice in the language asked for', async () => {
  const { calls, fetchImpl } = recorder()
  const provider = make(direct, { fetchImpl })
  assert.deepEqual(await provider.deliver(request), { ok: true })
  assert.equal(calls.length, 1)
  const [{ url, init, body }] = calls
  assert.equal(url, 'https://sms.example.edu/send')
  assert.equal(init.headers.authorization, `Bearer ${KEY}`)
  assert.equal(init.redirect, 'error')
  assert.equal(body.channel, 'sms')
  assert.equal(body.to, '+15550101')
  assert.equal(body.language, 'es')
  assert.equal(body.body, STEP_UP_NOTICES.es(5).replace('{code}', '483920'))
  assert.equal(body.reference, 'stepup-1')
})

test('AIRouter delivery goes to its default path with its auth scheme', async () => {
  const { calls, fetchImpl } = recorder()
  const provider = make({ HIGHERED_STEPUP_PROVIDER_KEY: KEY, HIGHERED_AI_AIROUTER_ENABLED: 'true', HIGHERED_AI_AIROUTER_BASE_URL: 'https://airouter.example.edu/', HIGHERED_AI_AIROUTER_AUTH_SCHEME: 'Token' }, { fetchImpl })
  assert.equal((await provider.deliver(request)).ok, true)
  assert.equal(calls[0].url, `https://airouter.example.edu${DEFAULT_AIROUTER_PATH}`)
  assert.equal(calls[0].init.headers.authorization, `Token ${KEY}`)
})

test('a voice code is spoken digit by digit', async () => {
  const { calls, fetchImpl } = recorder()
  await make(direct, { fetchImpl }).deliver({ ...request, channel: 'voice', language: 'en' })
  assert.equal(calls[0].body.channel, 'voice')
  assert.match(calls[0].body.body, /4, 8, 3, 9, 2, 0/)
})

test('a language the provider has no notice for falls back to English', async () => {
  const { calls, fetchImpl } = recorder()
  await make(direct, { fetchImpl }).deliver({ ...request, language: 'xx' })
  await make(direct, { fetchImpl }).deliver({ ...request, language: '../../etc' })
  await make(direct, { fetchImpl }).deliver({ ...request, language: null })
  assert.deepEqual(calls.map((call) => call.body.language), ['xx', 'en', 'en'])
  assert.ok(calls.every((call) => call.body.body.startsWith('Your HigherEd confirmation code is 483920')))
})

test('the model writes the notice from the language and channel only, never the code or the number', async () => {
  const seen = []
  const { calls, fetchImpl } = recorder()
  const provider = make({ ...direct, HIGHERED_STEPUP_MESSAGE_MODEL: 'chat-multilingual' }, {
    fetchImpl,
    gateway: modelSaying('Tu código de HigherEd es {code}. Caduca en 5 minutos; ignóralo si no fuiste tú.', seen),
  })
  assert.equal((await provider.deliver(request)).ok, true)
  assert.equal(calls[0].body.body, 'Tu código de HigherEd es 483920. Caduca en 5 minutos; ignóralo si no fuiste tú.')
  assert.equal(seen.length, 1)
  assert.equal(seen[0].preferredModel, 'chat-multilingual')
  assert.equal(seen[0].task, 'conversation')
  const sentToModel = JSON.stringify(seen[0])
  for (const secret of ['483920', '+15550101', 'registrar-1', 'stepup-1', KEY]) assert.equal(sentToModel.includes(secret), false, `${secret} must not reach a model`)
})

test('a model notice that is not a short plain message with one marker is replaced by the built-in notice', async () => {
  const bad = [
    'Your code is 123456.',
    'Code {code} and again {code}',
    'Code {code}, see https://evil.example/login',
    'Code {code}\nsecond line',
    `Code {code}. ${'x'.repeat(220)}`,
    'Code {code} {other}',
    'Write to me@evil.example, code {code}',
    '',
  ]
  for (const text of bad) {
    const { calls, fetchImpl } = recorder()
    await make(direct, { fetchImpl, gateway: modelSaying(text) }).deliver({ ...request, language: 'en' })
    assert.equal(calls[0].body.body, STEP_UP_NOTICES.en(5).replace('{code}', '483920'), `rejected: ${JSON.stringify(text)}`)
  }
})

test('a model that fails or throws does not stop the code being sent', async () => {
  for (const gateway of [noModel, { complete: async () => { throw new Error('down') } }]) {
    const { calls, fetchImpl } = recorder()
    assert.equal((await make(direct, { fetchImpl, gateway }).deliver(request)).ok, true)
    assert.equal(calls.length, 1)
  }
})

test('a code is never put in the notice by a replacement pattern', async () => {
  const { calls, fetchImpl } = recorder()
  await make(direct, { fetchImpl, gateway: modelSaying('Code {code} ($&) in 5 minutes') }).deliver(request)
  assert.equal(calls[0].body.body, 'Code 483920 ($&) in 5 minutes')
})

test('every provider failure answers not ok, with a reason that carries no secret', async () => {
  const cases = [
    [() => new Response('nope', { status: 500 }), 'provider_rejected'],
    [() => new Response('nope', { status: 401 }), 'provider_auth'],
    [() => new Response('{"accepted":false}', { status: 200 }), 'provider_rejected'],
    [() => { throw new Error(`connect failed with ${KEY} for +15550101`) }, 'provider_unreachable'],
    [() => { throw Object.assign(new Error('aborted'), { name: 'AbortError' }) }, 'provider_timeout'],
  ]
  for (const [answer, reason] of cases) {
    const { fetchImpl } = recorder(answer)
    const result = await make(direct, { fetchImpl }).deliver(request)
    assert.deepEqual(result, { ok: false, reason })
  }
})

test('a request that hangs is cut off at the timeout', async () => {
  const fetchImpl = (url, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))
  })
  const result = await make(direct, { fetchImpl, timeoutMs: 20 }).deliver(request)
  assert.deepEqual(result, { ok: false, reason: 'provider_timeout' })
})

test('nothing is sent for a channel, code or destination that is not valid', async () => {
  const { calls, fetchImpl } = recorder()
  const provider = make(direct, { fetchImpl })
  assert.equal((await provider.deliver({ ...request, channel: 'email' })).reason, 'unsupported_channel')
  assert.equal((await provider.deliver({ ...request, channel: undefined })).reason, 'unsupported_channel')
  assert.equal((await provider.deliver({ ...request, code: 'abc' })).reason, 'bad_code')
  assert.equal((await provider.deliver({ ...request, destination: '555-0101' })).reason, 'bad_destination')
  assert.equal((await provider.deliver({ ...request, destination: undefined })).reason, 'bad_destination')
  assert.equal(calls.length, 0)
})

test('what an operator can see names the host and the preferred model but never the key', () => {
  const provider = make({ ...direct, HIGHERED_STEPUP_MESSAGE_MODEL: 'chat-multilingual' })
  const described = provider.describe()
  assert.deepEqual(described, { mode: 'direct', host: 'sms.example.edu', messageModel: 'chat-multilingual', keyConfigured: true })
  assert.equal(JSON.stringify(provider).includes(KEY), false)
  assert.equal(JSON.stringify(described).includes(KEY), false)
})
