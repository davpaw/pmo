import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { createStubIdentityProvider } from './stub-idp.js'
import { createOidcAuthenticator } from './oidc.js'
import { createSignIn } from './sign-in.js'
import { createPlatformServer } from './server.js'
import { createHarness, START } from './test-harness.js'
import { LTI_BINDING_COOKIE, createLtiLaunch, subjectOf, toolTarget } from './lti-launch.js'
import { createLtiRegistrationStore } from './lti-registrations.js'
import { createPlatformStorage } from './file-storage.js'
import { LTI_SIM_PEOPLE, LTI_SIM_TOOL_LAUNCH_URL, createSimulatedLtiPlatform } from './simulated-lti-platform.js'

// The launch, end to end, through the real routes, against the simulated LMS (3.7.3). No network.
const TOOL = 'https://tool.northstar.example.edu'
const NS = 'https://purl.imsglobal.org/spec/lti/claim/'
const WORKSPACE = `${TOOL}/workspace`
const SECRET = 'a-session-secret-that-is-long-enough-for-use'
const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
const claimsOf = (jwt) => JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString('utf8'))
const pairs = (setCookie = []) => [].concat(setCookie).map((line) => line.split(';')[0]).filter((pair) => !pair.endsWith('=')).join('; ')
const records = LTI_SIM_PEOPLE.filter((item) => item.login !== 'nobody').map((item) => ({ kind: item.sourcedid.startsWith('S') ? 'student' : 'staff', id: item.sourcedid, email: item.email }))

const world = ({ simOptions = {}, apiOptions = {}, people = records, signedIn = true } = {}) => {
  const clock = { time: Date.parse(START) }
  const now = () => new Date(clock.time).toISOString()
  const lms = createSimulatedLtiPlatform({ env: {}, now, options: simOptions })
  let fetches = 0
  const countingFetch = (...args) => { fetches += 1; return lms.fetch(...args) }
  const idpBase = `${TOOL}/idp`
  // The college's own sign-in, as Google-style tokens that carry the person's verified address (the generic stand-in carries none).
  const users = [
    { login: 'student', sub: 'college-student', name: 'Maya Student', email: records[0].email, email_verified: true, hd: 'students.northstar.example.edu' },
    { login: 'admin', sub: 'college-admin', name: 'Ada Admin', email: 'ada.admin@northstar.example.edu', email_verified: true, hd: 'northstar.example.edu' },
    { login: 'outsider', sub: 'college-outsider', name: 'Out Sider', email: 'out.sider@elsewhere.example.com', email_verified: true },
  ]
  const idp = createStubIdentityProvider({ issuer: 'https://college.example.edu', baseUrl: idpBase, users, flavor: 'google', now, clients: [{ clientId: 'college', redirectUris: [`${TOOL}/v1/platform/auth/callback`] }] })
  const collegeAuth = createOidcAuthenticator({ issuer: 'https://college.example.edu', audience: ['college'], jwks: idp.jwks(), roleMapStyle: 'email-or-domain', roleMap: { 'domain:students.northstar.example.edu': 'student', 'ada.admin@northstar.example.edu': 'institution-admin' }, now })
  const signIn = createSignIn({
    issuer: 'https://college.example.edu', clientId: 'college', redirectUri: `${TOOL}/v1/platform/auth/callback`,
    authorizationEndpoint: `${idpBase}/authorize`, tokenEndpoint: `${idpBase}/token`, fetchImpl: idp.fetch,
    authenticator: collegeAuth, sessionSecret: SECRET, now,
  })
  const h = createHarness({ apiOptions: { now, authenticator: signIn, ...(signedIn ? { signIn } : {}), ltiRegistrationSeed: [lms.registration()], ltiFetch: countingFetch, demonstrationPeople: people, rateLimit: { failedAuthLimit: 1000 }, ...apiOptions } })
  const call = (method, path, { query, body, headers = {} } = {}) => h.api.handle({ method, path, query, headers, body: body ?? null, ip: 'browser' })
  /** The LMS starts a login at the tool; the tool answers with the redirect back to the LMS. */
  const login = async (who = {}, { params: edit = {} } = {}) => {
    const init = lms.loginInitiation({ login: 'learner-1', ...who })
    const params = { ...init.params, target_link_uri: WORKSPACE, ...edit }
    for (const [name, value] of Object.entries(params)) if (value === undefined) delete params[name]
    const response = await call('POST', '/v1/platform/lti/login', { body: params })
    const location = response.headers?.location
    const query = location ? Object.fromEntries(new URL(location).searchParams) : {}
    return { init, params, response, location, query, cookie: pairs(response.headers?.['set-cookie']) }
  }
  /** A whole good trip: login, the LMS's own authorization answer, and the form post back. Returns what the browser would hold. */
  const trip = async (who = {}, { claims = {}, header, token, form = {}, cookie } = {}) => {
    const started = await login(who)
    assert.equal(started.response.status, 302, 'login starts')
    let idToken = token
    if (!idToken) {
      const good = lms.launchToken({ ...who, login: who.login || 'learner-1', nonce: started.query.nonce, overrides: { [`${NS}target_link_uri`]: WORKSPACE, ...claims } })
      idToken = header ? lms.signToken({ ...claimsOf(good) }, header) : good
    }
    const response = await call('POST', '/v1/platform/lti/launch', { body: { id_token: idToken, state: started.query.state, ...form }, headers: { cookie: cookie ?? started.cookie } })
    return { ...started, response, idToken, session: pairs(response.headers?.['set-cookie']) }
  }
  const college = async (loginHint = 'student', returnTo = '/workspace') => {
    const start = await call('GET', '/v1/platform/auth/login', { query: { login_hint: loginHint, returnTo } })
    const provider = idp.authorize(Object.fromEntries(new URL(start.headers.location).searchParams))
    const done = await call('GET', '/v1/platform/auth/callback', { query: Object.fromEntries(new URL(provider.headers.location).searchParams), headers: { cookie: pairs(start.headers['set-cookie']) } })
    assert.equal(done.status, 302)
    return pairs(done.headers['set-cookie'])
  }
  return { clock, now, lms, signIn, h, call, login, trip, college, fetches: () => fetches }
}
const ledger = (w) => JSON.stringify(w.h.api.audit.query({}))
const refusedEvents = (w) => w.h.api.audit.query({ type: 'platform.lti_launch_refused' }).map((item) => item.event.payload.reason)

