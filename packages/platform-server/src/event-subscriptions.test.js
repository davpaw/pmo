import test from 'node:test'
import assert from 'node:assert/strict'
import { createEvent } from '../../../src/contracts/event.js'
import { createHarness, START } from './test-harness.js'
import { createTokenAuthenticator, issueToken } from './auth.js'
import { createSignIn } from './sign-in.js'
import { createEventReadAccess } from './event-read-access.js'

const event = () => createEvent({ type: 'enrollment.confirmed', entityRefs: [{ type: 'student', id: 'student-1' }], actor: { kind: 'system', id: 'service' }, payload: { workspaceId: 'enrollment' } })
const publicEvent = () => createEvent({ type: 'term.opened', entityRefs: [], actor: { kind: 'system', id: 'service' } })
const headersFor = (h, id) => ({ authorization: `Bearer ${h.tokens[id]}` })

test('revoking a subscribed credential stops every later delivery, including public events', async () => {
  const h = createHarness(); const heard = []
  const headers = headersFor(h, 'student-1')
  h.api.eventStore.subscribe('*', (e) => heard.push(e.type), { headers })
  h.api.eventStore.append(event())
  assert.equal(heard.length, 1)
  assert.equal((await h.call('admin-1', 'POST', '/v1/platform/auth/revoke', { body: { personId: 'student-1', reason: 'lost-device' } })).status, 200)
  // The caller cannot replace the subscription's original credentials after revocation.
  headers.authorization = headersFor(h, 'student-2').authorization
  h.api.eventStore.append(event()); h.api.eventStore.append(publicEvent())
  assert.equal(heard.length, 1)
})

test('passive event delivery never keeps an idle session alive', () => {
  const h = createHarness({ apiOptions: { sessionLimits: { idleSeconds: 60, maxSeconds: 180 } } })
  const heard = []
  h.api.eventStore.subscribe('*', (e) => heard.push(e), { headers: headersFor(h, 'student-1') })
  h.advance(30000); h.api.eventStore.append(event())
  h.advance(29999); h.api.eventStore.append(event())
  assert.equal(heard.length, 2)
  h.advance(1); h.api.eventStore.append(event()); h.api.eventStore.append(publicEvent())
  assert.equal(heard.length, 2)
})

test('token expiry and role changes are read from the authenticator on each delivery', () => {
  let time = Date.parse(START)
  const now = () => new Date(time).toISOString()
  const credential = issueToken({ id: 'registrar-1', roles: ['registrar'], issuedAt: START, expiresAt: new Date(time + 120000).toISOString() })
  const authenticator = createTokenAuthenticator({ entries: [credential.entry], now })
  const h = createHarness({ apiOptions: { authenticator, now } }); const heard = []
  h.api.eventStore.backbone().subscribe('*', (e) => heard.push(e), { headers: { authorization: `Bearer ${credential.token}` } })
  h.api.eventStore.append(event()); assert.equal(heard.length, 1)
  credential.entry.actor.roles = ['student']
  h.api.eventStore.append(event()); assert.equal(heard.length, 1)
  credential.entry.actor.roles = ['registrar']
  h.api.eventStore.append(event()); assert.equal(heard.length, 2)
  time += 120000
  h.api.eventStore.append(event()); h.api.eventStore.append(publicEvent())
  assert.equal(heard.length, 2)
  // A stopped subscription cannot revive if an authentication source later changes.
  credential.entry.expiresAt = null
  h.api.eventStore.append(event()); assert.equal(heard.length, 2)
})

