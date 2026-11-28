import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac, generateKeyPairSync, sign } from 'node:crypto'
import { combineAuthenticators, createOidcAuthenticator, OidcConfigError } from './oidc.js'
import { createTokenAuthenticator, issueToken } from './auth.js'

const ISSUER = 'https://login.college.edu'
const AUDIENCE = 'highered-platform'
const NOW = '2026-10-19T12:00:00.000Z'
const at = Date.parse(NOW) / 1000
const ROLE_MAP = { 'Registrar Office': 'registrar', 'IT Admins': ['institution-admin', 'data-steward'], Students: 'student' }

const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 })
const ec = generateKeyPairSync('ec', { namedCurve: 'P-256' })
const other = generateKeyPairSync('rsa', { modulusLength: 2048 })
const jwkOf = (pair, kid) => ({ ...pair.publicKey.export({ format: 'jwk' }), kid, use: 'sig' })
const JWKS = { keys: [jwkOf(rsa, 'rsa-1'), jwkOf(ec, 'ec-1')] }

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
const claimsFor = (overrides = {}) => ({ iss: ISSUER, aud: AUDIENCE, sub: 'u-1001', iat: at - 60, exp: at + 3600, groups: ['Registrar Office'], ...overrides })
const makeToken = ({ claims = claimsFor(), alg = 'RS256', kid = 'rsa-1', key = rsa.privateKey } = {}) => {
  const head = `${b64({ alg, kid, typ: 'JWT' })}.${b64(claims)}`
  const signature = alg === 'ES256' ? sign('sha256', Buffer.from(head), { key, dsaEncoding: 'ieee-p1363' }) : sign('sha256', Buffer.from(head), key)
  return `${head}.${signature.toString('base64url')}`
}
const bearer = (token) => ({ authorization: `Bearer ${token}` })
const make = (options = {}) => createOidcAuthenticator({ issuer: ISSUER, audience: AUDIENCE, jwks: JWKS, roleMap: ROLE_MAP, now: () => NOW, ...options })

test('a token the provider signed is accepted and its groups become platform roles', () => {
  const auth = make()
  assert.deepEqual(auth.authenticate(bearer(makeToken())), { id: 'u-1001', kind: 'person', roles: ['registrar'], provider: { subject: 'u-1001', email: null } })
  assert.deepEqual(auth.authenticate(bearer(makeToken({ claims: claimsFor({ groups: ['IT Admins', 'Registrar Office', 'Unmapped'] }) }))).roles.sort(), ['data-steward', 'institution-admin', 'registrar'])
  assert.deepEqual(auth.authenticate(bearer(makeToken({ claims: claimsFor({ groups: 'Students', aud: ['other', AUDIENCE] }) }))).roles, ['student'])
})

test('an elliptic-curve key signs too', () => {
  const token = makeToken({ alg: 'ES256', kid: 'ec-1', key: ec.privateKey })
  assert.equal(make().authenticate(bearer(token)).id, 'u-1001')
})

test('a person in no mapped group is refused, not given a default role', () => {
  const auth = make()
  assert.equal(auth.authenticate(bearer(makeToken({ claims: claimsFor({ groups: ['Unmapped'] }) }))), null)
  assert.equal(auth.authenticate(bearer(makeToken({ claims: claimsFor({ groups: undefined }) }))), null)
  assert.equal(auth.authenticate(bearer(makeToken({ claims: claimsFor({ groups: ['institution-admin'] }) }))), null, 'a role name in a token is not a grant')
})

test('wrong issuer, audience, expiry, not-yet-valid and over-long lifetimes are refused', () => {
  const auth = make()
  for (const bad of [
    { iss: 'https://evil.example' }, { aud: 'someone-else' }, { aud: undefined }, { exp: at - 3600 }, { exp: undefined },
    { nbf: at + 3600 }, { iat: at + 3600 }, { exp: at + 10 * 24 * 3600, iat: at }, { sub: '' }, { sub: 'a b<script>' }, { sub: 7 },
  ]) assert.equal(auth.authenticate(bearer(makeToken({ claims: claimsFor(bad) }))), null, JSON.stringify(bad))
  assert.equal(auth.authenticate(bearer(makeToken({ claims: claimsFor({ exp: at - 30 }) }))).id, 'u-1001', 'a little clock skew is allowed')
})

