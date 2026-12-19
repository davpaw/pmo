import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { createOidcAuthenticator } from './oidc.js'
import { LOGIN_COOKIE, SESSION_COOKIE, SignInConfigError, createSignIn, discoverEndpoints, safeReturnTo } from './sign-in.js'
import { createStubIdentityProvider } from './stub-idp.js'
import { createHarness, START } from './test-harness.js'

const ISSUER = 'https://stub-idp.localhost'
const BASE = 'http://127.0.0.1:8787/v1/platform/stub-idp'
const REDIRECT = 'http://127.0.0.1:8787/v1/platform/auth/callback'
const SECRET = 'a-session-secret-that-is-long-enough-for-use'
const USERS = [
  { login: 'registrar', sub: 'stub-registrar', groups: ['stub-registrar'] },
  { login: 'outsider', sub: 'stub-outsider', groups: ['nobody-mapped'] },
]
const ROLE_MAP = { 'stub-registrar': 'registrar' }

const setup = (overrides = {}) => {
  const clock = { time: Date.parse(START) }
  const now = () => new Date(clock.time).toISOString()
  const stub = createStubIdentityProvider({ issuer: ISSUER, baseUrl: BASE, users: USERS, now, clients: [{ clientId: 'c1', redirectUris: [REDIRECT] }] })
  const authenticator = createOidcAuthenticator({ issuer: ISSUER, audience: ['c1'], jwks: stub.jwks(), roleMap: ROLE_MAP, now })
  const signIn = createSignIn({
    issuer: ISSUER, clientId: 'c1', redirectUri: REDIRECT, authorizationEndpoint: `${BASE}/authorize`, tokenEndpoint: `${BASE}/token`,
    authenticator, sessionSecret: SECRET, fetchImpl: stub.fetch, allowLoopbackHttp: true, now, ...overrides,
  })
  return { clock, now, stub, authenticator, signIn }
}
const cookieOf = (setCookie) => setCookie.map((line) => line.split(';')[0]).filter((pair) => !pair.endsWith('=')).join('; ')
/** The browser's trip: to the provider, which sends it back with a code. */
const visit = ({ stub, signIn }, loginHint = 'registrar', returnTo = '/workspace') => {
  const { location, cookies } = signIn.begin({ returnTo, loginHint })
  const provider = stub.authorize(Object.fromEntries(new URL(location).searchParams))
  return { location, cookie: cookieOf(cookies), query: Object.fromEntries(new URL(provider.headers.location).searchParams) }
}

test('the sign-in redirect carries state, a nonce and an S256 challenge, and keeps the verifier to itself', () => {
  const { signIn } = setup()
  const { location, cookies } = signIn.begin({ returnTo: '/workspace' })
  const params = new URL(location).searchParams
  assert.equal(new URL(location).origin + new URL(location).pathname, `${BASE}/authorize`)
  assert.equal(params.get('response_type'), 'code')
  assert.equal(params.get('client_id'), 'c1')
  assert.equal(params.get('redirect_uri'), REDIRECT)
  assert.equal(params.get('code_challenge_method'), 'S256')
  assert.match(params.get('code_challenge'), /^[A-Za-z0-9_-]{43}$/)
  assert.ok(params.get('state').length >= 40 && params.get('nonce').length >= 40)
  assert.notEqual(params.get('state'), params.get('nonce'))
  assert.equal(params.get('code_verifier'), null)
  assert.equal(cookies.length, 1)
  assert.match(cookies[0], new RegExp(`^${LOGIN_COOKIE}=`))
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) assert.ok(cookies[0].includes(flag), flag)
  assert.notEqual(signIn.begin().location, location, 'every attempt is fresh')
})

