import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { OUTBOX_ENV_KEYS, OUTBOX_SCHEMA, createOutboxDestination, isOutboxEndpoint } from './outbox-destination.js'

const URL_OK = 'https://gw.example.edu/v1/registry/workflows/action-intake/invoke'
const env = (over = {}) => ({ [OUTBOX_ENV_KEYS.url]: URL_OK, [OUTBOX_ENV_KEYS.credential]: 'vault-issued-value', [OUTBOX_ENV_KEYS.consent]: 'true', ...over })
const pkg = { id: 'proposal-1.0', proposalId: 'proposal-1', workUnitId: 'highered.registration.registration-change', recipient: 'the registrar', system: 'sis', target: 'the schedule', subjectId: 's-1', approvedBy: [], approvedAt: null, policyVersions: [], fields: { courseId: 'CS101' }, secretField: 'must not travel' }
const reply = (body, status = 200) => async () => new Response(JSON.stringify(body), { status })

test('nothing is configured, partly configured or unconfirmed: nobody is contacted', async () => {
  let calls = 0
  const fetchImpl = async () => { calls += 1; return new Response('{}') }
  for (const environment of [{}, env({ [OUTBOX_ENV_KEYS.url]: undefined }), env({ [OUTBOX_ENV_KEYS.credential]: undefined }), env({ [OUTBOX_ENV_KEYS.consent]: 'yes' }), env({ [OUTBOX_ENV_KEYS.url]: 'http://gw.example.edu/v1/registry/workflows/x/invoke' }), env({ [OUTBOX_ENV_KEYS.url]: 'https://gw.example.edu/other' })]) {
    const destination = createOutboxDestination({ env: environment, fetchImpl })
    assert.equal(destination.configured(), false)
    assert.deepEqual(await destination.send({ package: pkg, idempotencyKey: pkg.id }), { ok: false, code: 'not_configured' })
  }
  assert.equal(calls, 0)
  assert.equal(isOutboxEndpoint(URL_OK), true)
})

test('only the named package fields are sent, with the credential in the header and the package id as the key', async () => {
  let seen
  const destination = createOutboxDestination({ env: env(), fetchImpl: async (url, init) => { seen = { url, init }; return new Response(JSON.stringify({ requestId: pkg.id, workflowId: 'action-intake', data: { accepted: true, idempotencyKey: pkg.id } })) } })
  assert.deepEqual(await destination.send({ package: pkg, idempotencyKey: pkg.id }), { ok: true, acknowledged: true })
  assert.equal(seen.url, URL_OK)
  assert.equal(seen.init.headers.authorization, 'Bearer vault-issued-value')
  const sent = JSON.parse(seen.init.body)
  assert.equal(sent.body.schema, OUTBOX_SCHEMA)
  assert.equal(sent.body.idempotencyKey, pkg.id)
  assert.deepEqual(sent.body.fields, { courseId: 'CS101' })
  assert.equal(JSON.stringify(sent).includes('must not travel'), false)
  assert.equal(seen.init.redirect, 'error')
})

test('a 2xx that does not name this package is handed over but not acknowledged', async () => {
  for (const body of [{}, { requestId: 'other', workflowId: 'action-intake', data: { accepted: true, idempotencyKey: 'other' } }, { requestId: pkg.id, workflowId: 'action-intake', data: { accepted: false, idempotencyKey: pkg.id } }]) {
    const destination = createOutboxDestination({ env: env(), fetchImpl: reply(body) })
    assert.deepEqual(await destination.send({ package: pkg, idempotencyKey: pkg.id }), { ok: true, acknowledged: false })
  }
})

test('a refusal, a failure and a mismatched key become short codes with no provider text', async () => {
  assert.deepEqual(await createOutboxDestination({ env: env(), fetchImpl: reply({ error: 'secret detail' }, 500) }).send({ package: pkg, idempotencyKey: pkg.id }), { ok: false, code: 'provider_refused' })
  assert.deepEqual(await createOutboxDestination({ env: env(), fetchImpl: async () => { throw new Error('ECONNREFUSED') } }).send({ package: pkg, idempotencyKey: pkg.id }), { ok: false, code: 'connection_failed' })
  assert.deepEqual(await createOutboxDestination({ env: env(), fetchImpl: reply({}) }).send({ package: pkg, idempotencyKey: 'another' }), { ok: false, code: 'invalid_delivery' })
})

test('the setup module names the same environment keys, schema and endpoint rule as the destination', () => {
  const adapter = fs.readFileSync(new URL('../../setup-orchestrator/src/outbox-adapter.js', import.meta.url), 'utf8')
  for (const key of Object.values(OUTBOX_ENV_KEYS)) assert.ok(adapter.includes(`'${key}'`), key)
  assert.ok(adapter.includes(`'${OUTBOX_SCHEMA}'`))
  assert.ok(adapter.includes(String(/^\/v1\/registry\/workflows\/[A-Za-z0-9_.-]+\/invoke$/)))
})