test('a good launch signs the person in, lands on the target, and the session is the matched person with the learner role, no workspace scopes and the course it came from', async () => {
  const w = world()
  const t = await w.trip({ login: 'learner-1' })
  const { response } = t
  assert.equal(response.status, 200)
  assert.match(response.body, /Signed in/)
  assert.match(response.body, /<a href="\/workspace">Continue<\/a>/)
  const session = (response.headers['set-cookie'] || []).find((line) => line.startsWith('__Host-he_session='))
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=None', 'Partitioned', 'Path=/']) assert.ok(session.includes(flag), flag)
  assert.ok((response.headers['set-cookie'] || []).some((line) => line.startsWith(`${LTI_BINDING_COOKIE}=;`) && line.includes('Max-Age=0')), 'the binding cookie is spent')
  const me = await w.call('GET', '/v1/platform/auth/session', { headers: { cookie: t.session } })
  assert.equal(me.status, 200)
  assert.equal(me.body.actor.id, 'S1000001', 'matched to the student record by verified email')
  assert.deepEqual(me.body.actor.roles, ['student'], 'a learner launch reaches the student role through the contract table')
  assert.deepEqual(me.body.scopes, [], 'an LMS session holds no workspace scopes of its own')
  assert.deepEqual(me.body.lti, { course: 'course-101', roles: ['Learner'] })
  const events = w.h.api.audit.query({ type: 'platform.lti_launch' })
  assert.equal(events.length, 1)
  assert.deepEqual(events[0].event.payload, { outcome: 'signed-in' })
})

test('launched in its own window, the person goes straight to the target with an ordinary first-party cookie', async () => {
  const w = world()
  const t = await w.trip({ login: 'learner-1' }, { claims: { [`${NS}launch_presentation`]: { document_target: 'window', return_url: 'https://lms.northstar.example.edu/return' } } })
  assert.equal(t.response.status, 302)
  assert.equal(t.response.headers.location, '/workspace')
  const session = t.response.headers['set-cookie'].find((line) => line.startsWith('__Host-he_session='))
  assert.ok(session.includes('SameSite=Lax') && !session.includes('Partitioned'))
  assert.equal((await w.call('GET', '/v1/platform/auth/session', { headers: { cookie: t.session } })).status, 200)
})

test('an instructor and a teaching assistant reach the staff ceiling and an LMS administrator reaches nothing; the workspace scopes stay empty for all', async () => {
  const w = world()
  for (const [login, roles] of [['instructor', ['staff']], ['assistant', ['staff']], ['lms-admin', []]]) {
    const t = await w.trip({ login })
    assert.equal(t.response.status, 200, login)
    const me = await w.call('GET', '/v1/platform/auth/session', { headers: { cookie: t.session } })
    assert.deepEqual(me.body.actor.roles, roles, login)
    assert.deepEqual(me.body.scopes, [], login)
  }
  assert.equal(w.h.api.audit.query({ type: 'platform.lti_launch' }).length, 3)
})

test('the login redirect goes only to the registered authorization address, with state, nonce, prompt=none and form_post', async () => {
  const w = world()
  const { response, query, location, params } = await w.login()
  assert.equal(response.status, 302)
  const registered = new URL(w.lms.registration().authorizationEndpoint)
  assert.equal(`${new URL(location).origin}${new URL(location).pathname}`, `${registered.origin}${registered.pathname}`)
  assert.equal(query.response_type, 'id_token')
  assert.equal(query.response_mode, 'form_post')
  assert.equal(query.prompt, 'none')
  assert.equal(query.scope, 'openid')
  assert.equal(query.client_id, w.lms.clientId)
  assert.equal(query.redirect_uri, `${TOOL}/v1/platform/lti/launch`)
  assert.equal(query.login_hint, params.login_hint)
  assert.equal(query.lti_message_hint, params.lti_message_hint)
  assert.ok(query.state.length >= 40 && query.nonce.length >= 40 && query.state !== query.nonce)
  const cookie = response.headers['set-cookie'][0]
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=None', 'Partitioned', 'Path=/']) assert.ok(cookie.startsWith(`${LTI_BINDING_COOKIE}=`) && cookie.includes(flag), flag)
  const again = await w.login()
  assert.notEqual(again.query.state, query.state, 'every login is fresh')
  const viaGet = await w.call('GET', '/v1/platform/lti/login', { query: { ...params } })
  assert.equal(viaGet.status, 302, 'a GET login works too')
})

