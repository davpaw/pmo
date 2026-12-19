import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createOidcAuthenticator } from './oidc.js'
import { createSignIn } from './sign-in.js'
import { createStubIdentityProvider } from './stub-idp.js'
import { createTokenAuthenticator, issueToken } from './auth.js'
import { createPasskeys, passkeySettingsFromEnvironment, PasskeyConfigError, PASSKEYS_KEY } from './passkeys.js'
import { createPasskeyDevice } from './test-passkey-device.js'
import { createHarness, START } from './test-harness.js'

const ISSUER = 'https://stub-idp.localhost'
const BASE = 'http://127.0.0.1:8787/v1/platform/stub-idp'
const REDIRECT = 'http://127.0.0.1:8787/v1/platform/auth/callback'
const SECRET = 'a-session-secret-that-is-long-enough-for-use'
const PASSKEY_ORIGIN = 'http://localhost:8787'
const SETTINGS = { rpId: 'localhost', origins: [PASSKEY_ORIGIN], recentLoginSeconds: 600, reloginDays: 30 }
const ROLE_MAP = { 'stub-registrar': 'registrar', 'stub-student': 'student' }
const USERS = [
  { login: 'registrar', sub: 'stub-registrar', groups: ['stub-registrar'] },
  { login: 'student', sub: 'stub-student', groups: ['stub-student'] },
]
const PERSON = 'unmatched:stub-registrar'
const cookieOf = (setCookie) => setCookie.map((line) => line.split(';')[0]).filter((pair) => !pair.endsWith('=')).join('; ')

/** The platform with browser sign-in through a stub provider, passkeys on, an admin token, and a clock the test controls. */
const world = (apiOptions = {}) => {
  const clock = { time: Date.parse(START) }
  const now = () => new Date(clock.time).toISOString()
  const stub = createStubIdentityProvider({ issuer: ISSUER, baseUrl: BASE, users: USERS, now, clients: [{ clientId: 'c1', redirectUris: [REDIRECT] }] })
  const authenticator = createOidcAuthenticator({ issuer: ISSUER, audience: ['c1'], jwks: stub.jwks(), roleMap: ROLE_MAP, now })
  const signIn = createSignIn({ issuer: ISSUER, clientId: 'c1', redirectUri: REDIRECT, authorizationEndpoint: `${BASE}/authorize`, tokenEndpoint: `${BASE}/token`, authenticator, sessionSecret: SECRET, fetchImpl: stub.fetch, allowLoopbackHttp: true, now })
  const admin = issueToken({ id: 'admin-1', roles: ['institution-admin'], issuedAt: START, expiresAt: null })
  const tokens = createTokenAuthenticator({ entries: [admin.entry], now })
  const h = createHarness({ apiOptions: { signIn, stubIdentityProvider: stub, now, passkeys: SETTINGS, authenticator: { authenticate: (headers) => tokens.authenticate(headers) || signIn.authenticate(headers) }, ...apiOptions } })
  const request = (method, path, { cookie, body, query, ip = 'browser', headers = {} } = {}) => h.api.handle({ method, path, query, headers: { ...(cookie ? { cookie } : {}), ...headers }, body: body ?? (method === 'POST' ? {} : null), ip })
  /** The whole standard login, as a browser makes it. */
  const standardLogin = async (login = 'registrar') => {
    const first = await request('GET', '/v1/platform/auth/login', { query: { login_hint: login, returnTo: '/' } })
    const authorize = new URL(first.headers.location)
    const provider = await request('GET', authorize.pathname, { query: Object.fromEntries(authorize.searchParams) })
    const callback = new URL(provider.headers.location)
    const done = await request('GET', callback.pathname, { query: Object.fromEntries(callback.searchParams), cookie: cookieOf(first.headers['set-cookie']) })
    assert.equal(done.status, 302, 'the standard login succeeds')
    return cookieOf(done.headers['set-cookie'])
  }
  const enroll = async (cookie, device = createPasskeyDevice(), label = 'My laptop') => {
    const begun = await request('POST', '/v1/platform/auth/passkey/register/options', { cookie })
    assert.equal(begun.status, 200, JSON.stringify(begun.body))
    const done = await request('POST', '/v1/platform/auth/passkey/register/verify', { cookie, body: { challengeId: begun.body.challengeId, response: device.create(begun.body.options), label } })
    assert.equal(done.status, 201, JSON.stringify(done.body))
    return { device, begun, done }
  }
  const options = () => request('POST', '/v1/platform/auth/passkey/login/options')
  const signInWith = async (device, deviceOptions = {}, { challengeId, ip } = {}) => {
    const asked = await options()
    return request('POST', '/v1/platform/auth/passkey/login/verify', { ip, body: { challengeId: challengeId ?? asked.body.challengeId, response: device.get(asked.body.options, deviceOptions) } })
  }
  const events = (type) => h.api.audit.entries().map((row) => row.event).filter((event) => event.type === type)
  return { clock, now, h, signIn, admin, request, standardLogin, enroll, options, signInWith, events }
}

