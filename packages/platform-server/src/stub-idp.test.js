import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { createOidcAuthenticator } from './oidc.js'
import { createStubIdentityProvider } from './stub-idp.js'

const ISSUER = 'https://stub-idp.localhost'
const BASE = 'http://127.0.0.1:8787/v1/platform/stub-idp'
const REDIRECT = 'http://127.0.0.1:8787/v1/platform/auth/callback'
const NOW = '2026-10-19T12:00:00.000Z'
const USERS = [
  { login: 'registrar', sub: 'stub-registrar', groups: ['stub-registrar'] },
  { login: 'student', sub: 'stub-student', groups: ['stub-students'] },
]
const ROLE_MAP = { 'stub-registrar': 'registrar', 'stub-students': 'student' }

const clock = { time: Date.parse(NOW) }
const make = (overrides = {}) => createStubIdentityProvider({
  issuer: ISSUER, baseUrl: BASE, users: USERS, now: () => new Date(clock.time).toISOString(),
  clients: [{ clientId: 'c1', redirectUris: [REDIRECT], clientSecret: 'a-client-secret' }],
  ...overrides,
})
const pkce = () => {
  const verifier = randomBytes(32).toString('base64url')
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') }
}
const authorizeParams = (challenge, extra = {}) => ({
  response_type: 'code', client_id: 'c1', redirect_uri: REDIRECT, scope: 'openid', state: 'state-1', nonce: 'nonce-1',
  code_challenge: challenge, code_challenge_method: 'S256', login_hint: 'registrar', ...extra,
})
const back = (result) => new URL(result.headers.location).searchParams
const exchange = (stub, code, verifier, extra = {}) => stub.token({
  grant_type: 'authorization_code', code, redirect_uri: REDIRECT, client_id: 'c1', client_secret: 'a-client-secret', code_verifier: verifier, ...extra,
})

test('discovery points at this provider and advertises only S256', () => {
  const doc = make().discovery()
  assert.equal(doc.issuer, ISSUER)
  assert.equal(doc.authorization_endpoint, `${BASE}/authorize`)
  assert.equal(doc.token_endpoint, `${BASE}/token`)
  assert.deepEqual(doc.code_challenge_methods_supported, ['S256'])
})

test('a code is exchanged for an ID token that the platform accepts, with the nonce and groups it was asked for', () => {
  const stub = make()
  const { verifier, challenge } = pkce()
  const redirect = stub.authorize(authorizeParams(challenge))
  assert.equal(redirect.status, 302)
  const params = back(redirect)
  assert.equal(params.get('state'), 'state-1')
  assert.equal(params.get('iss'), ISSUER)
  const answer = exchange(stub, params.get('code'), verifier)
  assert.equal(answer.status, 200)
  assert.equal(answer.body.token_type, 'Bearer')

  const verdict = createOidcAuthenticator({ issuer: ISSUER, audience: ['c1'], jwks: stub.jwks(), roleMap: ROLE_MAP, now: () => NOW })
    .inspect({ authorization: `Bearer ${answer.body.id_token}` }, { nonce: 'nonce-1' })
  assert.deepEqual(verdict.actor, { id: 'stub-registrar', kind: 'person', roles: ['registrar'], provider: { subject: 'stub-registrar', email: null } })
})

test('an unknown client or an unregistered redirect address is never redirected to', () => {
  const stub = make()
  const { challenge } = pkce()
  for (const bad of [{ client_id: 'nobody' }, { redirect_uri: 'https://evil.example/cb' }, { redirect_uri: `${REDIRECT}/../x` }, { redirect_uri: undefined }]) {
    const result = stub.authorize(authorizeParams(challenge, bad))
    assert.equal(result.status, 400, JSON.stringify(bad))
    assert.equal(result.headers.location, undefined)
  }
})

test('state, a nonce and an S256 challenge are all required; a request without them gets an error and no code', () => {
  const stub = make()
  const { challenge } = pkce()
  for (const bad of [
    { state: undefined }, { nonce: undefined }, { code_challenge: undefined }, { code_challenge_method: 'plain' }, { code_challenge: 'short' },
    { response_type: 'token' }, { scope: 'profile' }, { login_hint: 'nobody' },
  ]) {
    const result = stub.authorize(authorizeParams(challenge, bad))
    assert.equal(result.status, 302, JSON.stringify(bad))
    assert.ok(back(result).get('error'), JSON.stringify(bad))
    assert.equal(back(result).get('code'), null, JSON.stringify(bad))
  }
})