test('a login that does not name a registered LMS, client, deployment or a target on this tool starts nothing', async () => {
  const w = world()
  const cases = [
    ['another issuer', { iss: 'https://lms.evil.example.edu' }],
    ['no issuer', { iss: undefined }],
    ['an unknown client', { client_id: 'someone-else' }],
    ['an unregistered deployment', { lti_deployment_id: 'deployment-9' }],
    ['no login_hint', { login_hint: undefined }],
    ['a target on another origin', { target_link_uri: 'https://evil.example.com/workspace' }],
    ['a target with credentials', { target_link_uri: `https://user:pw@tool.northstar.example.edu/workspace` }],
    ['a script target', { target_link_uri: 'javascript:alert(1)' }],
    ['a protocol-relative target', { target_link_uri: '//evil.example.com/workspace' }],
    ['a target with a fragment', { target_link_uri: `${WORKSPACE}#x` }],
    ['no target', { target_link_uri: undefined }],
  ]
  for (const [name, edit] of cases) {
    const { response } = await w.login({}, { params: edit })
    assert.equal(response.status, 400, name)
    assert.equal(response.headers.location, undefined, `${name}: no redirect`)
    assert.equal(response.headers['set-cookie'], undefined, `${name}: no cookie`)
  }
  assert.equal(refusedEvents(w).length, cases.length)
  assert.ok(refusedEvents(w).every((reason) => /^login:/.test(reason)))
})

test('a token with the wrong issuer, audience, deployment, nonce, version or message type is refused and starts no session', async () => {
  const w = world()
  const bad = [
    ['issuer', { iss: 'https://lms.evil.example.edu' }, 'issuer'],
    ['issuer with a trailing slash', { iss: `${w.lms.issuer}/` }, 'issuer'],
    ['audience', { aud: 'another-tool' }, 'audience'],
    ['audience list without us', { aud: ['a', 'b'], azp: 'a' }, 'audience'],
    ['several audiences and no authorized party', { aud: [w.lms.clientId, 'other'] }, 'authorized_party'],
    ['an authorized party that is not us', { azp: 'other' }, 'authorized_party'],
    ['deployment', { [`${NS}deployment_id`]: 'deployment-9' }, 'deployment'],
    ['nonce', { nonce: 'a-nonce-we-never-issued' }, 'nonce'],
    ['no nonce', { nonce: undefined }, 'nonce'],
    ['version', { [`${NS}version`]: '1.2.0' }, 'version'],
    ['message type (unsupported)', { [`${NS}message_type`]: 'LtiSubmissionReviewRequest' }, 'message_type'],
    ['message type (a response, not a request)', { [`${NS}message_type`]: 'LtiDeepLinkingResponse' }, 'message_type'],
    ['message type (made up)', { [`${NS}message_type`]: 'LtiAnything' }, 'message_type'],
    ['expired', { exp: Math.floor(Date.parse(START) / 1000) - 3600, iat: Math.floor(Date.parse(START) / 1000) - 3700 }, 'time'],
    ['issued in the future', { iat: Math.floor(Date.parse(START) / 1000) + 3600, exp: Math.floor(Date.parse(START) / 1000) + 3900 }, 'time'],
    ['issued long ago but not yet expired', { iat: Math.floor(Date.parse(START) / 1000) - 1800, exp: Math.floor(Date.parse(START) / 1000) + 600 }, 'time'],
    ['a lifetime that is too long', { exp: Math.floor(Date.parse(START) / 1000) + 90000 }, 'time'],
    ['not yet valid', { nbf: Math.floor(Date.parse(START) / 1000) + 3600 }, 'time'],
    ['no subject', { sub: undefined }, 'claims'],
    ['an empty subject', { sub: '' }, 'claims'],
    ['no roles claim', { [`${NS}roles`]: undefined }, 'claims'],
    ['roles that are not text', { [`${NS}roles`]: [1] }, 'claims'],
    ['no resource link', { [`${NS}resource_link`]: undefined }, 'claims'],
    ['a resource link with no id', { [`${NS}resource_link`]: {} }, 'claims'],
    ['no target link', { [`${NS}target_link_uri`]: undefined }, 'claims'],
    ['a target link on another origin', { [`${NS}target_link_uri`]: 'https://evil.example.com/workspace' }, 'target'],
  ]
  for (const [name, claims, reason] of bad) {
    const t = await w.trip({ login: 'learner-1' }, { claims })
    assert.equal(t.response.status, 401, name)
    assert.equal(t.session, '', `${name}: no session cookie`)
    assert.equal(refusedEvents(w).at(-1), reason, name)
  }
  assert.equal(w.h.api.audit.query({ type: 'platform.lti_launch' }).length, 0)
})

test('a token signed another way is refused: none, HS256, an unknown or missing key id, another key, a damaged signature', async () => {
  const w = world()
  const good = (nonce) => w.lms.launchToken({ login: 'learner-1', nonce, overrides: { [`${NS}target_link_uri`]: WORKSPACE } })
  const other = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const resign = (jwt, header, { key } = {}) => {
    const head = b64({ alg: 'RS256', typ: 'JWT', ...header })
    const body = jwt.split('.')[1]
    return `${head}.${body}.${key ? sign('sha256', Buffer.from(`${head}.${body}`), key).toString('base64url') : jwt.split('.')[2]}`
  }
  const real = w.lms.jwks().keys[0].kid
  const cases = {
    'alg none': (jwt) => `${b64({ alg: 'none', typ: 'JWT' })}.${jwt.split('.')[1]}.`,
    'alg none with the old signature': (jwt) => resign(jwt, { alg: 'none', kid: real }),
    'alg HS256': (jwt) => resign(jwt, { alg: 'HS256', kid: real }),
    'alg ES256': (jwt) => resign(jwt, { alg: 'ES256', kid: real }),
    'an unknown key id': (jwt) => resign(jwt, { kid: 'no-such-key' }, { key: other.privateKey }),
    'no key id': (jwt) => resign(jwt, {}, { key: other.privateKey }),
    'a critical header': (jwt) => resign(jwt, { kid: real, crit: ['x'] }),
    'another key under the real key id': (jwt) => resign(jwt, { kid: real }, { key: other.privateKey }),
    'a damaged signature': (jwt) => `${jwt.slice(0, -6)}AAAAAA`,
    'two parts': (jwt) => jwt.split('.').slice(0, 2).join('.'),
    'four parts': (jwt) => `${jwt}.x`,
    'not base64url': () => 'a.b!.c',
    'nothing': () => '',
    'a very large token': () => 'x'.repeat(20000),
  }
  for (const [name, make] of Object.entries(cases)) {
    const started = await w.login()
    const jwt = make(good(started.query.nonce))
    const response = await w.call('POST', '/v1/platform/lti/launch', { body: { id_token: jwt, state: started.query.state }, headers: { cookie: started.cookie } })
    assert.equal(response.status, 401, name)
    assert.equal(pairs(response.headers['set-cookie']), '', `${name}: no session`)
  }
  assert.equal(w.h.api.audit.query({ type: 'platform.lti_launch' }).length, 0)
  assert.ok(refusedEvents(w).includes('algorithm') && refusedEvents(w).includes('key') && refusedEvents(w).includes('signature') && refusedEvents(w).includes('header'))
})