test('passkey settings are checked: a college domain, https origins on it, and sensible windows', () => {
  const storage = { getItem: () => null, setItem: () => {} }
  assert.ok(createPasskeys({ storage, ...SETTINGS }))
  for (const bad of [
    { rpId: undefined }, { rpId: 'Not A Domain' }, { origins: [] }, { origins: ['http://login.college.edu'] }, { origins: ['https://evil.example'] },
    { rpId: 'college.edu', origins: ['https://college.edu.evil.example'] }, { origins: ['https://localhost/path'] }, { recentLoginSeconds: 5 }, { recentLoginSeconds: 99999 }, { reloginDays: 0 }, { reloginDays: 1000 },
  ]) assert.throws(() => createPasskeys({ storage, ...SETTINGS, ...bad }), PasskeyConfigError, JSON.stringify(bad))
  assert.ok(createPasskeys({ storage, rpId: 'college.edu', origins: ['https://login.college.edu'] }), 'a subdomain of the relying-party id is allowed')
  assert.equal(passkeySettingsFromEnvironment({}), null, 'with no relying-party id, passkeys are off')
  assert.deepEqual(passkeySettingsFromEnvironment({ PLATFORM_PASSKEY_RP_ID: 'college.edu', PLATFORM_PASSKEY_RELOGIN_DAYS: '14' }, { origin: 'https://login.college.edu' }),
    { rpId: 'college.edu', rpName: 'HigherEd', origins: ['https://login.college.edu'], recentLoginSeconds: 600, reloginDays: 14 })
})

test('a passkey can be enrolled only from a session the standard login made a short time ago', async () => {
  const w = world()
  assert.equal((await w.request('POST', '/v1/platform/auth/passkey/register/options')).status, 401, 'no session')
  // an LMS launch or Atlas key session is not the standard login
  const lms = cookieOf(w.signIn.issueSession({ actor: { id: 'stub-registrar', kind: 'person', roles: ['registrar'], provider: { subject: 'stub-registrar', email: null } } }).cookies)
  const refusedLms = await w.request('POST', '/v1/platform/auth/passkey/register/options', { cookie: lms })
  assert.equal(refusedLms.status, 403)
  assert.equal(refusedLms.body.error.details.reason, 'standard_login_required')
  const cookie = await w.standardLogin()
  const begun = await w.request('POST', '/v1/platform/auth/passkey/register/options', { cookie })
  assert.equal(begun.status, 200)
  assert.equal(begun.body.options.attestation, 'none')
  assert.equal(begun.body.options.authenticatorSelection.userVerification, 'required')
  assert.equal(begun.body.options.authenticatorSelection.residentKey, 'required')
  assert.equal(begun.body.options.rp.id, 'localhost')
  w.clock.time += 601_000
  const stale = await w.request('POST', '/v1/platform/auth/passkey/register/options', { cookie })
  assert.equal(stale.status, 403)
  assert.equal(stale.body.error.details.reason, 'recent_login_required')
  assert.equal(w.events('platform.passkey_refused').length, 2, 'both refusals are audited')
})