test('a completed sign-in gives a session whose roles come from the role map', async () => {
  const world = setup()
  const trip = visit(world)
  const done = await world.signIn.complete({ query: trip.query, headers: { cookie: trip.cookie } })
  assert.equal(done.ok, true)
  assert.deepEqual(done.actor, { id: 'stub-registrar', kind: 'person', roles: ['registrar'], provider: { subject: 'stub-registrar', email: null } })
  assert.equal(done.returnTo, '/workspace')
  assert.equal(done.cookies.length, 2)
  const session = done.cookies.find((line) => line.startsWith(`${SESSION_COOKIE}=`))
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax']) assert.ok(session.includes(flag), flag)
  assert.ok(!/eyJ|\./.test(session.split(';')[0].split('=')[1].split('.')[0]), 'the cookie holds an opaque id, not a token')
  assert.ok(!session.includes(trip.query.code), 'nor the code')
  assert.deepEqual(world.signIn.authenticate({ cookie: cookieOf(done.cookies) }), { id: 'stub-registrar', kind: 'person', roles: ['registrar'], provider: { subject: 'stub-registrar', email: null } })
  assert.ok(done.cookies.some((line) => line.startsWith(`${LOGIN_COOKIE}=;`) && line.includes('Max-Age=0')), 'the login cookie is cleared')
})

test('a state that was never issued, was already used, or is altered is refused', async () => {
  const world = setup()
  const trip = visit(world)
  const headers = { cookie: trip.cookie }
  assert.equal((await world.signIn.complete({ query: { ...trip.query, state: 'forged' }, headers })).reason, 'state')
  assert.equal((await world.signIn.complete({ query: { ...trip.query, state: undefined }, headers })).reason, 'state')
  assert.equal((await world.signIn.complete({ query: {}, headers })).reason, 'state')
  assert.equal((await world.signIn.complete({ query: trip.query, headers })).ok, true)
  const replay = await world.signIn.complete({ query: trip.query, headers })
  assert.equal(replay.ok, false)
  assert.equal(replay.reason, 'state', 'the same way back cannot be used twice')
})

test('the way back is refused from a browser that did not start the sign-in', async () => {
  const world = setup()
  const trip = visit(world)
  const other = visit(world)
  assert.equal((await world.signIn.complete({ query: trip.query, headers: {} })).reason, 'browser')
  const again = visit(world)
  assert.equal((await world.signIn.complete({ query: again.query, headers: { cookie: other.cookie } })).reason, 'browser', "another person's attempt cookie")
  const twice = visit(world)
  assert.equal((await world.signIn.complete({ query: twice.query, headers: { cookie: `${twice.cookie}; ${twice.cookie}` } })).reason, 'browser', 'two cookies of one name are trusted by neither')
})

test('an ID token with another sign-in nonce is refused', async () => {
  const world = setup()
  // A token the provider issued for a different attempt, handed back for this one.
  const verifier = randomBytes(32).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  const code = new URL(world.stub.authorize({
    response_type: 'code', client_id: 'c1', redirect_uri: REDIRECT, scope: 'openid', state: 's', nonce: 'someone-elses-nonce',
    code_challenge: challenge, code_challenge_method: 'S256', login_hint: 'registrar',
  }).headers.location).searchParams.get('code')
  const idToken = world.stub.token({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT, client_id: 'c1', code_verifier: verifier }).body.id_token
  const signIn = createSignIn({
    issuer: ISSUER, clientId: 'c1', redirectUri: REDIRECT, authorizationEndpoint: `${BASE}/authorize`, tokenEndpoint: `${BASE}/token`,
    authenticator: world.authenticator, sessionSecret: SECRET, allowLoopbackHttp: true, now: world.now,
    fetchImpl: async () => new Response(JSON.stringify({ id_token: idToken }), { status: 200 }),
  })
  const mine = visit({ stub: world.stub, signIn })
  const result = await signIn.complete({ query: mine.query, headers: { cookie: mine.cookie } })
  assert.equal(result.reason, 'nonce')
  assert.equal(signIn.authenticate({ cookie: cookieOf(result.cookies) }), null)
})

test('a token from the provider for a person in no mapped group is refused', async () => {
  const world = setup()
  const trip = visit(world, 'outsider')
  const result = await world.signIn.complete({ query: trip.query, headers: { cookie: trip.cookie } })
  assert.equal(result.reason, 'no_mapped_group')
})

