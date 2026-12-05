import test from 'node:test'
import assert from 'node:assert/strict'
import { SignInConfigError } from './sign-in.js'
import { STUB_CLIENT_ID, STUB_ISSUER, STUB_PATH, signInFromEnvironment } from './sign-in-setup.js'
import { GOOGLE_ISSUER, createStubIdentityProvider } from './stub-idp.js'

const SECRET = 'a-session-secret-that-is-long-enough-for-use'
const PROVIDER = {
  PLATFORM_OIDC_PROVIDER_PROFILE: 'oidc',
  PLATFORM_OIDC_ISSUER: 'https://login.college.edu',
  PLATFORM_OIDC_AUDIENCE: 'highered-api',
  PLATFORM_OIDC_JWKS_URI: 'https://login.college.edu/keys',
  PLATFORM_OIDC_ROLE_MAP_FILE: 'roles.json',
}
const BROWSER = {
  PLATFORM_OIDC_CLIENT_ID: 'highered-web',
  PLATFORM_OIDC_REDIRECT_URI: 'https://platform.college.edu/v1/platform/auth/callback',
  PLATFORM_SESSION_SECRET: SECRET,
}
const readFile = () => JSON.stringify({ 'Registrar Office': 'registrar' })

test('with no sign-in settings only the development tokens work', async () => {
  const result = await signInFromEnvironment({ env: {} })
  assert.deepEqual(result, { mode: 'off', bearer: null, signIn: null, stub: null })
})

test('provider settings alone accept bearer tokens; browser sign-in is added only when its settings are all there', async () => {
  const bearerOnly = await signInFromEnvironment({ env: PROVIDER, readFile })
  assert.equal(bearerOnly.mode, 'provider')
  assert.ok(bearerOnly.bearer)
  assert.equal(bearerOnly.signIn, null)

  const stub = createStubIdentityProvider({
    issuer: PROVIDER.PLATFORM_OIDC_ISSUER, baseUrl: PROVIDER.PLATFORM_OIDC_ISSUER,
    clients: [{ clientId: 'highered-web', redirectUris: [BROWSER.PLATFORM_OIDC_REDIRECT_URI] }], users: [{ login: 'a', sub: 'a', groups: ['g'] }],
  })
  const full = await signInFromEnvironment({ env: { ...PROVIDER, ...BROWSER }, readFile, fetchImpl: stub.fetch })
  assert.equal(full.mode, 'provider')
  assert.ok(full.signIn)
  assert.equal(full.stub, null)
})

test('a half set up provider or browser sign-in stops start-up and names what is missing', async () => {
  const { PLATFORM_OIDC_JWKS_URI: _drop, ...missingKeys } = PROVIDER
  await assert.rejects(signInFromEnvironment({ env: missingKeys, readFile }), /half set up/)
  const { PLATFORM_SESSION_SECRET: _secret, ...noSecret } = BROWSER
  await assert.rejects(signInFromEnvironment({ env: { ...PROVIDER, ...noSecret }, readFile }), /PLATFORM_SESSION_SECRET/)
  await assert.rejects(signInFromEnvironment({ env: BROWSER, readFile }), /provider settings/)
})

test('the stub provider is never the configured issuer unless the local flag is set', async () => {
  const unflagged = await signInFromEnvironment({ env: {} })
  assert.equal(unflagged.stub, null)
  assert.equal(unflagged.mode, 'off')
  for (const value of ['', 'false', 'yes', '1', 'TRUE']) {
    assert.equal((await signInFromEnvironment({ env: { PLATFORM_OIDC_STUB: value } })).stub, null, value)
  }
  for (const value of ['true', 'google']) {
    const flagged = await signInFromEnvironment({ env: { PLATFORM_OIDC_STUB: value } })
    assert.equal(flagged.mode, 'stub')
    assert.equal(flagged.stub.issuer, GOOGLE_ISSUER, `${value} simulates Google`)
    assert.equal(flagged.bearer, null, 'its tokens are not bearer credentials')
    assert.equal(flagged.stub.discovery().authorization_endpoint, `http://127.0.0.1:8787${STUB_PATH}/authorize`)
  }
  const generic = await signInFromEnvironment({ env: { PLATFORM_OIDC_STUB: 'generic' } })
  assert.equal(generic.stub.issuer, STUB_ISSUER, 'the older group-based stand-in stays available')
})

