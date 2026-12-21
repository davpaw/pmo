import test from 'node:test'
import assert from 'node:assert/strict'
import { createHarness } from './test-harness.js'
import { createCampusConnections } from './campus-connections.js'
import { FAILURE_KINDS, INTEGRATION_FAILED, QUIET_PERIOD_MS, createIntegrationFailureRecorder, integrationFailedEvent } from './integration-events.js'

// Step 8.23.26: a connected system that fails or sends inconsistent data is a ledger event with the system and the time and no record content.
const AT = '2026-12-21T12:00:00.000Z'
const credential = ['test', 'only', 'credential'].join('-')
const env = { HIGHERED_DINING_URL: 'https://dining.college.edu/balances', HIGHERED_DINING_TOKEN: credential, HIGHERED_DINING_CONSENT: 'true' }
const response = (body, status = 200) => () => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }))

test('the event names the system, the kind and the time, and is about no person and no protected workspace', () => {
  const event = integrationFailedEvent({ system: 'dining', code: 'invalid_feed', at: AT })
  assert.equal(event.type, INTEGRATION_FAILED)
  assert.deepEqual(event.actor, { kind: 'system', id: 'platform' })
  assert.deepEqual(event.entityRefs, [{ type: 'integration', id: 'dining' }])
  assert.deepEqual(event.payload, { system: 'dining', title: 'Dining card/POS balances', code: 'invalid_feed', kind: 'inconsistent' })
  assert.equal(event.at, AT)
  assert.equal(integrationFailedEvent({ system: 'nope', code: 'invalid_feed', at: AT }), null)
  assert.equal(integrationFailedEvent({ system: 'dining', code: 'not_configured', at: AT }), null, 'not configured is the college choice, not a failure')
  assert.equal(integrationFailedEvent({ system: 'dining', code: 'invalid_delivery', at: AT }), null)
  assert.deepEqual(Object.keys(FAILURE_KINDS).sort(), ['connection_failed', 'invalid_feed', 'invalid_response', 'provider_refused', 'response_too_large', 'unconfirmed'])
})

test('an outage is one fact in a quiet period for each system and kind, and a different kind or system is its own', () => {
  const written = []; let clock = Date.parse(AT)
  const record = createIntegrationFailureRecorder({ audit: { append: ({ event }) => written.push(event) }, now: () => new Date(clock).toISOString() })
  assert.ok(record({ system: 'dining', code: 'connection_failed' }))
  assert.equal(record({ system: 'dining', code: 'provider_refused' }), null, 'the same kind of failure again is not a new fact')
  assert.ok(record({ system: 'dining', code: 'invalid_feed' }))
  assert.ok(record({ system: 'parking', code: 'connection_failed' }))
  clock += QUIET_PERIOD_MS + 1
  assert.ok(record({ system: 'dining', code: 'connection_failed' }), 'after the quiet period it is told again')
  assert.equal(written.length, 4)
})

test('the connection tells the recorder the system and the code only, never what the system sent, and the caller still sees the same answer', async () => {
  const told = []
  const bad = createCampusConnections({ env, onFailure: (failure) => told.push(failure), fetchImpl: response([{ studentId: 'S-0001', planId: 'p', planName: 'Gold', swipesInPlan: -1 }]) })
  const answer = await bad.read('dining')
  assert.equal(answer.ok, false); assert.equal(answer.code, 'invalid_feed')
  assert.deepEqual(told, [{ system: 'dining', code: 'invalid_feed' }])
  assert.doesNotMatch(JSON.stringify(told), /S-0001|Gold/)
  const down = createCampusConnections({ env, onFailure: (failure) => told.push(failure), fetchImpl: () => Promise.reject(new Error('socket hang up with S-0001')) })
  assert.deepEqual(await down.read('dining'), { ok: false, code: 'connection_failed' })
  assert.deepEqual(told.at(-1), { system: 'dining', code: 'connection_failed' })
  const unset = createCampusConnections({ env: {}, onFailure: (failure) => told.push(failure) })
  const before = told.length
  assert.deepEqual(await unset.read('dining'), { ok: false, code: 'not_configured' })
  assert.equal(told.length, before, 'a connection that is not configured is the college choice and is not reported as a failure')
  const throwing = createCampusConnections({ env, onFailure: () => { throw new Error('ledger down') }, fetchImpl: () => Promise.reject(new Error('x')) })
  assert.deepEqual(await throwing.read('dining'), { ok: false, code: 'connection_failed' })
})

test('the platform records the failure and the registrar attention read lists the systems, with no record content and the family no longer not evaluated', async () => {
  const h = createHarness()
  assert.deepEqual((await h.call('registrar-1', 'GET', '/v1/platform/registrar/attention')).body.notEvaluated.map((item) => item.id).includes('integration-failed'), false)
  assert.ok(h.api.recordIntegrationFailure({ system: 'dining', code: 'invalid_feed' }))
  assert.equal(h.api.recordIntegrationFailure({ system: 'dining', code: 'invalid_feed' }), null)
  assert.ok(h.api.recordIntegrationFailure({ system: 'parking', code: 'connection_failed' }))
  const got = await h.call('registrar-1', 'GET', '/v1/platform/registrar/attention')
  const item = got.body.items.find((entry) => entry.id === 'integrations')
  assert.deepEqual([item.rank, item.count, item.systems, item.policy], ['upcoming', 2, ['dining', 'parking'], null])
  assert.equal((await h.call('student-1', 'GET', '/v1/platform/registrar/attention')).status, 403)
  const ledger = h.api.audit.entries().map((entry) => entry.event).filter((event) => event.type === INTEGRATION_FAILED)
  assert.equal(ledger.length, 2)
  assert.doesNotMatch(JSON.stringify(ledger), /S-0001|studentId|errors/)
})
