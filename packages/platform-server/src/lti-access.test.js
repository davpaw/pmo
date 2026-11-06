import test from 'node:test'
import assert from 'node:assert/strict'
import { createSignIn } from './sign-in.js'
import { createHarness, START } from './test-harness.js'
import { LTI_SIM_PEOPLE, createSimulatedLtiPlatform } from './simulated-lti-platform.js'
import { courseKey, createLtiAccess, lmsFacts, ltiSessionScope, modelEligible, storableClaims } from './lti-access.js'
import { rolesFor } from './lti-launch.js'
import { LTI_LAUNCH_CLAIMS, LTI_ROLE_TABLE, modelEligibleFields } from '../../../src/contracts/lti.js'
import { KNOWN_PLATFORM_ROLES } from './auth.js'
import { LMS_CONSENT_SCOPE, LMS_POLICIES } from '@highered/policy-engine'

// What a launched session may do (3.7.5), end to end through the real launch route against the simulated LMS. No network.
const TOOL = 'https://tool.northstar.example.edu'
const NS = 'https://purl.imsglobal.org/spec/lti/claim/'
const WORKSPACE = `${TOOL}/workspace`
const MEMBERSHIP = 'http://purl.imsglobal.org/vocab/lis/v2/membership'
const INSTITUTION = 'http://purl.imsglobal.org/vocab/lis/v2/institution/person'
const SYSTEM = 'http://purl.imsglobal.org/vocab/lis/v2/system/person'
const SECRET = 'a-session-secret-that-is-long-enough-for-use'
const pairs = (setCookie = []) => [].concat(setCookie).map((line) => line.split(';')[0]).filter((pair) => !pair.endsWith('=')).join('; ')
const records = LTI_SIM_PEOPLE.filter((item) => item.login !== 'nobody').map((item) => ({ kind: item.sourcedid.startsWith('S') ? 'student' : 'staff', id: item.sourcedid, email: item.email }))

const world = ({ simOptions = {} } = {}) => {
  const clock = { time: Date.parse(START) }
  const now = () => new Date(clock.time).toISOString()
  const lms = createSimulatedLtiPlatform({ env: {}, now, options: simOptions })
  const signIn = createSignIn({
    issuer: 'https://unused.example.edu', clientId: 'unused', redirectUri: `${TOOL}/v1/platform/auth/callback`,
    authorizationEndpoint: 'https://unused.example.edu/authorize', tokenEndpoint: 'https://unused.example.edu/token',
    authenticator: { inspect: () => ({ ok: false, reason: 'unused' }) }, sessionSecret: SECRET, now,
  })
  const h = createHarness({ apiOptions: { now, authenticator: signIn, signIn, ltiRegistrationSeed: [lms.registration()], ltiFetch: lms.fetch, demonstrationPeople: records, rateLimit: { failedAuthLimit: 1000, limit: 100000, actorLimit: 100000, writeLimit: 100000 } } })
  const call = (method, path, { query, body, headers = {} } = {}) => h.api.handle({ method, path, query, headers, body: body ?? null, ip: 'browser' })
  /** A whole good launch through the real routes; returns the session cookie the browser would hold. */
  const launch = async (who = {}, { claims = {} } = {}) => {
    const login = lms.loginInitiation({ login: 'learner-1', ...who })
    const started = await call('POST', '/v1/platform/lti/login', { body: { ...login.params, target_link_uri: WORKSPACE } })
    assert.equal(started.status, 302, 'login starts')
    const query = Object.fromEntries(new URL(started.headers.location).searchParams)
    const idToken = lms.launchToken({ ...who, login: who.login || 'learner-1', nonce: query.nonce, overrides: { [`${NS}target_link_uri`]: WORKSPACE, ...claims } })
    const response = await call('POST', '/v1/platform/lti/launch', { body: { id_token: idToken, state: query.state }, headers: { cookie: pairs(started.headers['set-cookie']) } })
    return { response, cookie: pairs(response.headers?.['set-cookie']) }
  }
  const session = async (cookie) => (await call('GET', '/v1/platform/auth/session', { headers: { cookie } })).body
  return { clock, now, lms, h, call, launch, session }
}