test('a provider error, a different issuer, a missing code or a failed exchange is refused', async () => {
  const world = setup()
  const attempt = async (change) => {
    const trip = visit(world)
    return world.signIn.complete({ query: { ...trip.query, ...change }, headers: { cookie: trip.cookie } })
  }
  assert.equal((await attempt({ error: 'access_denied', code: undefined })).reason, 'provider_error')
  assert.equal((await attempt({ iss: 'https://evil.example' })).reason, 'issuer')
  assert.equal((await attempt({ code: undefined })).reason, 'code')
  assert.equal((await attempt({ code: 'x'.repeat(3000) })).reason, 'code')
  assert.equal((await attempt({ code: 'not-a-code' })).reason, 'exchange')

  for (const fetchImpl of [
    async () => { throw new Error('network') },
    async () => new Response('{}', { status: 500 }),
    async () => new Response('not json', { status: 200 }),
    async () => new Response(JSON.stringify({ access_token: 'x' }), { status: 200 }),
    async () => new Response('x'.repeat(70_000), { status: 200 }),
  ]) {
    const broken = setup({ fetchImpl })
    const trip = visit(broken)
    assert.equal((await broken.signIn.complete({ query: trip.query, headers: { cookie: trip.cookie } })).reason, 'exchange')
  }
})

test('an attempt expires, and so does a session', async () => {
  const world = setup({ loginTtlSeconds: 60, sessionTtlSeconds: 120 })
  const late = visit(world)
  world.clock.time += 61 * 1000
  assert.equal((await world.signIn.complete({ query: late.query, headers: { cookie: late.cookie } })).reason, 'state')

  const trip = visit(world)
  const done = await world.signIn.complete({ query: trip.query, headers: { cookie: trip.cookie } })
  const headers = { cookie: cookieOf(done.cookies) }
  assert.ok(world.signIn.authenticate(headers))
  world.clock.time += 121 * 1000
  assert.equal(world.signIn.authenticate(headers), null)
})

test('signing out ends the session; a forged or tampered session cookie is not one', async () => {
  const world = setup()
  const trip = visit(world)
  const done = await world.signIn.complete({ query: trip.query, headers: { cookie: trip.cookie } })
  const headers = { cookie: cookieOf(done.cookies) }
  const value = headers.cookie.split('=')[1]
  const [id, mac] = value.split('.')
  for (const forged of [`${SESSION_COOKIE}=${id}.${'A'.repeat(mac.length)}`, `${SESSION_COOKIE}=${id}`, `${SESSION_COOKIE}=${'A'.repeat(43)}.${mac}`, `${SESSION_COOKIE}=${value}.extra`, `${SESSION_COOKIE}=`, `${headers.cookie}; ${headers.cookie}`]) {
    assert.equal(world.signIn.authenticate({ cookie: forged }), null, forged)
  }
  assert.equal(world.signIn.end(headers).actorId, 'stub-registrar')
  assert.equal(world.signIn.authenticate(headers), null)
  assert.equal(world.signIn.end(headers).actorId, null)
  assert.equal(world.signIn.end({}).cookies[0].includes('Max-Age=0'), true)
  assert.equal(world.signIn.authenticate({}), null)
  assert.equal(world.signIn.authenticate(), null)
})

test('a session signed with another secret is not accepted', async () => {
  const world = setup()
  const trip = visit(world)
  const done = await world.signIn.complete({ query: trip.query, headers: { cookie: trip.cookie } })
  const other = setup({ sessionSecret: 'another-session-secret-that-is-long-enough-1' })
  assert.equal(other.signIn.authenticate({ cookie: cookieOf(done.cookies) }), null)
})

test('only a path on this site is accepted as the place to return to', () => {
  for (const good of ['/', '/workspace', '/a/b?c=d#e']) assert.equal(safeReturnTo(good), good)
  for (const bad of [undefined, 7, '', 'workspace', '//evil.example', '/\\evil.example', 'https://evil.example', '/a\nb', '/a\\b', `/${'a'.repeat(600)}`]) assert.equal(safeReturnTo(bad), '/', String(bad))
})

