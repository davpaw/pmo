import test from 'node:test'
import assert from 'node:assert/strict'
import { createHarness } from './test-harness.js'
import { createAccessSessions, sessionLimitsFromEnvironment, ACCESS_SESSIONS_KEY } from './access-sessions.js'
import { AUTH_CONTEXT, credentialHash, withAuthContext } from './auth-context.js'
import { createTokenAuthenticator, issueToken } from './auth.js'

const PATH = '/v1/platform/consent'
const limits = { idleSeconds: 60, maxSeconds: 180 }
const revocation = (h, personId = 'student-1', reason = 'lost-device', who = 'admin-1') => h.call(who, 'POST', '/v1/platform/auth/revoke', { body: { personId, reason } })

test('person-wide revocation blocks existing and previously unseen tokens on their next request, across restart', async () => {
  const h = createHarness()
  assert.equal((await h.call('student-1', 'GET', PATH)).status, 200)
  assert.equal((await revocation(h)).status, 200)
  assert.equal((await h.call('student-1', 'GET', PATH)).status, 401)
  assert.equal((await h.call('student-2', 'GET', PATH)).status, 200)
  h.restart()
  assert.equal((await h.call('student-1', 'GET', PATH)).status, 401)
  assert.equal((await revocation(h, 'student-2', 'offboarding')).status, 200)
  assert.equal((await h.call('student-2', 'GET', PATH)).status, 401)
  const events = h.api.audit.entries().filter((e) => e.event.type.startsWith('platform.session'))
  assert.ok(events.some((e) => e.event.type === 'platform.sessions_revoked' && e.event.payload.reason === 'lost-device'))
  assert.ok(events.some((e) => e.event.type === 'platform.session_revoked_use'))
  assert.equal(JSON.stringify(events).includes(h.tokens['student-1']), false)
})
test('only an administrator may revoke, with a person id and a constrained reason', async () => {
  const h = createHarness()
  assert.equal((await revocation(h, 'student-1', 'lost-device', 'student-2')).status, 403)
  assert.equal((await revocation(h, 'private@college.edu')).status, 400)
  assert.equal((await revocation(h, 'student-1', 'email private@college.edu')).status, 400)
  assert.equal(JSON.stringify(h.api.audit.entries()).includes('private@college.edu'), false)
})
test('idle timeout is enforced at the boundary, is audited once, and cannot revive after a restart', async () => {
  const h = createHarness({ apiOptions: { sessionLimits: limits } })
  assert.equal((await h.call('student-1', 'GET', PATH)).status, 200)
  h.advance(59999)
  assert.equal((await h.call('student-1', 'GET', PATH)).status, 200)
  h.advance(60000)
  assert.equal((await h.call('student-1', 'GET', PATH)).status, 401)
  h.restart()
  assert.equal((await h.call('student-1', 'GET', PATH)).status, 401)
  const expired = h.api.audit.query({ type: 'platform.session_expired' })
  assert.equal(expired.length, 1)
  assert.equal(expired[0].event.payload.reason, 'idle-timeout')
})
test('activity does not extend the absolute lifetime, including a restart', async () => {
  const h = createHarness({ apiOptions: { sessionLimits: limits } })
  for (let i = 0; i < 4; i++) {
    assert.equal((await h.call('student-1', 'GET', PATH)).status, 200)
    h.advance(45000)
    if (i === 1) h.restart()
  }
  assert.equal((await h.call('student-1', 'GET', PATH)).status, 401)
  assert.equal(h.api.audit.query({ type: 'platform.session_expired' }).at(-1).event.payload.reason, 'absolute-timeout')
})
test('only provably new credentials can return after a revocation cutoff', async () => {
  const h = createHarness()
  await revocation(h)
  assert.equal((await h.call('student-1', 'GET', PATH)).status, 401)
  h.advance(1000)
  h.renewTokens()
  assert.equal((await h.call('student-1', 'GET', PATH)).status, 200)
})
test('an expired native token still produces an expiry audit after its authenticator rejects it', async () => {
  const h = createHarness()
  const issued = issueToken({ id: 'student-1', roles: ['student'], issuedAt: new Date(h.clock.time).toISOString(), expiresAt: new Date(h.clock.time + 1000).toISOString() })
  const auth = createTokenAuthenticator({ entries: [issued.entry], now: () => new Date(h.clock.time).toISOString() })
  const world = createHarness({ apiOptions: { authenticator: auth } })
  assert.equal((await world.call(issued.token, 'GET', PATH)).status, 200)
  h.advance(1000); world.advance(1000)
  assert.equal((await world.call(issued.token, 'GET', PATH)).status, 401)
  assert.equal(world.api.audit.query({ type: 'platform.session_expired' }).at(-1).event.payload.reason, 'credential-expired')
})
test('legacy tokens without an issuance time cannot evade an earlier revocation', () => {
  const values = new Map(); const events = []
  const storage = { getItem: (k) => values.get(k) ?? null, setItem: (k, v) => values.set(k, v) }
  let time = Date.parse('2026-10-26T12:00:00Z')
  const lifecycle = createAccessSessions({ storage, audit: { append: (e) => events.push(e) }, now: () => new Date(time).toISOString() })
  lifecycle.revoke('person-1', { actorId: 'admin', reason: 'lost-device' })
  time += 1000
  const identity = withAuthContext({ id: 'person-1' }, { key: credentialHash('bearer', 'old-never-used'), kind: 'token', issuedAt: null, expiresAt: null })
  assert.equal(lifecycle.check(identity, identity).allowed, false)
  assert.equal(JSON.stringify([...values.values()]).includes('old-never-used'), false)
  assert.equal(Object.keys(identity).includes(String(AUTH_CONTEXT)), false)
})
test('server configuration has safe defaults and refuses invalid or unbounded limits', () => {
  assert.deepEqual(sessionLimitsFromEnvironment({}), { idleSeconds: 1800, maxSeconds: 28800 })
  for (const config of [{ PLATFORM_SESSION_IDLE_SECONDS: '0' }, { PLATFORM_SESSION_IDLE_SECONDS: 'abc' }, { PLATFORM_SESSION_MAX_SECONDS: '9999999' }, { PLATFORM_SESSION_IDLE_SECONDS: '3600', PLATFORM_SESSION_MAX_SECONDS: '60' }]) assert.throws(() => sessionLimitsFromEnvironment(config))
})
test('unreadable revocation state fails closed instead of resetting to an empty store', () => {
  for (const raw of ['broken-json', '{"credentials":{},"revoked":{"p":{"at":"not-time","reason":"lost-device"}},"principals":{}}']) assert.throws(() => createAccessSessions({ storage: { getItem: () => raw } }))
})