test('a passkey signs the person back in as the same identity, with the same kind of session', async () => {
  const w = world()
  const cookie = await w.standardLogin()
  const { device } = await w.enroll(cookie)
  assert.equal(w.events('platform.passkey_enrolled').length, 1)
  const listed = await w.request('GET', '/v1/platform/auth/passkeys', { cookie })
  assert.equal(listed.status, 200)
  assert.equal(listed.body.passkeys.length, 1)
  assert.deepEqual(Object.keys(listed.body.passkeys[0]).sort(), ['createdAt', 'id', 'label', 'lastUsedAt', 'transports'])
  await w.request('POST', '/v1/platform/auth/logout', { cookie })
  assert.equal((await w.request('GET', '/v1/platform/auth/session', { cookie })).status, 401, 'the old session is gone')

  w.clock.time += 3600_000
  const signedIn = await w.signInWith(device)
  assert.equal(signedIn.status, 200, JSON.stringify(signedIn.body))
  const session = signedIn.headers['set-cookie']
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax']) assert.ok(session[0].includes(flag), flag)
  const me = await w.request('GET', '/v1/platform/auth/session', { cookie: cookieOf(session) })
  assert.equal(me.status, 200)
  assert.deepEqual(me.body.actor.roles, ['registrar'], 'roles come from the role map')
  assert.equal(me.body.actor.id, PERSON)
  assert.equal(me.body.stepUpVerified, false, 'a passkey is not the provider’s multi-factor step-up')
  const signIns = w.events('platform.sign_in')
  assert.equal(signIns.at(-1).payload.via, 'passkey')
  assert.ok((await w.request('GET', '/v1/platform/auth/passkeys', { cookie: cookieOf(session) })).body.passkeys[0].lastUsedAt, 'last use is recorded')
  // a passkey session is not the standard login, so it cannot enroll another passkey
  const again = await w.request('POST', '/v1/platform/auth/passkey/register/options', { cookie: cookieOf(session) })
  assert.equal(again.body.error.details.reason, 'standard_login_required')
})

test('the platform keeps no face data: only a public key, counter, transports, label, times and the identity it signs in as', async () => {
  const w = world()
  const cookie = await w.standardLogin()
  const { device } = await w.enroll(cookie)
  await w.signInWith(device)
  const raw = JSON.parse(fs.readFileSync(`${w.h.dir}/records/${PASSKEYS_KEY}.json`, 'utf8'))
  const [row] = Object.values(raw.credentials)
  assert.deepEqual(Object.keys(row).sort(), ['counter', 'createdAt', 'email', 'groups', 'label', 'lastUsedAt', 'personId', 'publicKey', 'standardLoginAt', 'subject', 'transports'])
  assert.equal(row.personId, PERSON)
  assert.deepEqual(row.groups, ['stub-registrar'])
  const ledger = JSON.stringify(w.h.api.audit.entries())
  assert.ok(!ledger.includes(row.publicKey), 'the key is not in the audit ledger')
  for (const type of ['platform.passkey_enrolled', 'platform.sign_in']) assert.ok(w.events(type).length, type)
  for (const event of w.events('platform.passkey_enrolled')) assert.deepEqual(Object.keys(event.payload), ['transports'])
})