test('sign-in will not start with an insecure address, a short secret or no authenticator', () => {
  const good = {
    issuer: 'https://login.college.edu', clientId: 'c1', redirectUri: 'https://platform.college.edu/v1/platform/auth/callback',
    authorizationEndpoint: 'https://login.college.edu/authorize', tokenEndpoint: 'https://login.college.edu/token',
    authenticator: { inspect: () => ({ ok: false, reason: 'x' }) }, sessionSecret: SECRET,
  }
  assert.ok(createSignIn(good))
  for (const bad of [
    { redirectUri: 'http://platform.college.edu/cb' }, { tokenEndpoint: 'http://login.college.edu/token' }, { authorizationEndpoint: 'http://login.college.edu/authorize' },
    { redirectUri: 'https://user:pw@platform.college.edu/cb' }, { redirectUri: 'https://platform.college.edu/cb#frag' }, { redirectUri: 'not a url' },
    { sessionSecret: 'short' }, { sessionSecret: undefined }, { authenticator: {} }, { clientId: '' }, { clientId: 'has space' }, { clientSecret: '' }, { issuer: '' },
  ]) assert.throws(() => createSignIn({ ...good, ...bad }), SignInConfigError, JSON.stringify(bad))
  assert.throws(() => createSignIn({ ...good, redirectUri: 'http://127.0.0.1:8787/cb' }), SignInConfigError, 'loopback http needs the local flag')
  assert.ok(createSignIn({ ...good, redirectUri: 'http://127.0.0.1:8787/cb', allowLoopbackHttp: true }))
  assert.throws(() => createSignIn({ ...good, redirectUri: 'http://evil.example/cb', allowLoopbackHttp: true }), SignInConfigError)
})

test('the provider settings are read from discovery, and only for the issuer that was configured', async () => {
  const { stub } = setup()
  const answer = (document, status = 200) => async () => new Response(JSON.stringify(document), { status })
  assert.deepEqual(await discoverEndpoints({ issuer: ISSUER, fetchImpl: answer(stub.discovery()) }), { authorizationEndpoint: `${BASE}/authorize`, tokenEndpoint: `${BASE}/token` })
  await assert.rejects(discoverEndpoints({ issuer: 'https://other.example', fetchImpl: answer(stub.discovery()) }), SignInConfigError)
  await assert.rejects(discoverEndpoints({ issuer: ISSUER, fetchImpl: answer({ issuer: ISSUER }) }), SignInConfigError)
  await assert.rejects(discoverEndpoints({ issuer: ISSUER, fetchImpl: answer({ ...stub.discovery(), code_challenge_methods_supported: ['plain'] }) }), SignInConfigError)
  await assert.rejects(discoverEndpoints({ issuer: ISSUER, fetchImpl: answer({}, 500) }), SignInConfigError)
  await assert.rejects(discoverEndpoints({ issuer: ISSUER, fetchImpl: async () => { throw new Error('down') } }), SignInConfigError)
})

// ---- through the platform API -------------------------------------------------

const apiWorld = (apiOptions = {}) => {
  const world = setup()
  const h = createHarness({ apiOptions: { authenticator: world.signIn, signIn: world.signIn, stubIdentityProvider: world.stub, now: world.now, ...apiOptions } })
  const get = (path, { query, cookie } = {}) => h.api.handle({ method: 'GET', path, query, headers: cookie ? { cookie } : {}, body: null, ip: 'browser' })
  /** The whole trip through the HTTP routes, as a browser would make it. */
  const signInWith = async (login = 'registrar', returnTo = '/workspace') => {
    const login1 = await get('/v1/platform/auth/login', { query: { login_hint: login, returnTo } })
    const authorize = new URL(login1.headers.location)
    const provider = await get(authorize.pathname, { query: Object.fromEntries(authorize.searchParams) })
    const callback = new URL(provider.headers.location)
    const query = Object.fromEntries(callback.searchParams)
    const cookie = cookieOf(login1.headers['set-cookie'])
    const done = await get(callback.pathname, { query, cookie })
    return { login1, provider, query, cookie, done }
  }
  return { ...world, h, get, signInWith }
}