test('two live servers see each other’s revocations and prototype-like person ids remain durable', () => {
  const values = new Map(); const events = []
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) }
  const now = () => '2026-10-26T12:00:00.000Z'
  const first = createAccessSessions({ storage, now, audit: { append: (e) => events.push(e) } })
  const second = createAccessSessions({ storage, now, audit: { append: (e) => events.push(e) } })
  const identity = withAuthContext({ id: '__proto__' }, { key: credentialHash('bearer', 'test-secret'), kind: 'token', issuedAt: now(), expiresAt: null })
  assert.equal(first.check(identity, identity).allowed, true)
  second.revoke('__proto__', { actorId: 'admin', reason: 'offboarding' })
  assert.equal(first.check(identity, identity).allowed, false)
  assert.ok(Object.hasOwn(JSON.parse(values.get(ACCESS_SESSIONS_KEY)).revoked, '__proto__'))
})

test('revocation follows a provider principal even if its record match changes later', () => {
  const values = new Map()
  const lifecycle = createAccessSessions({ storage: { getItem: (k) => values.get(k) ?? null, setItem: (k, v) => values.set(k, v) }, now: () => '2026-10-26T12:00:00Z', audit: { append() {} } })
  const identity = withAuthContext({ id: 'provider-sub', provider: { subject: 'provider-sub' } }, { key: credentialHash('bearer', 'signed-token'), kind: 'oidc', issuedAt: '2026-10-26T12:00:00Z', expiresAt: null })
  assert.equal(lifecycle.check({ id: 'unmatched:provider-sub' }, identity).allowed, true)
  assert.equal(lifecycle.check({ id: 'student-1' }, identity).allowed, true)
  lifecycle.revoke('student-1', { actorId: 'admin', reason: 'offboarding' })
  assert.equal(lifecycle.check({ id: 'unmatched:provider-sub' }, identity).allowed, false)
})