test('the stub provider is refused in production, off this machine, and beside real provider settings', async () => {
  for (const value of ['true', 'google', 'generic']) {
    const flavor = { PLATFORM_OIDC_STUB: value }
    await assert.rejects(signInFromEnvironment({ env: { ...flavor, NODE_ENV: 'production' } }), SignInConfigError, `${value} in production`)
    await assert.rejects(signInFromEnvironment({ env: flavor, host: '0.0.0.0' }), /this machine/, `${value} off loopback`)
    await assert.rejects(signInFromEnvironment({ env: { ...flavor, ...PROVIDER }, readFile }), SignInConfigError, `${value} beside real settings`)
  }
  const flag = { PLATFORM_OIDC_STUB: 'true' }
  await assert.rejects(signInFromEnvironment({ env: { ...flag, NODE_ENV: 'production' } }), SignInConfigError)
  await assert.rejects(signInFromEnvironment({ env: flag, host: '0.0.0.0' }), /this machine/)
  await assert.rejects(signInFromEnvironment({ env: flag, host: 'platform.college.edu' }), SignInConfigError)
  await assert.rejects(signInFromEnvironment({ env: { ...flag, PLATFORM_OIDC_ISSUER: 'https://login.college.edu' } }), /beside real provider settings/)
  await assert.rejects(signInFromEnvironment({ env: { ...flag, ...PROVIDER }, readFile }), SignInConfigError)
  for (const host of ['127.0.0.1', 'localhost', '::1']) assert.equal((await signInFromEnvironment({ env: flag, host })).mode, 'stub', host)
})

test('a stub sign-in works from the start-up result alone', async () => {
  const { signIn, stub } = await signInFromEnvironment({ env: { PLATFORM_OIDC_STUB: 'true' } })
  const { location, cookies } = signIn.begin({ returnTo: '/workspace', loginHint: 'advisor' })
  const provider = stub.authorize(Object.fromEntries(new URL(location).searchParams))
  const done = await signIn.complete({
    query: Object.fromEntries(new URL(provider.headers.location).searchParams),
    headers: { cookie: cookies[0].split(';')[0] },
  })
  assert.equal(done.ok, true)
  assert.deepEqual(done.actor.roles, ['advisor'])
  assert.equal(new URL(location).searchParams.get('client_id'), STUB_CLIENT_ID)
})

test('an unknown or missing profile stops sign-in from starting instead of leaving it open', async () => {
  const { PLATFORM_OIDC_PROVIDER_PROFILE, ...withoutProfile } = { ...PROVIDER }
  assert.ok(PLATFORM_OIDC_PROVIDER_PROFILE)
  await assert.rejects(signInFromEnvironment({ env: withoutProfile, readFile }), SignInConfigError)
  for (const profile of ['netscape', 'OKTA', ' okta']) {
    await assert.rejects(signInFromEnvironment({ env: { ...PROVIDER, PLATFORM_OIDC_PROVIDER_PROFILE: profile }, readFile }), SignInConfigError, profile)
  }
})

test('an issuer that does not belong to the chosen profile stops sign-in from starting', async () => {
  await assert.rejects(signInFromEnvironment({ env: { ...PROVIDER, PLATFORM_OIDC_PROVIDER_PROFILE: 'okta' }, readFile }), /issuer address for the okta profile/)
})


test('an environment-only role map uses the same reviewed provider authorization without reading a file', async () => {
 const env = { ...PROVIDER, PLATFORM_OIDC_ROLE_MAP_FILE: undefined, PLATFORM_OIDC_ROLE_MAP_JSON: JSON.stringify({ 'Registrar Office': 'registrar' }) }
 const result = await signInFromEnvironment({ env, readFile: () => { throw Error('must not read a role-map file') } })
 assert.equal(result.mode, 'provider'); assert.equal(result.bearer.keyCount(), 0)
 await assert.rejects(signInFromEnvironment({ env: { ...env, PLATFORM_OIDC_ROLE_MAP_FILE: 'roles.json' }, readFile }), /Choose PLATFORM_OIDC_ROLE_MAP_JSON or PLATFORM_OIDC_ROLE_MAP_FILE/)
 await assert.rejects(signInFromEnvironment({ env: { ...env, PLATFORM_OIDC_ROLE_MAP_JSON: '{PRIVATE-CANARY' }, readFile }), error => error instanceof SignInConfigError && !error.message.includes('PRIVATE-CANARY'))
 await assert.rejects(signInFromEnvironment({ env: { ...env, PLATFORM_OIDC_ROLE_MAP_JSON: JSON.stringify({ group: 'PRIVATE-CANARY' }) }, readFile }), error => error instanceof SignInConfigError && !error.message.includes('PRIVATE-CANARY'))
 await assert.rejects(signInFromEnvironment({ env: { ...env, PLATFORM_OIDC_STUB: 'true' }, readFile }), /cannot sit beside real provider/)
})