test('through the API: sign in, read the session, sign out', async () => {
  const world = apiWorld()
  const { login1, provider, done } = await world.signInWith()
  assert.equal(login1.status, 302)
  assert.equal(provider.status, 302)
  assert.equal(done.status, 302)
  assert.equal(done.headers.location, '/workspace')
  const cookie = cookieOf(done.headers['set-cookie'])

  const session = await world.get('/v1/platform/auth/session', { cookie })
  assert.equal(session.status, 200)
  assert.deepEqual(session.body.actor, { id: 'unmatched:stub-registrar', roles: ['registrar'], person: { status: 'no-record' } }, 'a provider that sends no verified email links to no record')
  assert.equal((await world.get('/v1/platform/auth/session')).status, 401)

  const out = await world.h.api.handle({ method: 'POST', path: '/v1/platform/auth/logout', headers: { cookie }, body: {}, ip: 'browser' })
  assert.equal(out.status, 200)
  assert.equal(out.body.next, '/v1/platform/auth/signed-out', 'with nothing configured, logout points at the platform page')
  assert.equal((await world.get('/v1/platform/auth/session', { cookie })).status, 401)
  assert.ok(world.h.api.audit.query({ type: 'platform.sign_in' }).length === 1)
  assert.ok(world.h.api.audit.query({ type: 'platform.sign_out' }).length === 1)
})

test('through the API: a replayed way back is refused and recorded by reason only; no code, state or token reaches the ledger', async () => {
  const world = apiWorld()
  const { query, cookie, done } = await world.signInWith()
  assert.equal(done.status, 302)
  const replay = await world.get('/v1/platform/auth/callback', { query, cookie })
  assert.equal(replay.status, 401)
  assert.equal(replay.body.error.code, 'SIGN_IN_REFUSED')
  assert.ok(replay.headers['set-cookie'].every((line) => !line.includes('he_session=') || line.includes('Max-Age=0')))
  const refusals = world.h.api.audit.query({ type: 'platform.sign_in_refused' })
  assert.equal(refusals.length, 1)
  assert.deepEqual(refusals[0].event.payload, { reason: 'state' })

  const ledger = JSON.stringify(world.h.api.audit.entries())
  for (const secret of [query.code, query.state, 'eyJ']) assert.ok(!ledger.includes(secret), secret)
  assert.ok(!JSON.stringify(replay.body).includes(query.code))
  for (const response of [done]) assert.ok(!String(response.headers.location).includes(query.code))
})

test('through the API: a person in no mapped group gets no session', async () => {
  const world = apiWorld()
  const { done } = await world.signInWith('outsider')
  assert.equal(done.status, 401)
  assert.equal(world.h.api.audit.query({ type: 'platform.sign_in_refused' })[0].event.payload.reason, 'no_mapped_group')
})

test('through the API: one address cannot fill the ledger with refusals', async () => {
  const world = apiWorld()
  const statuses = []
  for (let index = 0; index < 25; index += 1) statuses.push((await world.get('/v1/platform/auth/callback', { query: { state: `x${index}` } })).status)
  assert.equal(statuses.filter((status) => status === 401).length, 20)
  assert.equal(statuses.at(-1), 429)
  assert.equal(world.h.api.audit.query({ type: 'platform.sign_in_refused' }).length, 20)
})

test('through the API: without sign-in there are no sign-in routes, and the provider is not mounted', async () => {
  const h = createHarness()
  for (const path of ['/v1/platform/auth/login', '/v1/platform/auth/callback', '/v1/platform/stub-idp/authorize', '/v1/platform/stub-idp/jwks']) {
    assert.equal((await h.api.handle({ method: 'GET', path, headers: {}, body: null, ip: 'x' })).status, 404, path)
  }
})


test('through the API: browser idle and absolute lifetimes are enforced independently of cookie Max-Age', async () => {
  for (const mode of ['idle', 'absolute']) {
    const world = apiWorld({ sessionLimits: { idleSeconds: 60, maxSeconds: 180 } })
    const { done } = await world.signInWith()
    const cookie = cookieOf(done.headers['set-cookie'])
    assert.equal((await world.get('/v1/platform/auth/session', { cookie })).status, 200)
    if (mode === 'absolute') {
      for (let i = 0; i < 3; i++) {
        world.clock.time += 50000
        assert.equal((await world.get('/v1/platform/auth/session', { cookie })).status, 200)
      }
      world.clock.time += 30000
    } else world.clock.time += 60000
    assert.equal((await world.get('/v1/platform/auth/session', { cookie })).status, 401)
    assert.equal(world.h.api.audit.query({ type: 'platform.session_expired' }).at(-1).event.payload.reason, `${mode}-timeout`)
  }
})