test('a replayed state, a replayed token, an altered state and a launch that never began are refused', async () => {
  const w = world()
  const first = await w.trip({ login: 'learner-1' })
  assert.equal(first.response.status, 200)
  const again = await w.call('POST', '/v1/platform/lti/launch', { body: { id_token: first.idToken, state: first.query.state }, headers: { cookie: first.cookie } })
  assert.equal(again.status, 401, 'the same state cannot be used twice')
  // The same token under a fresh login has the wrong nonce.
  const second = await w.login()
  const replay = await w.call('POST', '/v1/platform/lti/launch', { body: { id_token: first.idToken, state: second.query.state }, headers: { cookie: second.cookie } })
  assert.equal(replay.status, 401)
  assert.equal(refusedEvents(w).at(-1), 'nonce')
  const third = await w.login()
  for (const state of ['forged', `${third.query.state}x`, '', undefined]) {
    const response = await w.call('POST', '/v1/platform/lti/launch', { body: { id_token: first.idToken, state }, headers: { cookie: third.cookie } })
    assert.equal(response.status, 401)
  }
  assert.equal((await w.call('POST', '/v1/platform/lti/launch', { body: {}, headers: {} })).status, 401)
  assert.equal(refusedEvents(w).includes('state'), true)
})

test('a nonce from one registration cannot be used on a login that belongs to another', async () => {
  const w = world()
  const a = await w.login()
  const b = await w.login()
  const tokenForA = w.lms.launchToken({ login: 'learner-1', nonce: a.query.nonce, overrides: { [`${NS}target_link_uri`]: WORKSPACE } })
  const response = await w.call('POST', '/v1/platform/lti/launch', { body: { id_token: tokenForA, state: b.query.state }, headers: { cookie: b.cookie } })
  assert.equal(response.status, 401)
  assert.equal(refusedEvents(w).at(-1), 'nonce')
})

test('the login is bound to the browser that started it: no cookie, another browser\'s cookie, a doubled cookie and an expired login are refused', async () => {
  const w = world()
  const mine = await w.login()
  const theirs = await w.login()
  const token = (started) => w.lms.launchToken({ login: 'learner-1', nonce: started.query.nonce, overrides: { [`${NS}target_link_uri`]: WORKSPACE } })
  const post = (started, cookie) => w.call('POST', '/v1/platform/lti/launch', { body: { id_token: token(started), state: started.query.state }, headers: cookie === undefined ? {} : { cookie } })
  assert.equal((await post(mine, undefined)).status, 401, 'no cookie')
  const attackerLaunch = await post(theirs, mine.cookie)
  assert.equal(attackerLaunch.status, 401, 'another browser\'s binding')
  assert.equal(refusedEvents(w).at(-1), 'browser')
  const doubled = await w.login()
  assert.equal((await post(doubled, `${doubled.cookie}; ${doubled.cookie}`)).status, 401, 'two cookies of one name')
  const slow = await w.login()
  w.clock.time += 11 * 60 * 1000
  assert.equal((await post(slow, slow.cookie)).status, 401, 'expired')
  assert.equal(refusedEvents(w).at(-1), 'state')
  assert.equal(w.h.api.audit.query({ type: 'platform.lti_launch' }).length, 0)
})

test('a person who matches no record, matches two, or has no verified address gets no session and a plain message', async () => {
  const noRecord = world()
  const nobody = await noRecord.trip({ login: 'nobody' }, { claims: {} })
  assert.equal(nobody.response.status, 403)
  assert.equal(nobody.session, '')
  assert.match(nobody.response.body, /could not match you to a record/)
  assert.equal(refusedEvents(noRecord).at(-1), 'person:no_record')

  const clash = LTI_SIM_PEOPLE.find((item) => item.login === 'learner-1')
  const two = world({ people: [...records, { kind: 'staff', id: 'E55555', email: clash.email }] })
  const ambiguous = await two.trip({ login: 'learner-1' })
  assert.equal(ambiguous.response.status, 403)
  assert.equal(ambiguous.session, '')
  assert.equal(refusedEvents(two).at(-1), 'person:ambiguous')

  const unverified = world()
  for (const claims of [{ email_verified: false }, { email_verified: undefined }, { email_verified: 'true' }, { email: undefined }]) {
    const t = await unverified.trip({ login: 'learner-1' }, { claims })
    assert.equal(t.response.status, 403, JSON.stringify(claims))
    assert.equal(t.session, '')
  }
  assert.equal(unverified.h.api.audit.query({ type: 'platform.lti_launch' }).length, 0)
  assert.ok(refusedEvents(unverified).every((reason) => reason === 'person:no_verified_email'))
})