test('a code works once; a replay is refused', () => {
  const stub = make()
  const { verifier, challenge } = pkce()
  const code = back(stub.authorize(authorizeParams(challenge))).get('code')
  assert.equal(exchange(stub, code, verifier).status, 200)
  const replay = exchange(stub, code, verifier)
  assert.equal(replay.status, 400)
  assert.equal(replay.body.error, 'invalid_grant')
})

test('a wrong verifier, redirect or client secret fails, and a failed try spends the code', () => {
  const stub = make()
  const { verifier, challenge } = pkce()
  const fresh = () => back(stub.authorize(authorizeParams(challenge))).get('code')
  assert.equal(exchange(stub, fresh(), pkce().verifier).body.error, 'invalid_grant', 'wrong verifier')
  assert.equal(exchange(stub, fresh(), verifier, { redirect_uri: 'https://evil.example/cb' }).body.error, 'invalid_grant', 'wrong redirect')
  assert.equal(exchange(stub, fresh(), verifier, { client_secret: 'guess' }).body.error, 'invalid_client', 'wrong secret')
  assert.equal(exchange(stub, fresh(), verifier, { client_secret: undefined }).body.error, 'invalid_client', 'no secret')
  const spent = fresh()
  exchange(stub, spent, pkce().verifier)
  assert.equal(exchange(stub, spent, verifier).status, 400, 'the right verifier after a wrong one is too late')
  assert.equal(exchange(stub, fresh(), verifier, { grant_type: 'password' }).body.error, 'unsupported_grant_type')
})

test('a code expires after a minute', () => {
  const stub = make()
  const { verifier, challenge } = pkce()
  const code = back(stub.authorize(authorizeParams(challenge))).get('code')
  clock.time += 61 * 1000
  assert.equal(exchange(stub, code, verifier).body.error, 'invalid_grant')
  clock.time = Date.parse(NOW)
})

test('the platform can reach the provider in memory, and only the provider', async () => {
  const stub = make()
  const discovery = await (await stub.fetch(`${BASE}/.well-known/openid-configuration`)).json()
  assert.equal(discovery.issuer, ISSUER)
  assert.equal((await (await stub.fetch(`${BASE}/jwks`)).json()).keys.length, 1)
  await assert.rejects(() => stub.fetch('https://example.com/token'), TypeError)
  await assert.rejects(() => stub.fetch(`${BASE}-other/jwks`), TypeError)
})

test('the provider needs an issuer, a client and a person to sign in', () => {
  assert.throws(() => createStubIdentityProvider({ clients: [{ clientId: 'c', redirectUris: ['http://x'] }], users: USERS }), TypeError)
  assert.throws(() => make({ clients: [] }), TypeError)
  assert.throws(() => make({ clients: [{ clientId: 'c1' }] }), TypeError)
  assert.throws(() => make({ users: [] }), TypeError)
  assert.throws(() => make({ users: [{ login: 'a', sub: 'a' }] }), TypeError)
})

test('people() lists the chooser\'s people in the chooser\'s order with their marks', () => {
  const provider = make({ users: [
    { login: 'student', sub: 's1', name: 'Maya Student', email: 'maya@example.edu', label: 'Student', groups: [] },
    { login: 'visitor', sub: 's2', email: 'visitor@example.test', label: 'MUST BE REFUSED: outside the domain', groups: [] },
  ] })
  assert.deepEqual(provider.people(), [
    { login: 'student', name: 'Maya Student', email: 'maya@example.edu', label: 'Student' },
    { login: 'visitor', name: 'visitor@example.test', email: 'visitor@example.test', label: 'MUST BE REFUSED: outside the domain' },
  ])
})

test('people() falls back to the login when a person has no name or address', () => {
  assert.deepEqual(make().people(), [
    { login: 'registrar', name: 'registrar', email: '', label: '' },
    { login: 'student', name: 'student', email: '', label: '' },
  ])
})
