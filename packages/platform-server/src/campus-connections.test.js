import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { createCampusConnections } from './campus-connections.js'
import { createApprovedDelivery } from './approved-delivery.js'
const now = Date.parse('2026-10-26T12:00:00Z')
const testCredential = ['test', 'only', 'credential'].join('-')
const env = { HIGHERED_MESSAGES_URL: 'https://gateway.college.edu/v1/registry/workflows/campus.message/invoke', HIGHERED_MESSAGES_TOKEN: testCredential, HIGHERED_MESSAGES_CONSENT: 'true' }
test('real HTTP delivery supplies server credentials and stable idempotency, and requires acknowledgement', async (t) => {
  const received = []
  const server = http.createServer(async (req, res) => {
    let body = ''
    for await (const part of req) body += part
    received.push({ headers: req.headers, body: JSON.parse(body) })
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ requestId: req.headers['idempotency-key'], workflowId: 'campus.message', data: { accepted: true, idempotencyKey: req.headers['idempotency-key'] } }))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const client = createCampusConnections({ env, fetchImpl: (_url, init) => fetch(`http://127.0.0.1:${server.address().port}`, init) })
  assert.deepEqual(await client.send('messages', { message: 'approved' }, 'p1:1:message'), { ok: true, status: 'accepted' })
  assert.equal(received[0].headers.authorization, `Bearer ${testCredential}`)
  assert.equal(received[0].headers['idempotency-key'], 'p1:1:message')
  assert.equal(received[0].headers['x-roles'], 'ROLE_SERVICE')
  assert.equal(received[0].body.requestId, 'p1:1:message')
  assert.equal(received[0].body.body.idempotencyKey, 'p1:1:message')
  assert.equal(JSON.stringify(client.describe()).includes(testCredential), false)
})
test('unconfigured, unconsented and invalid connections make no network call; errors never echo credentials', async () => {
  let calls = 0
  for (const config of [{}, { ...env, HIGHERED_MESSAGES_CONSENT: 'false' }, { ...env, HIGHERED_MESSAGES_URL: 'https://u:secret@college.edu' }]) {
    const client = createCampusConnections({ env: config, fetchImpl: async () => { calls++; throw Error(testCredential) } })
    assert.equal((await client.send('messages', { message: 'x' }, 'p1')).ok, false)
  }
  assert.equal(calls, 0)
  const failing = createCampusConnections({ env, fetchImpl: async () => { throw Error(testCredential) } })
  assert.equal(JSON.stringify(await failing.send('messages', {}, 'p1')).includes(testCredential), false)
  for (const body of [{ accepted: false }, { accepted: true, idempotencyKey: 'wrong' }]) {
    const client = createCampusConnections({ env, fetchImpl: async () => Response.json(body) })
    assert.equal((await client.send('messages', {}, 'p1')).ok, false)
  }
})
test('feeds reject stale and malformed snapshots, transport refuses redirects, and timeout is bounded', async () => {
  const feedEnv = { HIGHERED_DINING_URL: 'https://college.edu/feed', HIGHERED_DINING_TOKEN: 'private', HIGHERED_DINING_CONSENT: 'true' }
  for (const body of [{ schema: 'wrong', records: [{ studentId: 'private-person' }] }, { schema: 'highered.dining.balances.v1', asOf: '2020-01-01T00:00:00Z', records: [] }]) {
    const client = createCampusConnections({ env: feedEnv, now: () => now, fetchImpl: async (_url, init) => { assert.equal(init.redirect, 'error'); return Response.json(body) } })
    const result = await client.read('dining')
    assert.equal(result.ok, false)
    assert.equal(JSON.stringify(result).includes('private-person'), false)
  }
  const timeout = createCampusConnections({ env, timeoutMs: 10, fetchImpl: async (_url, { signal }) => { await new Promise((_, reject) => { signal.addEventListener('abort', () => reject(Error('timeout'))); setTimeout(() => reject(Error('late')), 30) }) } })
  assert.equal((await timeout.send('messages', {}, 'p1')).code, 'connection_failed')
})
test('durable receipts survive restart, rejected approvals send nothing, and concurrent retries are deduplicated', async () => {
  const store = new Map()
  const storage = { getItem: (k) => store.get(k), setItem: (k, v) => store.set(k, v) }
  let approved = false; let calls = 0
  const proposals = { get: () => ({ id: 'p1', steps: [{ workUnitId: 'unit' }] }), getExecutionGrant: () => approved ? { approvedBy: ['reviewer'] } : null }
  const handlers = { unit: async () => { calls++; await new Promise((r) => setTimeout(r, 10)); return { ok: true } } }
  let delivery = createApprovedDelivery({ storage, proposals, handlers })
  assert.equal((await delivery.deliver('p1')).code, 'approval_required')
  assert.equal(calls, 0)
  approved = true
  await Promise.all([delivery.deliver('p1'), delivery.deliver('p1')])
  assert.equal(calls, 1)
  delivery = createApprovedDelivery({ storage, proposals, handlers })
  assert.equal((await delivery.deliver('p1')).status, 'accepted')
  assert.equal(calls, 1)
})

test('a provider refusal or oversized response cannot look like accepted delivery', async () => {
  for (const response of [new Response('no', { status: 503 }), new Response('x'.repeat(2 * 1024 * 1024 + 1))]) {
    const client = createCampusConnections({ env, fetchImpl: async () => response })
    assert.equal((await client.send('messages', {}, 'p1')).ok, false)
  }
})

test('a receipt-store failure stops delivery before any provider is contacted', async () => {
  let sent = 0
  const delivery = createApprovedDelivery({
    storage: { getItem: () => null, setItem: () => { throw Error('storage failure') } },
    proposals: { get: () => ({ steps: [{ workUnitId: 'unit' }] }), getExecutionGrant: () => ({ approvedBy: ['reviewer'] }) },
    handlers: { unit: async () => { sent++; return { ok: true } } },
  })
  await assert.rejects(delivery.deliver('p1'), /storage failure/)
  assert.equal(sent, 0)
})