test('each LTI role reaches exactly the platform roles the contract table names, and an unknown role reaches none', async () => {
  const w = world()
  const expected = [['learner-1', ['student']], ['instructor', ['staff']], ['assistant', ['staff']], ['developer', []], ['lms-admin', []]]
  for (const [login, roles] of expected) {
    const t = await w.launch({ login })
    assert.equal(t.response.status, 200, login)
    const me = await w.session(t.cookie)
    assert.deepEqual(me.actor.roles, roles, login)
    assert.deepEqual(me.scopes, [], `${login}: an LMS session holds no workspace scopes`)
  }
  // The same answer from the table, by role name; every role it names exists on the platform.
  for (const [name, entry] of Object.entries(LTI_ROLE_TABLE)) {
    assert.deepEqual(rolesFor({ ltiRoles: [name], context: { id: 'c' } }), [...entry.platformRoles], name)
    for (const role of entry.platformRoles) assert.ok(KNOWN_PLATFORM_ROLES.includes(role), `${name} -> ${role}`)
  }
  assert.deepEqual(rolesFor({ ltiRoles: ['Overlord'], context: { id: 'c' } }), [])
  assert.deepEqual(rolesFor({ ltiRoles: ['Instructor'], context: null }), [], 'no course, no course authority')
})

test('institution and system roles, unknown roles and a missing course reach no platform role, whatever the LMS calls the person', async () => {
  const w = world()
  const as = async (roles, extra = {}) => {
    const t = await w.launch({ login: 'instructor' }, { claims: { [`${NS}roles`]: roles, ...extra } })
    assert.equal(t.response.status, 200)
    return (await w.session(t.cookie)).actor.roles
  }
  assert.deepEqual(await as([`${INSTITUTION}#Administrator`]), [], 'an institution administrator')
  assert.deepEqual(await as([`${SYSTEM}#SysAdmin`, `${SYSTEM}#Administrator`]), [], 'a system administrator')
  assert.deepEqual(await as([`${MEMBERSHIP}#Administrator`]), [], 'a course administrator is not a HigherEd administrator')
  assert.deepEqual(await as(['https://example.edu/roles#institution-admin', 'institution-admin', 'registrar']), [], 'role names that are not LTI roles')
  assert.deepEqual(await as([`${MEMBERSHIP}#Mentor`]), [], 'a mentor is not a proxy')
  assert.deepEqual(await as([`${MEMBERSHIP}#Instructor`], { [`${NS}context`]: undefined }), [], 'a launch that names no course')
  assert.deepEqual(await as([`${MEMBERSHIP}#Instructor`], { [`${NS}context`]: { label: 'no id' } }), [], 'a context with no id')
})

test('only the roles claim is read: other claims, custom parameters and top-level fields cannot name a role', async () => {
  const w = world()
  const t = await w.launch({ login: 'learner-1' }, { claims: {
    roles: ['institution-admin'], groups: ['registrar'], role: 'institution-admin', scope: 'admin', platform_roles: ['institution-admin'],
    [`${NS}custom`]: { roles: 'institution-admin', platform_role: 'registrar' },
    [`${NS}role_scope_mentor`]: ['institution-admin'], 'https://example.edu/claims/roles': ['institution-admin'],
  } })
  assert.equal(t.response.status, 200)
  assert.deepEqual((await w.session(t.cookie)).actor.roles, ['student'])
})

test('with several roles in one launch the person holds the union of the table, and the policies still judge each action by its own role', async () => {
  const w = world()
  const t = await w.launch({ login: 'assistant' }, { claims: { [`${NS}roles`]: [`${MEMBERSHIP}#Learner`, `${MEMBERSHIP}/Instructor#TeachingAssistant`] } })
  const me = await w.session(t.cookie)
  assert.deepEqual([...me.actor.roles].sort(), ['staff', 'student'])
  assert.deepEqual(me.lti, { course: 'course-101', roles: ['Learner', 'Instructor#TeachingAssistant'] })
  const course = await w.call('GET', '/v1/platform/lti/courses/course-101', { headers: { cookie: t.cookie } })
  const may = Object.fromEntries(course.body.may.map((item) => [item.action, item.decision]))
  assert.equal(may['read-course'], 'allow', 'as the teaching assistant')
  assert.equal(may['read-own'], 'require_consent', 'as the learner, still needing consent')
})