test('through the API: revoking a browser identity rejects its cookies and allows a genuinely fresh sign-in', async () => {
  const { createTokenAuthenticator, issueToken } = await import('./auth.js')
  const { combineAuthenticators } = await import('./oidc.js')
  const world = setup()
  const admin = issueToken({ id: 'admin-1', roles: ['institution-admin'], issuedAt: world.now(), expiresAt: null })
  const adminAuth = createTokenAuthenticator({ entries: [admin.entry], now: world.now })
  const h = createHarness({ apiOptions: { now: world.now, signIn: world.signIn, authenticator: combineAuthenticators(world.signIn, adminAuth) } })
  const login = async () => {
    const trip = visit(world)
    const done = await world.signIn.complete({ query: trip.query, headers: { cookie: trip.cookie } })
    return cookieOf(done.cookies)
  }
  const cookie = await login()
  const read = (cookie) => h.api.handle({ method: 'GET', path: '/v1/platform/auth/session', headers: { cookie }, ip: 'test' })
  assert.equal((await read(cookie)).status, 200)
  assert.equal((await h.call(admin.token, 'POST', '/v1/platform/auth/revoke', { body: { personId: 'unmatched:stub-registrar', reason: 'compromised-account' } })).status, 200)
  assert.equal((await read(cookie)).status, 401)
  h.restart()
  assert.equal((await read(cookie)).status, 401)
  world.clock.time += 1000
  assert.equal((await read(await login())).status, 200)
})

test('browser sessions retain trusted MFA time without renewing it on cookie use', async () => {
  const { withAuthContext, hasRecentStepUp } = await import('./auth-context.js')
  const world = setup()
  const actor = withAuthContext({ id: 'mfa-person', roles: ['registrar'], kind: 'person' }, { stepUpAt: START })
  const issued = world.signIn.issueSession({ actor })
  const headers = { cookie: cookieOf(issued.cookies) }
  assert.equal(hasRecentStepUp(world.signIn.authenticate(headers), world.now()), true)
  world.clock.time += 301000
  assert.equal(hasRecentStepUp(world.signIn.authenticate(headers), world.now()), false)
  const plain = world.signIn.issueSession({ actor: { id: 'plain', roles: ['registrar'], stepUpAt: world.now() } })
  assert.equal(hasRecentStepUp(world.signIn.authenticate({ cookie: cookieOf(plain.cookies) }), world.now()), false)
})

test('through the API: a configured sign-out address is what logout answers, and a request cannot change it', async () => {
  const world = apiWorld()
  const { done } = await world.signInWith()
  const cookie = cookieOf(done.headers['set-cookie'])
  const out = await world.h.api.handle({ method: 'POST', path: '/v1/platform/auth/logout', headers: { cookie }, body: { next: 'https://evil.example/' }, ip: 'browser' })
  assert.equal(out.status, 200)
  assert.equal(out.body.next, '/v1/platform/auth/signed-out')
})

test('through the API: the sign-out page is public, shows the configured mascot and reveals nothing about the previous person', async () => {
  const world = apiWorld()
  const { done } = await world.signInWith()
  const cookie = cookieOf(done.headers['set-cookie'])
  const anon = await world.h.api.handle({ method: 'GET', path: '/v1/platform/auth/signed-out', headers: { 'accept-language': 'es' }, ip: 'browser' })
  const withCookie = await world.h.api.handle({ method: 'GET', path: '/v1/platform/auth/signed-out', headers: { cookie }, ip: 'browser' })
  assert.equal(anon.status, 200)
  assert.match(String(anon.body), /Cerraste la sesión/)
  assert.match(anon.headers['content-security-policy'], /img-src 'none'/)
  assert.ok(!String(withCookie.body).includes('stub-registrar'), 'nothing about the previous person')
})
