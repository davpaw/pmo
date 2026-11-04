import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { NOTIFY_ENV_KEYS, NOTIFY_SCHEMA, createNotificationProvider, isDestinationFor, isNotificationEndpoint } from './notification-provider.js'

const URL_OK = 'https://gw.example.edu/v1/registry/workflows/messaging/invoke'
const env = (over = {}) => ({ [NOTIFY_ENV_KEYS.url]: URL_OK, [NOTIFY_ENV_KEYS.credential]: 'vault-issued-value', [NOTIFY_ENV_KEYS.consent]: 'true', ...over })
const message = { id: 'note-1', kind: 'approval_requested', channel: 'email', to: 'dean@example.edu', subject: 'Approval needed: REF-1', text: 'Approval needed for REF-1.' }
const sms = { ...message, id: 'note-2', channel: 'sms', to: '+15555550100' }
const acknowledged = (id) => async () => new Response(JSON.stringify({ requestId: id, workflowId: 'messaging', data: { accepted: true, idempotencyKey: id } }))

test('nothing is configured, partly configured or unconfirmed: nobody is contacted', async () => {
  let calls = 0
  const fetchImpl = async () => { calls += 1; return new Response('{}') }
  for (const environment of [{}, env({ [NOTIFY_ENV_KEYS.url]: undefined }), env({ [NOTIFY_ENV_KEYS.credential]: undefined }), env({ [NOTIFY_ENV_KEYS.consent]: 'yes' }), env({ [NOTIFY_ENV_KEYS.url]: 'http://gw.example.edu/v1/registry/workflows/x/invoke' }), env({ [NOTIFY_ENV_KEYS.url]: 'https://gw.example.edu/other' })]) {
    const provider = createNotificationProvider({ env: environment, fetchImpl })
    assert.equal(provider.configured(), false)
    assert.deepEqual(await provider.send({ message, idempotencyKey: message.id }), { ok: false, code: 'not_configured' })
  }
  assert.equal(calls, 0)
  assert.equal(isNotificationEndpoint(URL_OK), true)
})

test('only the named fields are sent, with the credential in the header and the message id as the key', async () => {
  let seen
  const provider = createNotificationProvider({ env: env(), fetchImpl: async (url, init) => { seen = { url, init }; return acknowledged(message.id)() } })
  assert.deepEqual(await provider.send({ message: { ...message, rationale: 'must not travel' }, idempotencyKey: message.id }), { ok: true })
  assert.equal(seen.url, URL_OK)
  assert.equal(seen.init.headers.authorization, 'Bearer vault-issued-value')
  assert.equal(seen.init.headers['x-roles'], 'ROLE_SERVICE')
  assert.equal(seen.init.redirect, 'error')
  const sent = JSON.parse(seen.init.body)
  assert.deepEqual(sent.body, { schema: NOTIFY_SCHEMA, idempotencyKey: message.id, kind: message.kind, channel: 'email', to: message.to, subject: message.subject, text: message.text })
  assert.equal(JSON.stringify(sent).includes('must not travel'), false)
  await createNotificationProvider({ env: env(), fetchImpl: async (url, init) => { seen = { url, init }; return acknowledged(sms.id)() } }).send({ message: sms, idempotencyKey: sms.id })
  assert.equal('subject' in JSON.parse(seen.init.body).body, false)
})

test('a 2xx that does not name this message is not a send', async () => {
  const wrong = [{}, { requestId: 'other', workflowId: 'messaging', data: { accepted: true, idempotencyKey: 'other' } }, { requestId: message.id, workflowId: 'messaging', data: { accepted: false, idempotencyKey: message.id } }, { requestId: message.id, workflowId: 'another', data: { accepted: true, idempotencyKey: message.id } }]
  for (const body of wrong) {
    const provider = createNotificationProvider({ env: env(), fetchImpl: async () => new Response(JSON.stringify(body)) })
    assert.deepEqual(await provider.send({ message, idempotencyKey: message.id }), { ok: false, code: 'unconfirmed' })
  }
  assert.deepEqual(await createNotificationProvider({ env: env(), fetchImpl: async () => new Response('not json') }).send({ message, idempotencyKey: message.id }), { ok: false, code: 'unconfirmed' })
})

test('a refusal, a failure and a bad delivery become short codes with no provider text', async () => {
  assert.deepEqual(await createNotificationProvider({ env: env(), fetchImpl: async () => new Response('{"error":"secret detail"}', { status: 500 }) }).send({ message, idempotencyKey: message.id }), { ok: false, code: 'provider_refused' })
  assert.deepEqual(await createNotificationProvider({ env: env(), fetchImpl: async () => { throw new Error('ECONNREFUSED') } }).send({ message, idempotencyKey: message.id }), { ok: false, code: 'connection_failed' })
  const provider = createNotificationProvider({ env: env(), fetchImpl: acknowledged('x') })
  assert.deepEqual(await provider.send({ message, idempotencyKey: 'another' }), { ok: false, code: 'invalid_delivery' })
  assert.deepEqual(await provider.send({ message: { ...message, to: 'not an address' }, idempotencyKey: message.id }), { ok: false, code: 'invalid_delivery' })
  assert.deepEqual(await provider.send({ message: { ...sms, to: 'dean@example.edu' }, idempotencyKey: sms.id }), { ok: false, code: 'invalid_delivery' })
  assert.equal(isDestinationFor('sms', '+15555550100'), true)
  assert.equal(isDestinationFor('fax', '+15555550100'), false)
})

test('the setup module names the same environment keys, schema and endpoint rule as the provider', () => {
  const adapter = fs.readFileSync(new URL('../../setup-orchestrator/src/notifications-adapter.js', import.meta.url), 'utf8')
  for (const key of Object.values(NOTIFY_ENV_KEYS)) assert.ok(adapter.includes(`'${key}'`), key)
  assert.ok(adapter.includes(`'${NOTIFY_SCHEMA}'`))
  assert.ok(adapter.includes(String(/^\/v1\/registry\/workflows\/[A-Za-z0-9_.-]+\/invoke$/)))
})