test('a launched session reaches no route that has not declared an LMS action, however its roles read', async () => {
  const w = world()
  for (const login of ['instructor', 'learner-1']) {
    const t = await w.launch({ login })
    for (const [method, path] of [['GET', '/v1/platform/authorizations'], ['GET', '/v1/platform/lti/registrations'], ['GET', '/v1/platform/work-units'], ['GET', '/v1/platform/proposals']]) {
      const r = await w.call(method, path, { headers: { cookie: t.cookie } })
      assert.equal(r.status, 403, `${login} ${path}`)
      assert.equal(r.body.error.code, 'LTI_SESSION_LIMITED', `${login} ${path}`)
    }
    assert.equal((await w.call('GET', '/v1/platform/consent', { headers: { cookie: t.cookie } })).status, 200, 'its own consent is open')
    assert.equal((await w.call('GET', '/v1/platform/auth/session', { headers: { cookie: t.cookie } })).status, 200)
  }
})

test('an instructor sees their own course and what they may do; a second course is refused', async () => {
  const w = world()
  const t = await w.launch({ login: 'instructor' })
  const own = await w.call('GET', '/v1/platform/lti/courses/course-101', { headers: { cookie: t.cookie } })
  assert.equal(own.status, 200)
  assert.equal(own.body.course.id, 'course-101')
  assert.equal(own.body.course.label, 'SYN-101')
  assert.deepEqual(Object.fromEntries(own.body.may.map((item) => [item.action, item.decision])), { 'view-course': 'allow', 'read-course': 'allow', 'read-own': 'deny', 'deep-link': 'allow' })
  for (const item of own.body.may) assert.ok(item.explanation, `${item.action} carries the policy's own words`)
  const other = await w.call('GET', '/v1/platform/lti/courses/course-201', { headers: { cookie: t.cookie } })
  assert.equal(other.status, 403)
  assert.equal(other.body.error.code, 'LTI_COURSE_SCOPE')
  assert.equal(JSON.stringify(other.body).includes('SYN-201'), false, 'nothing about the other course is revealed')
  assert.equal((await w.call('GET', '/v1/platform/lti/courses/not-a-course', { headers: { cookie: t.cookie } })).status, 403)
})

test('a learner who has not consented sees the course and nothing more; consent, read from the server, opens their own data, and withdrawing closes it', async () => {
  const w = world()
  const t = await w.launch({ login: 'learner-1' })
  const decisions = async (headers = {}, query = {}) => Object.fromEntries((await w.call('GET', '/v1/platform/lti/courses/course-101', { headers: { cookie: t.cookie, ...headers }, query })).body.may.map((item) => [item.action, item.decision]))
  assert.deepEqual(await decisions(), { 'view-course': 'allow', 'read-course': 'deny', 'read-own': 'require_consent', 'deep-link': 'deny' })
  // Nothing in the request can stand in for consent.
  assert.equal((await decisions({ 'x-consent': LMS_CONSENT_SCOPE, 'x-lti-consent': 'true' }, { consent: LMS_CONSENT_SCOPE, consentScopes: LMS_CONSENT_SCOPE }))['read-own'], 'require_consent')
  const put = await w.call('PUT', '/v1/platform/consent', { headers: { cookie: t.cookie }, body: { scopes: [LMS_CONSENT_SCOPE] } })
  assert.equal(put.status, 200)
  assert.equal((await decisions())['read-own'], 'allow')
  await w.call('PUT', '/v1/platform/consent', { headers: { cookie: t.cookie }, body: { scopes: [] } })
  assert.equal((await decisions())['read-own'], 'require_consent', 'withdrawal takes effect on the next request')
})