test('a forged, altered or differently signed token is refused', () => {
  const auth = make()
  const good = makeToken()
  const [head, , signature] = good.split('.')
  assert.equal(auth.authenticate(bearer(`${head}.${b64(claimsFor({ groups: ['IT Admins'] }))}.${signature}`)), null, 'claims changed after signing')
  assert.equal(auth.authenticate(bearer(makeToken({ key: other.privateKey }))), null, 'signed by someone else')
  assert.equal(auth.authenticate(bearer(makeToken({ kid: 'rsa-9' }))), null, 'a key we do not hold')
})

test('"none" and shared-secret algorithms are refused, including the public key used as a secret', () => {
  const auth = make()
  const claims = b64(claimsFor({ groups: ['IT Admins'] }))
  assert.equal(auth.authenticate(bearer(`${b64({ alg: 'none' })}.${claims}.`)), null)
  assert.equal(auth.authenticate(bearer(`${b64({ alg: 'none', kid: 'rsa-1' })}.${claims}.abc`)), null)
  const publicPem = rsa.publicKey.export({ type: 'spki', format: 'pem' })
  const head = `${b64({ alg: 'HS256', kid: 'rsa-1' })}.${claims}`
  const hs = createHmac('sha256', publicPem).update(head).digest('base64url')
  assert.equal(auth.authenticate(bearer(`${head}.${hs}`)), null)
  for (const alg of ['__proto__', 'constructor', 'RS512', 7]) assert.equal(auth.authenticate(bearer(`${b64({ alg, kid: 'rsa-1' })}.${claims}.abc`)), null, String(alg))
})

test('anything that is not a well formed bearer JWT is refused without throwing', () => {
  const auth = make()
  for (const header of [undefined, '', 'Bearer', 'Bearer abc', 'Bearer a.b.c', 'Basic dXNlcjpwYXNz', `Bearer ${'a'.repeat(9000)}.b.c`, 'Bearer !!.@@.##']) {
    assert.equal(auth.authenticate({ authorization: header }), null, String(header))
  }
  assert.equal(auth.authenticate(), null)
})

test('a role map that names a role the platform does not have, or an insecure address, stops start-up', () => {
  assert.throws(() => make({ roleMap: { Staff: 'superuser' } }), OidcConfigError)
  assert.throws(() => make({ roleMap: {} }), OidcConfigError)
  assert.throws(() => make({ issuer: 'http://login.college.edu' }), OidcConfigError)
  assert.throws(() => make({ audience: '' }), OidcConfigError)
  assert.throws(() => make({ jwksUri: 'http://login.college.edu/keys' }), OidcConfigError)
})

test('keys are loaded from the provider, a bad answer never replaces working keys, and an unknown key triggers one refresh', async () => {
  let calls = 0
  let answer = { ok: true, status: 200, text: async () => JSON.stringify(JWKS) }
  const clock = { value: NOW }
  const auth = make({ jwks: undefined, jwksUri: 'https://login.college.edu/keys', now: () => clock.value, fetchImpl: async (url) => { calls += 1; assert.equal(url, 'https://login.college.edu/keys'); return answer } })
  assert.equal(auth.authenticate(bearer(makeToken())), null, 'no keys held yet')
  await new Promise((resolve) => setTimeout(resolve, 10))
  assert.equal(calls, 1, 'the unknown key started a refresh')
  assert.equal(auth.authenticate(bearer(makeToken())).id, 'u-1001')
  assert.equal(auth.authenticate(bearer(makeToken({ kid: 'rsa-9' }))), null)
  assert.equal(auth.authenticate(bearer(makeToken({ kid: 'rsa-8' }))), null)
  await new Promise((resolve) => setTimeout(resolve, 10))
  assert.equal(calls, 1, 'not more than one refresh a minute')

  answer = { ok: true, status: 200, text: async () => JSON.stringify({ keys: [] }) }
  await assert.rejects(auth.refresh(), /no usable signing keys/)
  answer = { ok: false, status: 500, text: async () => '' }
  await assert.rejects(auth.refresh(), /500/)
  assert.equal(auth.keyCount(), 2)
  assert.equal(auth.authenticate(bearer(makeToken())).id, 'u-1001', 'the working keys stayed')
})

test('private parameters and weak or encryption keys in a published key set are not used', () => {
  const weak = generateKeyPairSync('rsa', { modulusLength: 1024 })
  const auth = make({ jwks: { keys: [{ ...rsa.privateKey.export({ format: 'jwk' }), kid: 'rsa-1' }, { ...jwkOf(weak, 'weak') }, { ...jwkOf(other, 'enc'), use: 'enc' }] } })
  assert.equal(auth.keyCount(), 1)
  assert.equal(auth.authenticate(bearer(makeToken())).id, 'u-1001')
  assert.equal(auth.authenticate(bearer(makeToken({ kid: 'weak', key: weak.privateKey }))), null)
  assert.equal(auth.authenticate(bearer(makeToken({ kid: 'enc', key: other.privateKey }))), null)
})