test('replayed, expired, wrong-origin, wrong-rpId, no-verification and counter-regression answers are refused and audited', async () => {
  const w = world()
  const cookie = await w.standardLogin()
  const { device } = await w.enroll(cookie)
  const refusedWith = async (answer, reason) => {
    assert.equal(answer.status, 401)
    assert.equal(answer.body.error.details.reason, reason)
    assert.equal(answer.headers['set-cookie'], undefined, 'no session is started')
  }
  // a challenge cannot be used twice
  const asked = await w.options()
  const good = device.get(asked.body.options, { counter: 5 })
  const first = await w.request('POST', '/v1/platform/auth/passkey/login/verify', { body: { challengeId: asked.body.challengeId, response: good } })
  assert.equal(first.status, 200)
  await refusedWith(await w.request('POST', '/v1/platform/auth/passkey/login/verify', { body: { challengeId: asked.body.challengeId, response: good } }), 'challenge')
  // an expired challenge
  const slow = await w.options()
  w.clock.time += 301_000
  await refusedWith(await w.request('POST', '/v1/platform/auth/passkey/login/verify', { body: { challengeId: slow.body.challengeId, response: device.get(slow.body.options, { counter: 6 }) } }), 'challenge')
  // a signature made for another site, another relying-party id, without user verification, or with the counter going backwards
  await refusedWith(await w.signInWith(device, { origin: 'https://evil.example', counter: 7 }), 'verification')
  await refusedWith(await w.signInWith(device, { rpId: 'evil.example', counter: 7 }), 'verification')
  await refusedWith(await w.signInWith(device, { verified: false, counter: 7 }), 'verification')
  await refusedWith(await w.signInWith(device, { counter: 3 }), 'verification')
  // an answer to a different challenge than the one issued
  const mismatched = await w.options()
  await refusedWith(await w.request('POST', '/v1/platform/auth/passkey/login/verify', { body: { challengeId: mismatched.body.challengeId, response: device.get(mismatched.body.options, { counter: 8, challenge: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' }) } }), 'verification')
  // an unknown passkey, and junk
  await refusedWith(await w.signInWith(createPasskeyDevice(), { counter: 9 }), 'unknown_passkey')
  await refusedWith(await w.request('POST', '/v1/platform/auth/passkey/login/verify', { body: { challengeId: 'nope', response: 'x' } }), 'challenge')
  assert.ok(w.events('platform.passkey_sign_in_refused').length >= 9, 'every refusal is audited')
  assert.ok(w.events('platform.passkey_sign_in_refused').every((event) => typeof event.payload.reason === 'string' && Object.keys(event.payload).length === 1), 'a refusal names only the check that failed')
  // the good device still works afterwards, with a later counter
  assert.equal((await w.signInWith(device, { counter: 10 })).status, 200)
})

test('a revoked person, a removed passkey, an old standard login or a lost group send the person to the standard login', async () => {
  // revoked through the administrator route: the passkeys are removed with the sign-ins
  const w = world()
  const cookie = await w.standardLogin()
  const { device } = await w.enroll(cookie)
  const revoke = await w.request('POST', '/v1/platform/auth/revoke', { headers: { authorization: `Bearer ${w.admin.token}` }, body: { personId: PERSON, reason: 'offboarding' } })
  assert.equal(revoke.status, 200)
  assert.equal(w.events('platform.passkeys_removed').length, 1)
  const afterRevoke = await w.signInWith(device, { counter: 2 })
  assert.equal(afterRevoke.status, 401)
  assert.equal(afterRevoke.body.error.details.reason, 'unknown_passkey')

  // a revocation recorded after enrolment is caught at sign-in too, even if the passkey record were still there
  const v = world()
  const c2 = await v.standardLogin()
  const enrolled = await v.enroll(c2)
  v.clock.time += 1000
  const file = `${v.h.dir}/records/access-sessions-v1.json`
  const state = JSON.parse(fs.readFileSync(file, 'utf8'))
  state.revoked[PERSON] = { at: v.clock.time, reason: 'lost-device' }
  fs.writeFileSync(file, JSON.stringify(state))
  v.clock.time += 1000
  const stillThere = JSON.parse(fs.readFileSync(`${v.h.dir}/records/${PASSKEYS_KEY}.json`, 'utf8'))
  assert.equal(Object.keys(stillThere.credentials).length, 1, 'the passkey record was not removed by this revocation')
  const principalRevoked = await v.signInWith(enrolled.device, { counter: 2 })
  assert.equal(principalRevoked.status, 401)
  assert.equal(principalRevoked.body.error.details.reason, 'revoked')
  assert.equal(JSON.parse(fs.readFileSync(`${v.h.dir}/records/${PASSKEYS_KEY}.json`, 'utf8')).credentials[enrolled.device.credentialId], undefined, 'the passkey is removed when the revocation is found')

  // a passkey the person removed
  const r = world()
  const c3 = await r.standardLogin()
  const mine = await r.enroll(c3)
  const id = (await r.request('GET', '/v1/platform/auth/passkeys', { cookie: c3 })).body.passkeys[0].id
  assert.equal((await r.request('POST', '/v1/platform/auth/passkeys/remove', { cookie: c3, body: { id: 'not-mine' } })).status, 404)
  assert.equal((await r.request('POST', '/v1/platform/auth/passkeys/remove', { cookie: c3, body: { id } })).status, 200)
  assert.equal((await r.signInWith(mine.device, { counter: 2 })).body.error.details.reason, 'unknown_passkey')
  assert.equal(r.events('platform.passkey_removed').length, 1)

  // the standard login is older than the re-login window, and a new standard login makes the passkey usable again
  const o = world()
  const c4 = await o.standardLogin()
  const old = await o.enroll(c4)
  o.clock.time += 31 * 86_400_000
  const tooOld = await o.signInWith(old.device, { counter: 2 })
  assert.equal(tooOld.status, 401)
  assert.equal(tooOld.body.error.details.reason, 'relogin_required')
  await o.standardLogin()
  assert.equal((await o.signInWith(old.device, { counter: 3 })).status, 200, 'a new standard login refreshes the window')

  // the person no longer has a mapped group: the role map has nothing for them
  const g = world()
  const c5 = await g.standardLogin()
  const lost = await g.enroll(c5)
  const original = g.signIn.rolesFor
  g.signIn.rolesFor = () => []
  const noGroup = await g.signInWith(lost.device, { counter: 2 })
  g.signIn.rolesFor = original
  assert.equal(noGroup.status, 401)
  assert.equal(noGroup.body.error.details.reason, 'no_mapped_group')
})

test('another person cannot enroll as someone else or take their passkey, and a spent registration challenge is useless', async () => {
  const w = world()
  const registrar = await w.standardLogin('registrar')
  const student = await w.standardLogin('student')
  const begun = await w.request('POST', '/v1/platform/auth/passkey/register/options', { cookie: registrar })
  const device = createPasskeyDevice()
  const answer = device.create(begun.body.options)
  // the student cannot finish the registrar's challenge
  const stolen = await w.request('POST', '/v1/platform/auth/passkey/register/verify', { cookie: student, body: { challengeId: begun.body.challengeId, response: answer } })
  assert.equal(stolen.status, 400)
  assert.equal(stolen.body.error.details.reason, 'challenge')
  // and the challenge is spent: the registrar's own try now fails too
  const spent = await w.request('POST', '/v1/platform/auth/passkey/register/verify', { cookie: registrar, body: { challengeId: begun.body.challengeId, response: answer } })
  assert.equal(spent.status, 400)
  // the same device cannot be registered twice
  await w.enroll(registrar, device)
  const second = await w.request('POST', '/v1/platform/auth/passkey/register/options', { cookie: registrar })
  assert.ok(second.body.options.excludeCredentials.length === 1, 'the device is excluded from a second enrolment')
  const dup = await w.request('POST', '/v1/platform/auth/passkey/register/verify', { cookie: registrar, body: { challengeId: second.body.challengeId, response: device.create(second.body.options) } })
  assert.equal(dup.status, 400)
  assert.equal(dup.body.error.details.reason, 'duplicate')
  // the student sees none of the registrar's passkeys
  assert.equal((await w.request('GET', '/v1/platform/auth/passkeys', { cookie: student })).body.passkeys.length, 0)
  assert.equal((await w.request('POST', '/v1/platform/auth/passkeys/remove', { cookie: student, body: { id: (await w.request('GET', '/v1/platform/auth/passkeys', { cookie: registrar })).body.passkeys[0].id } })).status, 404)
})

test('the sign-in endpoints are rate limited per address, and failed attempts stop being recorded past the limit', async () => {
  const w = world({ rateLimit: { limit: 3, failedAuthLimit: 2, windowMs: 60_000 } })
  const statuses = []
  for (let n = 0; n < 5; n++) statuses.push((await w.request('POST', '/v1/platform/auth/passkey/login/options', { ip: 'attacker' })).status)
  assert.deepEqual(statuses, [200, 200, 200, 429, 429])
  assert.equal((await w.request('POST', '/v1/platform/auth/passkey/login/options', { ip: 'someone-else' })).status, 200)
  // failed sign-ins: the first few (the limit, then the one that crosses it) are answered and audited, the rest are 429 and leave no entry
  const failures = []
  for (let n = 0; n < 5; n++) failures.push((await w.request('POST', '/v1/platform/auth/passkey/login/verify', { ip: 'guesser', body: { challengeId: 'nope', response: {} } })).status)
  assert.deepEqual(failures, [401, 401, 401, 429, 429])
  assert.equal(w.events('platform.passkey_sign_in_refused').length, 3, 'the ledger is not filled by one address')
})

test('without passkey settings the routes do not exist', async () => {
  const w = world({ passkeys: null, signIn: undefined })
  const off = await w.request('POST', '/v1/platform/auth/passkey/login/options')
  assert.equal(off.status, 404)
})

test('the session says how it began, the role map turns saved groups into roles, and the setup reads passkey settings', async () => {
  const w = world()
  const cookie = await w.standardLogin()
  const info = w.signIn.sessionInfo({ cookie })
  assert.equal(info.method, 'oidc')
  assert.equal(info.standardLoginAt, w.clock.time)
  assert.deepEqual(info.groups, ['stub-registrar'])
  assert.equal(w.signIn.sessionInfo({}), null)
  const other = cookieOf(w.signIn.issueSession({ actor: { id: 'x', kind: 'person', roles: ['student'] } }).cookies)
  assert.deepEqual({ method: w.signIn.sessionInfo({ cookie: other }).method, at: w.signIn.sessionInfo({ cookie: other }).standardLoginAt }, { method: 'other', at: null })
  assert.deepEqual(w.signIn.rolesFor(['stub-registrar', 'unmapped', 7]), ['registrar'])
  assert.deepEqual(w.signIn.rolesFor(undefined), [])
  const { signInFromEnvironment } = await import('./sign-in-setup.js')
  const stub = await signInFromEnvironment({ env: { PLATFORM_OIDC_STUB: 'true', PLATFORM_PASSKEY_RP_ID: 'localhost' }, host: '127.0.0.1', port: 8787 })
  assert.equal(stub.signIn.passkeySettings.rpId, 'localhost')
  assert.deepEqual(stub.signIn.passkeySettings.origins, ['http://127.0.0.1:8787'])
  const off = await signInFromEnvironment({ env: { PLATFORM_OIDC_STUB: 'true' }, host: '127.0.0.1', port: 8787 })
  assert.equal(off.signIn.passkeySettings, null, 'no relying-party id means passkeys stay off')
})

test('the front door page is served with its nonce header, offers face unlock right after the college login, and keeps the college login', async () => {
  const w = world()
  const page = await w.request('GET', '/v1/platform/auth/sign-in', { query: { returnTo: '/#/atlas' }, headers: { 'accept-language': 'es-MX,es;q=0.9' } })
  assert.equal(page.status, 200)
  assert.match(page.headers['content-type'], /^text\/html/)
  const nonce = /<script nonce="([^"]+)"/.exec(page.body)[1]
  assert.equal(page.headers['content-security-policy'], `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'`)
  assert.equal(page.headers['permissions-policy'], 'camera=(), microphone=(), geolocation=()')
  assert.match(page.body, /<html lang="es"/)
  assert.ok(page.body.includes('href="/v1/platform/auth/login?returnTo=%2F%23%2Fatlas"'))
  const second = await w.request('GET', '/v1/platform/auth/sign-in')
  assert.notEqual(/<script nonce="([^"]+)"/.exec(second.body)[1], nonce, 'a new nonce for every response')
  assert.match(second.body, /<html lang="en"/)

  // straight after the college login the person lands on the offer; a return to an API path is not detoured
  const first = await w.request('GET', '/v1/platform/auth/login', { query: { login_hint: 'registrar', returnTo: '/#/atlas' } })
  const authorize = new URL(first.headers.location)
  const provider = await w.request('GET', authorize.pathname, { query: Object.fromEntries(authorize.searchParams) })
  const callback = new URL(provider.headers.location)
  const done = await w.request('GET', callback.pathname, { query: Object.fromEntries(callback.searchParams), cookie: cookieOf(first.headers['set-cookie']) })
  assert.equal(done.status, 302)
  assert.equal(done.headers.location, '/v1/platform/auth/sign-in?offer=1&returnTo=%2F%23%2Fatlas')
  const link = await w.request('GET', '/v1/platform/auth/login', { query: { login_hint: 'registrar', returnTo: '/v1/platform/auth/sign-in?offer=1&ask=1&returnTo=%2F' } })
  const authorize2 = new URL(link.headers.location)
  const provider2 = await w.request('GET', authorize2.pathname, { query: Object.fromEntries(authorize2.searchParams) })
  const callback2 = new URL(provider2.headers.location)
  const done2 = await w.request('GET', callback2.pathname, { query: Object.fromEntries(callback2.searchParams), cookie: cookieOf(link.headers['set-cookie']) })
  assert.equal(done2.headers.location, '/v1/platform/auth/sign-in?offer=1&ask=1&returnTo=%2F', 'the Preferences link lands on the offer, once')

  const offer = await w.request('GET', '/v1/platform/auth/sign-in', { query: { offer: '1', ask: '1', returnTo: '/' } })
  assert.match(offer.body, /data-mode="offer" data-ask="1"/)
})

test('without passkey settings the front door is the college login alone, and the redirect after login is unchanged', async () => {
  const w = world({ passkeys: null })
  const page = await w.request('GET', '/v1/platform/auth/sign-in')
  assert.equal(page.status, 200)
  assert.doesNotMatch(page.body, /data-do=/, 'no face unlock controls')
  assert.equal((page.body.match(/<script/g) || []).length, 1, 'only the small script that sends the chosen person to the college login')
  // The stand-in provider is on here, so the college login button is the drop-down of its people.
  assert.match(page.body, /<select data-pick-select><option value="registrar">registrar<\/option><option value="student">student<\/option><\/select>/)
  assert.match(page.body, /data-pick-go data-college="\/v1\/platform\/auth\/login\?returnTo=%2F"/)
  const first = await w.request('GET', '/v1/platform/auth/login', { query: { login_hint: 'registrar', returnTo: '/' } })
  const authorize = new URL(first.headers.location)
  const provider = await w.request('GET', authorize.pathname, { query: Object.fromEntries(authorize.searchParams) })
  const callback = new URL(provider.headers.location)
  const done = await w.request('GET', callback.pathname, { query: Object.fromEntries(callback.searchParams), cookie: cookieOf(first.headers['set-cookie']) })
  assert.equal(done.headers.location, '/')
})