test('a content developer may place content and nothing else; an LMS administrator may only see the course', async () => {
  const w = world()
  const dev = await w.launch({ login: 'developer' })
  const mine = Object.fromEntries((await w.call('GET', '/v1/platform/lti/courses/course-101', { headers: { cookie: dev.cookie } })).body.may.map((item) => [item.action, item.decision]))
  assert.deepEqual(mine, { 'view-course': 'allow', 'read-course': 'deny', 'read-own': 'deny', 'deep-link': 'allow' })
  const admin = await w.launch({ login: 'lms-admin' })
  const theirs = Object.fromEntries((await w.call('GET', '/v1/platform/lti/courses/course-101', { headers: { cookie: admin.cookie } })).body.may.map((item) => [item.action, item.decision]))
  assert.deepEqual(theirs, { 'view-course': 'allow', 'read-course': 'deny', 'read-own': 'deny', 'deep-link': 'deny' })
})

test('the course is the registration, the deployment and the course id together: another LMS, another deployment or another course is refused', () => {
  const registration = { issuer: 'https://lms.a.example.edu', clientId: 'tool', deploymentId: 'd1' }
  const scope = ltiSessionScope({ registration, context: { id: 'course-101' }, ltiRoles: ['Instructor'] })
  const consent = { scopesFor: () => [] }
  const access = createLtiAccess({ registrations: { list: () => [{ issuer: registration.issuer, clientId: 'tool', deploymentIds: ['d1', 'd2'] }] }, consent })
  const actor = { id: 'p1', lti: scope }
  const ask = (target) => access.decide({ actor, action: 'read-course', target }).decision
  assert.equal(ask({ contextId: 'course-101' }), 'allow')
  assert.equal(ask({ contextId: 'course-102' }), 'deny', 'another course')
  assert.equal(ask({ contextId: 'course-101', registration: { ...registration, issuer: 'https://lms.b.example.edu' } }), 'deny', 'the same course id at another LMS')
  assert.equal(ask({ contextId: 'course-101', registration: { ...registration, deploymentId: 'd2' } }), 'deny', 'another deployment of the same LMS')
  assert.equal(ask({ contextId: 'course-101', registration: { ...registration, clientId: 'other-tool' } }), 'deny', 'another registration')
  assert.equal(ask({}), 'deny', 'no course named')
  assert.equal(ask({ contextId: null }), 'deny')
  assert.notEqual(courseKey(registration, 'a|b'), courseKey({ ...registration, deploymentId: 'd1|a' }, 'b'), 'the key cannot be forged by joining fields')
  // A launch with no course reaches no course action even as an instructor.
  const none = { id: 'p2', lti: ltiSessionScope({ registration, context: null, ltiRoles: ['Instructor'] }) }
  assert.equal(access.decide({ actor: none, action: 'read-course', target: { contextId: null } }).decision, 'deny')
  assert.equal(access.decide({ actor: none, action: 'view-course', target: { contextId: null } }).decision, 'deny')
})

test('a session whose registration has since been withdrawn, or whose deployment was removed, reaches nothing', async () => {
  const registration = { issuer: 'https://lms.a.example.edu', clientId: 'tool', deploymentId: 'd1' }
  let registrations = [{ issuer: registration.issuer, clientId: 'tool', deploymentIds: ['d1'] }]
  const access = createLtiAccess({ registrations: { list: () => registrations }, consent: { scopesFor: () => [] } })
  const actor = { id: 'p1', lti: ltiSessionScope({ registration, context: { id: 'c1' }, ltiRoles: ['Instructor'] }) }
  assert.equal(access.decide({ actor, action: 'self' }).decision, 'allow')
  registrations = [{ issuer: registration.issuer, clientId: 'tool', deploymentIds: ['d9'] }]
  assert.equal(access.decide({ actor, action: 'self' }).decision, 'deny', 'deployment removed')
  registrations = []
  assert.equal(access.decide({ actor, action: 'view-course', target: { contextId: 'c1' } }).decision, 'deny', 'registration withdrawn')
  assert.deepEqual(access.gate({ actor, declared: { action: 'self' }, request: {} })?.code, 'LTI_COURSE_SCOPE')
})