test('an audience list accepts a token meant for any one of them, and none other', () => {
  const auth = make({ audience: [AUDIENCE, 'browser-client'] })
  assert.equal(auth.authenticate(bearer(makeToken())).id, 'u-1001')
  assert.equal(auth.authenticate(bearer(makeToken({ claims: claimsFor({ aud: 'browser-client' }) }))).id, 'u-1001')
  assert.equal(auth.authenticate(bearer(makeToken({ claims: claimsFor({ aud: 'someone-else' }) }))), null)
  assert.throws(() => make({ audience: [AUDIENCE, ''] }), OidcConfigError)
  assert.throws(() => make({ audience: [] }), OidcConfigError)
})

test('a sign-in nonce, when asked for, must match exactly; a token without one is refused', () => {
  const auth = make()
  const withNonce = makeToken({ claims: claimsFor({ nonce: 'n-1' }) })
  assert.equal(auth.inspect(bearer(withNonce), { nonce: 'n-1' }).ok, true)
  assert.equal(auth.inspect(bearer(withNonce), { nonce: 'n-2' }).reason, 'nonce')
  assert.equal(auth.inspect(bearer(makeToken()), { nonce: 'n-1' }).reason, 'nonce')
  assert.equal(auth.inspect(bearer(withNonce), { nonce: 7 }).reason, 'nonce')
  assert.equal(auth.inspect(bearer(withNonce)).ok, true, 'a bearer request carries no nonce to check')
})

test('combined authenticators let the first match decide', () => {
  const dev = issueToken({ id: 'dev-1', roles: ['auditor'], expiresAt: null })
  const combined = combineAuthenticators(make(), createTokenAuthenticator({ entries: [dev.entry] }))
  assert.equal(combined.authenticate(bearer(makeToken())).id, 'u-1001')
  assert.equal(combined.authenticate(bearer(dev.token)).id, 'dev-1')
  assert.equal(combined.authenticate(bearer('x'.repeat(40))), null)
})


test('the platform revokes signed provider tokens, including an unseen token issued before the cutoff', async () => {
  const { createHarness } = await import('./test-harness.js')
  let time = Date.parse(NOW)
  const now = () => new Date(time).toISOString()
  const admin = issueToken({ id: 'admin-1', roles: ['institution-admin'], issuedAt: now(), expiresAt: null })
  const h = createHarness({ apiOptions: { now, authenticator: combineAuthenticators(make({ now }), createTokenAuthenticator({ entries: [admin.entry], now })) } })
  const first = makeToken()
  assert.equal((await h.call(first, 'GET', '/v1/platform/consent')).status, 200)
  assert.equal((await h.call(admin.token, 'POST', '/v1/platform/auth/revoke', { body: { personId: 'unmatched:u-1001', reason: 'offboarding' } })).status, 200)
  assert.equal((await h.call(first, 'GET', '/v1/platform/consent')).status, 401)
  const unseen = makeToken({ claims: claimsFor({ jti: 'previously-unseen' }) })
  h.restart()
  assert.equal((await h.call(unseen, 'GET', '/v1/platform/consent')).status, 401)
  time += 2000
  const fresh = makeToken({ claims: claimsFor({ iat: time / 1000, exp: time / 1000 + 3600 }) })
  assert.equal((await h.call(fresh, 'GET', '/v1/platform/consent')).status, 200)
})

test('only signed MFA authentication evidence grants a recent step-up; token issuance is insufficient', async () => {
  const { AUTH_CONTEXT, hasRecentStepUp } = await import('./auth-context.js')
  const auth = make()
  for (const claims of [{}, { amr: ['pwd'], auth_time: at }, { amr: ['mfa'] }, { amr: ['mfa'], auth_time: at + 1 }, { amr: ['mfa'], auth_time: at - 301 }]) {
    const actor = auth.authenticate(bearer(makeToken({ claims: claimsFor(claims) })))
    assert.equal(hasRecentStepUp(actor, NOW), false)
  }
  const actor = auth.authenticate(bearer(makeToken({ claims: claimsFor({ amr: ['pwd', 'mfa'], auth_time: at - 30 }) })))
  assert.equal(hasRecentStepUp(actor, NOW), true)
  assert.equal(actor[AUTH_CONTEXT].stepUpAt, new Date((at - 30) * 1000).toISOString())
  assert.ok(!JSON.stringify(actor).includes('stepUpAt'))
})