test('a refusal tells the caller nothing about which check failed, and nothing from the request or token reaches the ledger', async () => {
  const w = world()
  const bodies = new Set()
  for (const claims of [{ iss: 'https://lms.evil.example.edu' }, { aud: 'x' }, { nonce: 'n' }, { [`${NS}version`]: '1.2.0' }]) {
    const t = await w.trip({ login: 'learner-1' }, { claims })
    bodies.add(t.response.body)
    assert.doesNotMatch(t.response.body, /issuer|audience|nonce|version|signature|expired/i)
  }
  assert.equal(bodies.size, 1, 'every refusal reads the same')
  const good = await w.trip({ login: 'learner-1' })
  const text = ledger(w)
  // The opaque LMS subject is the person id the platform's ledger already uses for sign-ins; the launch event itself names the record id.
  const event = w.h.api.audit.query({ type: 'platform.lti_launch' })[0].event
  assert.equal(event.actor.id, 'S1000001')
  for (const secret of [good.idToken, good.idToken.split('.')[2], 'maya.student', 'students.northstar.example.edu', good.query.state, good.query.nonce, 'Maya']) assert.equal(text.includes(secret), false, `the ledger must not hold ${secret.slice(0, 12)}`)
  assert.ok(w.h.api.audit.query({ type: 'platform.person_matched' }).every((item) => !JSON.stringify(item).includes('@')))
})

test('responses are framed only by the LMS: frame-ancestors names its origins, x-frame-options is dropped, and a stranger gets neither', async () => {
  const w = world()
  const ok = await w.trip({ login: 'learner-1' })
  const csp = ok.response.headers['content-security-policy']
  assert.match(csp, /frame-ancestors https:\/\/lms\.northstar\.example\.edu/)
  assert.doesNotMatch(csp, /frame-ancestors[^;]*(\*|'self'|http:)/)
  assert.ok(Object.hasOwn(ok.response.headers, 'x-frame-options') && ok.response.headers['x-frame-options'] === undefined)
  assert.match(csp, /default-src 'none'/)
  // A refusal before any LMS is known carries no frame permission at all.
  const unknown = await w.call('POST', '/v1/platform/lti/launch', { body: { id_token: 'a.b.c', state: 'nope' } })
  assert.match(unknown.headers['content-security-policy'], /frame-ancestors 'none'/)
  assert.equal(Object.hasOwn(unknown.headers, 'x-frame-options'), false)
  // A refusal of a launch from a known LMS may be shown inside that LMS's frame.
  const bad = await w.trip({ login: 'learner-1' }, { claims: { aud: 'other' } })
  assert.match(bad.response.headers['content-security-policy'], /frame-ancestors https:\/\/lms\.northstar\.example\.edu/)
  // A return address that is not https is never allowed to frame.
  const odd = await w.trip({ login: 'learner-1' }, { claims: { [`${NS}launch_presentation`]: { document_target: 'iframe', return_url: 'http://evil.example.com/x' } } })
  assert.doesNotMatch(odd.response.headers['content-security-policy'], /evil/)
})