test('a route that acts on a course but does not name how to find it is closed, and a course the route cannot read is refused', () => {
  const registration = { issuer: 'https://lms.a.example.edu', clientId: 'tool', deploymentId: 'd1' }
  const access = createLtiAccess({ registrations: { list: () => [{ issuer: registration.issuer, clientId: 'tool', deploymentIds: ['d1'] }] }, consent: { scopesFor: () => [] } })
  const actor = { id: 'p1', lti: ltiSessionScope({ registration, context: { id: 'c1' }, ltiRoles: ['Instructor'] }) }
  assert.equal(access.gate({ actor, declared: { action: 'read-course' }, request: {} }).code, 'LTI_SESSION_LIMITED', 'no way to find the course')
  assert.equal(access.gate({ actor, declared: { action: 'read-course', course: () => 'c1' }, request: {} }), null)
  assert.equal(access.gate({ actor, declared: { action: 'read-course', course: () => 'c2' }, request: {} }).code, 'LTI_COURSE_SCOPE')
  for (const named of [undefined, null, 7, { id: 'c1' }, ['c1'], '']) assert.equal(access.gate({ actor, declared: { action: 'read-course', course: () => named }, request: {} }).code, 'LTI_COURSE_SCOPE', String(JSON.stringify(named)))
  assert.equal(access.gate({ actor, declared: { action: 'self' }, request: {} }), null, 'a session route needs no course')
})

test('a session with no LMS marker is never treated as one, and a request cannot add the marker', async () => {
  const w = world()
  const access = createLtiAccess({ registrations: { list: () => [] }, consent: { scopesFor: () => [] } })
  assert.equal(access.gate({ actor: { id: 'x', roles: ['staff'] }, declared: undefined, request: {} }), null)
  assert.equal(access.decide({ actor: { id: 'x', roles: ['staff'] }, action: 'self' }).decision, 'deny')
  const r = await w.call('GET', '/v1/platform/lti/courses/course-101', { headers: { 'x-lti-context': 'course-101', 'x-lti-roles': 'Instructor' }, query: { lti: 'true' } })
  assert.equal(r.status, 401, 'no session, no course page')
})

test('only claims the policies allow are kept; identity and restricted claims are dropped, and only claims that identify no one may reach a model', () => {
  const kept = storableClaims()
  for (const dropped of ['name', 'given_name', 'family_name', 'email', 'picture', `${NS}lis`, `${NS}role_scope_mentor`, `${NS}custom`, 'nonce', 'iss', 'aud']) assert.ok(!kept.includes(dropped), `${dropped} is not kept`)
  for (const wanted of ['sub', `${NS}roles`, `${NS}context`, `${NS}resource_link`, 'https://purl.imsglobal.org/spec/lti-ags/claim/endpoint', 'https://purl.imsglobal.org/spec/lti-nrps/claim/namesroleservice']) assert.ok(kept.includes(wanted), `${wanted} is kept`)
  for (const item of LTI_LAUNCH_CLAIMS) {
    if (item.classification === 'restricted') assert.ok(!kept.includes(item.claim), `${item.claim} is restricted`)
    if (item.classification === 'identity' && item.claim !== 'sub') assert.ok(!kept.includes(item.claim), `${item.claim} identifies a person`)
  }
  // The policy answer and the contract's own list of model-eligible fields agree.
  const launchEligible = LTI_LAUNCH_CLAIMS.filter((item) => modelEligible(item)).map((item) => item.claim).sort()
  assert.deepEqual(launchEligible, modelEligibleFields().filter((name) => LTI_LAUNCH_CLAIMS.some((item) => item.claim === name)).sort())
  assert.equal(modelEligible({ name: 'email', classification: 'identity' }), false)
  assert.equal(modelEligible({ name: 'x', classification: 'restricted' }), false)
  assert.equal(modelEligible({ name: 'x', classification: 'unheard-of' }), false)
  assert.equal(modelEligible({ name: 'x' }), false)
})

test('the LMS policies are data: versioned, effective-dated and explained', () => {
  assert.ok(LMS_POLICIES.length >= 10)
  for (const item of LMS_POLICIES) {
    assert.match(item.id, /^lms\./)
    assert.ok(item.explanation.length > 20, item.id)
    assert.ok(item.version >= 1 && item.effectiveFrom, item.id)
  }
  assert.equal(lmsFacts({ scope: { registration: {}, contextId: 'c', ltiRoles: ['Learner'] }, target: { contextId: 'c' } }).lms.learner, true)
})