test('ending a browser session stops its subscription; LMS sessions cannot subscribe', () => {
  const now = () => START
  const signIn = createSignIn({ issuer: 'https://college.example.edu', clientId: 'college', redirectUri: 'https://tool.example.edu/v1/platform/auth/callback', authorizationEndpoint: 'https://college.example.edu/authorize', tokenEndpoint: 'https://college.example.edu/token', authenticator: { inspect: () => ({ ok: false }) }, sessionSecret: 'test-session-secret-long-enough-for-signing', now })
  const h = createHarness({ apiOptions: { authenticator: signIn, signIn, now } }); const heard = []
  const cookie = (actor) => signIn.issueSession({ actor }).cookies.map((line) => line.split(';')[0]).join('; ')
  const headers = { cookie: cookie({ id: 'student-1', roles: ['student'] }) }
  h.api.eventStore.subscribe('*', (e) => heard.push(e), { headers })
  h.api.eventStore.append(event()); assert.equal(heard.length, 1)
  signIn.end(headers)
  h.api.eventStore.append(event()); h.api.eventStore.append(publicEvent()); assert.equal(heard.length, 1)
  h.api.eventStore.subscribe('*', (e) => heard.push(e), { headers: { cookie: cookie({ id: 'student-1', roles: ['student'], lti: { contextId: 'course' } }) } })
  h.api.eventStore.append(event()); assert.equal(heard.length, 1)
})

test('platform subscriptions cannot use a captured actor or bypass authentication with a callback', () => {
  const h = createHarness(); const heard = []
  assert.throws(() => h.api.eventStore.subscribe('*', () => {}, { actor: { id: 'student-1', roles: ['student'] } }), TypeError)
  assert.throws(() => h.api.eventStore.subscribe('*', () => {}, { getActor: () => ({ id: 'student-1', roles: ['student'] }) }), TypeError)
  h.api.eventStore.subscribe('*', (e) => heard.push(e), { headers: { authorization: 'Bearer invalid' } })
  h.api.eventStore.append(publicEvent()); assert.deepEqual(heard, [])
})

test('live standalone lookups fail closed, stay stopped after identity loss, and do not interrupt other subscribers', () => {
  const log = { append: (e) => e, all: () => [] }
  const store = createEventReadAccess({ log, assignments: { covers: () => ({ ok: true }) }, lookups: () => ({ scopeOf: () => [], unitKnown: () => false, subjectOfProposal: () => null }) })
  let current = { id: 'student-1', roles: ['student'] }; let broken = false
  const privateHeard = []; const publicHeard = []
  store.subscribe('*', (e) => privateHeard.push(e), { getActor: () => { if (broken) throw new Error('identity unavailable'); return current } })
  store.subscribe('*', (e) => publicHeard.push(e))
  store.append(event()); assert.equal(privateHeard.length, 1)
  broken = true; assert.doesNotThrow(() => store.append(event()))
  broken = false; store.append(event()); assert.equal(privateHeard.length, 1)
  store.append(publicEvent()); assert.equal(publicHeard.length, 1)
  store.subscribe('*', (e) => privateHeard.push(e), { getActor: () => current })
  current = { id: 'student-2', roles: ['student'] }; store.append(publicEvent())
  current = { id: 'student-1', roles: ['student'] }; store.append(event())
  assert.equal(privateHeard.length, 1)
})

test('active requests can extend idle time but cannot extend a subscription past the absolute limit', async () => {
  const h = createHarness({ apiOptions: { sessionLimits: { idleSeconds: 60, maxSeconds: 180 } } }); const heard = []
  h.api.eventStore.subscribe('*', (e) => heard.push(e), { headers: headersFor(h, 'student-1') })
  for (let i = 0; i < 3; i++) {
    h.advance(50000)
    assert.equal((await h.call('student-1', 'GET', '/v1/platform/consent')).status, 200)
    h.api.eventStore.append(event())
  }
  assert.equal(heard.length, 3)
  h.advance(30000); h.api.eventStore.append(event())
  assert.equal(heard.length, 3)
})

test('ending an assignment removes event access on the existing subscription', () => {
  const h = createHarness(); const heard = []
  h.api.eventStore.subscribe('*', (e) => heard.push(e), { headers: headersFor(h, 'advisor-1') })
  h.api.eventStore.append(event()); assert.equal(heard.length, 1)
  const assignment = h.api.assignments.list({ staffId: 'advisor-1' }).find((row) => row.studentId === 'student-1')
  h.api.assignments.end(assignment.id, { id: 'registrar-1', roles: ['registrar'] })
  h.api.eventStore.append(event()); assert.equal(heard.length, 1)
})