test('the page the platform builds escapes what it prints', async () => {
  const w = world()
  const t = await w.trip({ login: 'learner-1' }, { claims: { [`${NS}target_link_uri`]: `${TOOL}/workspace?x="><script>alert(1)</script>` } })
  assert.equal(t.response.status, 200)
  assert.doesNotMatch(t.response.body, /<script>/)
  assert.doesNotMatch(t.response.body, /<script|<\/script/i)
  assert.match(t.response.body, /<a href="\/workspace\?x=%22%3E%3Cscript/, 'the target is a path, percent-encoded, in an attribute')
})

test('the platform key set is read from the registered address only, kept, and refreshed no more than once a minute for an unknown key id', async () => {
  const w = world()
  await w.trip({ login: 'learner-1' })
  const after = w.fetches()
  assert.equal(after, 1)
  await w.trip({ login: 'learner-2' })
  assert.equal(w.fetches(), after, 'the key set is kept')
  w.clock.time += 61_000
  const unknown = (kid) => w.login().then((started) => w.call('POST', '/v1/platform/lti/launch', { body: { id_token: w.lms.signToken({ ...claimsOf(w.lms.launchToken({ login: 'learner-1', nonce: started.query.nonce })) }, { kid }), state: started.query.state }, headers: { cookie: started.cookie } }))
  assert.equal((await unknown('mystery-1')).status, 401)
  assert.equal(w.fetches(), after + 1, 'one refresh for an unknown key id')
  assert.equal((await unknown('mystery-2')).status, 401)
  assert.equal((await unknown('mystery-3')).status, 401)
  assert.equal(w.fetches(), after + 1, 'not again within a minute')
  w.clock.time += 61_000
  assert.equal((await unknown('mystery-4')).status, 401)
  assert.equal(w.fetches(), after + 2)
})

test('a key set that cannot be read means no launch, and a key set with no usable key means no launch', async () => {
  const w = world({ apiOptions: { ltiFetch: async () => { throw new Error('down') } } })
  const t = await w.trip({ login: 'learner-1' })
  assert.equal(t.response.status, 401)
  assert.equal(refusedEvents(w).at(-1), 'key')
  const empty = world({ apiOptions: { ltiFetch: async () => new Response(JSON.stringify({ keys: [{ kty: 'oct', k: 'c2VjcmV0', kid: 'x' }] })) } })
  assert.equal((await empty.trip({ login: 'learner-1' })).response.status, 401)
  const huge = world({ apiOptions: { ltiFetch: async () => new Response('x'.repeat(70000)) } })
  assert.equal((await huge.trip({ login: 'learner-1' })).response.status, 401)
})

test('too many refusals from one address are slowed, not recorded without limit', async () => {
  const w = world({ apiOptions: { rateLimit: { failedAuthLimit: 3 } } })
  const statuses = []
  for (let n = 0; n < 6; n += 1) statuses.push((await w.trip({ login: 'learner-1' }, { claims: { aud: 'other' } })).response.status)
  assert.ok(statuses.includes(429), statuses.join())
  assert.ok(refusedEvents(w).length < 6)
})

test('without browser sign-in there is no LTI launch at all', async () => {
  const w = world({ signedIn: false })
  assert.equal((await w.call('POST', '/v1/platform/lti/login', { body: {} })).status, 404)
  assert.equal((await w.call('POST', '/v1/platform/lti/launch', { body: {} })).status, 404)
})

test('over HTTP the launch accepts a form post, rejects a repeated field, and nothing else takes a form', async () => {
  const w = world()
  const server = createPlatformServer({ api: w.h.api })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  try {
    const init = w.lms.loginInitiation({ login: 'learner-1' })
    const form = new URLSearchParams({ ...init.params, target_link_uri: WORKSPACE })
    const login = await fetch(`${base}/v1/platform/lti/login`, { method: 'POST', body: form, redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' } })
    assert.equal(login.status, 302)
    const query = Object.fromEntries(new URL(login.headers.get('location')).searchParams)
    const cookie = pairs(login.headers.getSetCookie())
    const token = w.lms.launchToken({ login: 'learner-1', nonce: query.nonce, overrides: { [`${NS}target_link_uri`]: WORKSPACE } })
    const launch = await fetch(`${base}/v1/platform/lti/launch`, { method: 'POST', body: new URLSearchParams({ id_token: token, state: query.state }), headers: { 'content-type': 'application/x-www-form-urlencoded', cookie } })
    assert.equal(launch.status, 200)
    assert.match(launch.headers.get('content-type'), /^text\/html/)
    assert.equal(launch.headers.get('x-frame-options'), null, 'a framed page does not carry x-frame-options: DENY')
    assert.match(launch.headers.get('content-security-policy'), /frame-ancestors https:\/\/lms\.northstar\.example\.edu/)
    assert.equal(launch.headers.get('x-content-type-options'), 'nosniff')
    assert.match(await launch.text(), /Signed in/)
    const sessionCookie = pairs(launch.headers.getSetCookie())
    assert.equal((await fetch(`${base}/v1/platform/auth/session`, { headers: { cookie: sessionCookie } })).status, 200)
    // Other routes keep the strict defaults and take JSON only.
    const other = await fetch(`${base}/v1/platform/auth/logout`, { method: 'POST', body: new URLSearchParams({ a: '1' }), headers: { 'content-type': 'application/x-www-form-urlencoded' } })
    assert.equal(other.status, 415)
    assert.equal(other.headers.get('x-frame-options'), 'DENY')
    const repeated = await fetch(`${base}/v1/platform/lti/launch`, { method: 'POST', body: 'state=a&state=b', headers: { 'content-type': 'application/x-www-form-urlencoded' } })
    assert.equal(repeated.status, 400)
    const proto = await fetch(`${base}/v1/platform/lti/launch`, { method: 'POST', body: '__proto__=x&state=a', headers: { 'content-type': 'application/x-www-form-urlencoded' } })
    assert.equal(proto.status, 400)
    const wrongType = await fetch(`${base}/v1/platform/lti/launch`, { method: 'POST', body: 'state=a', headers: { 'content-type': 'text/plain' } })
    assert.equal(wrongType.status, 415)
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})

test('toolTarget keeps a target on this tool and refuses everything else', () => {
  const origin = TOOL
  assert.equal(toolTarget(`${TOOL}/workspace?tab=1`, origin), '/workspace?tab=1')
  assert.equal(toolTarget(`${TOOL}/`, origin), '/')
  for (const bad of ['https://evil.example.com/x', `${TOOL}.evil.example.com/x`, 'http://tool.northstar.example.edu/x', `${TOOL}:8443/x`, 'javascript:alert(1)', '//evil.example.com', `${TOOL}/a#frag`, 'https://u:p@tool.northstar.example.edu/x', `${TOOL}//evil.example.com`, `${TOOL}/\\evil.example.com`, '', null, 5, `${TOOL}/${'a'.repeat(3000)}`]) {
    assert.equal(toolTarget(bad, origin), null, String(bad).slice(0, 40))
  }
})

test('createLtiLaunch needs its registrations and a clean tool origin', () => {
  const store = createLtiRegistrationStore({ storage: { getItem: () => null, setItem: () => {} } })
  assert.throws(() => createLtiLaunch({ toolOrigin: TOOL }), /registration store/)
  for (const bad of [undefined, '', 'tool.example.edu', `${TOOL}/path`, 'https://u:p@tool.example.edu']) assert.throws(() => createLtiLaunch({ registrations: store, toolOrigin: bad }), /tool origin/, String(bad))
  assert.equal(createLtiLaunch({ registrations: store, toolOrigin: TOOL }).launchUrl, `${TOOL}/v1/platform/lti/launch`)
  assert.equal(LTI_SIM_TOOL_LAUNCH_URL, `${TOOL}/v1/platform/lti/launch`, 'the simulator and the tool agree on the launch address')
})

test('the person is known to the platform by the LMS and its user id together, hashed, so two LMSs with the same user id are two people', async () => {
  const w = world()
  const t = await w.trip({ login: 'learner-1' })
  const sub = claimsOf(t.idToken).sub
  const identity = w.h.api.audit.query({ type: 'platform.lti_launch' })[0].event
  assert.equal(identity.actor.id, 'S1000001')
  const named = w.h.api.audit.query({ type: 'platform.person_matched' })[0].event.actor.id
  assert.equal(named, subjectOf(w.lms.issuer, sub))
  assert.match(named, /^lti:[0-9a-f]{12}:[0-9a-f]{32}$/)
  assert.ok(!named.includes(sub) && !ledger(w).includes(sub), 'the LMS\'s own user id is not kept')
  assert.notEqual(subjectOf('https://other-lms.example.edu', sub), named)
  assert.notEqual(subjectOf(w.lms.issuer, `${sub}1`), named)
})

test('while an LMS publishes two keys under one key id, a token signed by either is accepted', async () => {
  const decoy = generateKeyPairSync('rsa', { modulusLength: 2048 })
  let real
  const w = world({ apiOptions: {
    ltiFetch: async (url, init) => {
      const response = await real(url, init)
      const set = await response.json()
      return new Response(JSON.stringify({ keys: [{ ...decoy.publicKey.export({ format: 'jwk' }), kid: set.keys[0].kid, use: 'sig' }, ...set.keys] }))
    },
  } })
  real = w.lms.fetch
  const t = await w.trip({ login: 'learner-1' })
  assert.equal(t.response.status, 200)
})

test('an issuer with several registrations is told apart by client id, and a login that does not name one starts nothing', async () => {
  const w = world()
  const second = { ...w.lms.registration(), clientId: 'second-tool', deploymentIds: ['deployment-2'] }
  const w2 = world({ apiOptions: { ltiRegistrationSeed: [w.lms.registration(), second] } })
  const init = w2.lms.loginInitiation({ login: 'learner-1' })
  const named = await w2.call('POST', '/v1/platform/lti/login', { body: { ...init.params, target_link_uri: WORKSPACE } })
  assert.equal(named.status, 302)
  const { client_id: _omit, ...unnamed } = { ...init.params, target_link_uri: WORKSPACE }
  assert.equal((await w2.call('POST', '/v1/platform/lti/login', { body: unnamed })).status, 400)
  const other = await w2.call('POST', '/v1/platform/lti/login', { body: { ...init.params, client_id: 'second-tool', lti_deployment_id: 'deployment-2', target_link_uri: WORKSPACE } })
  assert.equal(other.status, 302)
  assert.equal(new URL(other.headers.location).searchParams.get('client_id'), 'second-tool')
  assert.equal((await w2.call('POST', '/v1/platform/lti/login', { body: { ...init.params, client_id: 'second-tool', lti_deployment_id: undefined, target_link_uri: WORKSPACE } })).status, 302, 'a deployment is optional at login')
  assert.equal((await w2.call('POST', '/v1/platform/lti/login', { body: { ...init.params, client_id: 'second-tool', lti_deployment_id: 'deployment-1', target_link_uri: WORKSPACE } })).status, 400, 'but it must be one of that client\'s')
})

test('a login whose fields are not text is refused, whatever the content type carried', async () => {
  const w = world()
  const init = w.lms.loginInitiation({ login: 'learner-1' })
  for (const edit of [{ iss: ['a'] }, { iss: { a: 1 } }, { client_id: 5 }, { login_hint: ['x'] }, { lti_message_hint: {} }, { target_link_uri: ['https://tool.northstar.example.edu/x'] }, { lti_deployment_id: ['deployment-1'] }]) {
    const response = await w.call('POST', '/v1/platform/lti/login', { body: { ...init.params, target_link_uri: WORKSPACE, ...edit } })
    assert.equal(response.status, 400, JSON.stringify(edit))
  }
})

// ---- service addresses kept from a launch (3.7.12) ------------------------------------------------------------

const keptAddresses = (w) => JSON.parse(createPlatformStorage({ root: w.h.dir }).records.getItem('lti-service-addresses-v1') || '[]')

test('a signed-in launch keeps the roster and grade addresses the LMS offered for the course, and nothing about the person', async () => {
  const w = world()
  assert.deepEqual(keptAddresses(w), [])
  const t = await w.trip({ login: 'learner-1' })
  assert.equal(t.response.status, 200)
  const [entry] = keptAddresses(w)
  assert.equal(keptAddresses(w).length, 1)
  assert.equal(entry.issuer, w.lms.registration().issuer)
  assert.equal(entry.clientId, w.lms.registration().clientId)
  assert.equal(entry.contextId, claimsOf(t.idToken)[`${NS}context`].id)
  assert.equal(entry.nrps, claimsOf(t.idToken)['https://purl.imsglobal.org/spec/lti-nrps/claim/namesroleservice'].context_memberships_url)
  assert.equal(entry.lineitems, claimsOf(t.idToken)['https://purl.imsglobal.org/spec/lti-ags/claim/endpoint'].lineitems)
  assert.deepEqual(Object.keys(entry).sort(), ['clientId', 'contextId', 'issuer', 'lineitem', 'lineitems', 'nrps', 'recordedAt', 'scopes'])
  assert.equal(JSON.stringify(keptAddresses(w)).includes('S1000001'), false)
  assert.equal(JSON.stringify(keptAddresses(w)).includes('maya'), false)
  // The same course again replaces the entry rather than adding another.
  await w.trip({ login: 'learner-2' })
  assert.equal(keptAddresses(w).length, 1)
})

test('a launch that is refused, or whose person is not matched, keeps nothing', async () => {
  const w = world()
  const refused = await w.trip({ login: 'learner-1' }, { claims: { nonce: 'wrong' } })
  assert.notEqual(refused.response.status, 200)
  const unmatched = await w.trip({ login: 'nobody' })
  assert.equal(unmatched.response.status, 403)
  assert.deepEqual(keptAddresses(w), [])
})

test('an address on another host in the claims is not kept, and the launch itself still works', async () => {
  const w = world()
  const ags = 'https://purl.imsglobal.org/spec/lti-ags/claim/endpoint'
  const nrps = 'https://purl.imsglobal.org/spec/lti-nrps/claim/namesroleservice'
  const t = await w.trip({ login: 'learner-1' }, { claims: { [nrps]: { context_memberships_url: 'https://evil.example.com/steal', service_versions: ['2.0'] }, [ags]: { scope: [], lineitems: 'http://lms.northstar.example.edu/insecure' } } })
  assert.equal(t.response.status, 200)
  assert.deepEqual(keptAddresses(w), [])
})


const linkOffer = (response) => ({ ticket: /ticket=([A-Za-z0-9_-]+)/.exec(response.body)?.[1], code: /<strong>([A-Z2-9]{8})<\/strong>/.exec(response.body)?.[1] })
const confirmPath = '/v1/platform/lti/link/confirm'

test('an unverified LMS launch links through real college sign-in, then launches as that record; forgery and replay offer no link', async () => {
  const w = world()
  const unverified = { email_verified: undefined }
  const t = await w.trip({}, { claims: unverified })
  assert.equal(t.response.status, 403)
  assert.ok(!t.session.includes('__Host-he_session'))
  const offer = linkOffer(t.response)
  assert.ok(offer.ticket && offer.code)
  const begin = await w.call('GET', '/v1/platform/lti/link', { query: { ticket: offer.ticket } })
  assert.match(begin.headers.location, /auth\/login\?returnTo=/)
  const cookie = await w.college('student', `${confirmPath}?ticket=${offer.ticket}`)
  const headers = { cookie }
  const page = await w.call('GET', confirmPath, { query: { ticket: offer.ticket }, headers })
  assert.equal(page.status, 200)
  const csrf = /name="csrf" value="([^"]+)"/.exec(page.body)[1]
  const body = { ...offer, csrf }
  assert.equal((await w.call('POST', confirmPath, { body: { ...body, csrf: 'forged' }, headers })).status, 400)
  const secondCookie = await w.college()
  assert.equal((await w.call('POST', confirmPath, { body, headers: { cookie: secondCookie } })).status, 400)
  assert.equal((await w.call('POST', confirmPath, { body, headers })).status, 200)
  assert.equal((await w.call('POST', confirmPath, { body, headers })).status, 410)
  const later = await w.trip({}, { claims: { ...unverified, email: 'someone-else@northstar.example.edu' } })
  assert.equal(later.response.status, 200)
  const me = await w.call('GET', '/v1/platform/auth/session', { headers: { cookie: later.session } })
  assert.equal(me.body.actor.id, records[0].id)
  assert.equal((await w.call('GET', confirmPath, { query: { ticket: offer.ticket }, headers: { cookie: later.session } })).status, 403)
  const replay = await w.call('POST', '/v1/platform/lti/launch', { body: { state: t.query.state, id_token: t.idToken }, headers: { cookie: t.cookie } })
  assert.equal(linkOffer(replay).ticket, undefined)
  const forged = await w.trip({}, { claims: unverified, header: { alg: 'none' } })
  assert.equal(linkOffer(forged.response).ticket, undefined)
  const events = w.h.api.audit.query({ type: 'platform.lti_link_created' })
  assert.equal(events.length, 1)
  assert.equal(events[0].event.payload.via, 'first-launch')
  assert.ok(!ledger(w).includes(offer.ticket) && !ledger(w).includes(offer.code))
})

test('admin approval and revocation are audited; ordinary and LMS sessions cannot administer links', async () => {
  const w = world(); const t = await w.trip({}, { claims: { email_verified: undefined } })
  const admin = { cookie: await w.college('admin') }
  const student = { cookie: await w.college() }
  const list = await w.call('GET', '/v1/platform/lti/links', { headers: admin })
  const subject = list.body.waiting[0].subject
  const body = { subject, kind: 'student', id: records[0].id, reason: 'registrar-confirmed' }
  assert.equal((await w.call('POST', '/v1/platform/lti/links', { headers: student, body })).status, 403)
  assert.equal((await w.call('POST', '/v1/platform/lti/links', { headers: admin, body })).status, 201)
  const launched = await w.trip({}, { claims: { email_verified: undefined } })
  assert.equal(launched.response.status, 200)
  assert.equal((await w.call('POST', '/v1/platform/lti/links', { headers: { cookie: launched.session }, body })).status, 403)
  const revoked = await w.call('POST', '/v1/platform/lti/links/revoke', { headers: admin, body: { subject, reason: 'wrong-person' } })
  assert.equal(revoked.status, 200)
  assert.equal((await w.call('GET', '/v1/platform/auth/session', { headers: { cookie: launched.session } })).status, 401)
  assert.equal((await w.trip()).response.status, 403, 'even verified email cannot bypass revocation')
  w.clock.time += 1
  assert.equal((await w.call('POST', '/v1/platform/lti/links', { headers: admin, body })).status, 201)
  assert.equal((await w.trip({}, { claims: { email_verified: undefined } })).response.status, 200)
  assert.equal(w.h.api.audit.query({ type: 'platform.lti_link_revoked' }).length, 1)
  assert.equal(w.h.api.audit.query({ type: 'platform.lti_link_created' }).length, 2)
})
