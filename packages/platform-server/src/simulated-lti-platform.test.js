import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, createPublicKey, sign, verify, randomBytes } from 'node:crypto'
import {
  LTI_SIM_BASE, LTI_SIM_CLIENT_ID, LTI_SIM_ISSUER, LTI_SIM_PEOPLE, LTI_SIM_COURSES, LTI_SIM_TOOL_LAUNCH_URL, REAL_LTI_SETTINGS,
  SimulatedLtiError, assertSimulatedLtiAllowed, createSimulatedLtiPlatform,
} from './simulated-lti-platform.js'
import { LTI_LAUNCH_CLAIMS, LTI_SERVICES, LTI_VERSION, ltiContextRoles, mapLtiRoles, validateLtiRegistration } from '../../../src/contracts/lti.js'

const NS = 'https://purl.imsglobal.org/spec/lti/claim/'
const toolKeys = generateKeyPairSync('rsa', { modulusLength: 2048 })
const TOOL_JWKS = { keys: [{ ...toolKeys.publicKey.export({ format: 'jwk' }), kid: 'tool-1', use: 'sig', alg: 'RS256' }] }
const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
const claimsOf = (jwt) => JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString('utf8'))
const headerOf = (jwt) => JSON.parse(Buffer.from(jwt.split('.')[0], 'base64url').toString('utf8'))
const toolJwt = (claims, { key = toolKeys.privateKey, header = {} } = {}) => {
  const head = b64({ alg: 'RS256', kid: 'tool-1', typ: 'JWT', ...header })
  const body = b64(claims)
  return `${head}.${body}.${sign('sha256', Buffer.from(`${head}.${body}`), key).toString('base64url')}`
}
const make = (extra = {}) => createSimulatedLtiPlatform({ env: {}, toolJwks: TOOL_JWKS, ...extra })
const nowSec = () => Math.floor(Date.now() / 1000)
const assertion = (lms, over = {}, opts) => toolJwt({ iss: LTI_SIM_CLIENT_ID, sub: LTI_SIM_CLIENT_ID, aud: `${LTI_SIM_BASE}/token`, iat: nowSec(), exp: nowSec() + 120, jti: randomBytes(8).toString('hex'), ...over }, opts)
const tokenFor = async (lms, scopes, over, opts) => {
  const response = await lms.fetch(`${LTI_SIM_BASE}/token`, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer', client_assertion: assertion(lms, over, opts), scope: scopes.join(' ') }).toString(),
  })
  return { status: response.status, body: await response.json() }
}
const NRPS = LTI_SERVICES.nrps.scopes[0]
const [LINEITEM, LINEITEM_RO, RESULT_RO, SCORE] = LTI_SERVICES.ags.scopes
const bearer = (value) => ({ authorization: `Bearer ${value}` })
const get = async (lms, path, access) => {
  const response = await lms.fetch(`${LTI_SIM_BASE}${path}`, { headers: bearer(access) })
  const text = await response.text()
  return { status: response.status, headers: Object.fromEntries(response.headers), body: text ? JSON.parse(text) : null }
}
const post = async (lms, path, access, payload) => {
  const response = await lms.fetch(`${LTI_SIM_BASE}${path}`, { method: 'POST', headers: { ...bearer(access), 'content-type': 'application/json' }, body: JSON.stringify(payload) })
  const text = await response.text()
  return { status: response.status, headers: Object.fromEntries(response.headers), body: text ? JSON.parse(text) : null }
}
const authQuery = (init, extra = {}) => ({
  client_id: init.params.client_id, redirect_uri: LTI_SIM_TOOL_LAUNCH_URL, response_type: 'id_token', response_mode: 'form_post', scope: 'openid', prompt: 'none',
  state: 'state-1', nonce: 'nonce-1', login_hint: init.params.login_hint, lti_message_hint: init.params.lti_message_hint, ...extra,
})

test('a full launch: login initiation, the tool’s authorization request, and a form that posts the signed token', () => {
  const lms = make()
  const init = lms.loginInitiation({ login: 'learner-1' })
  assert.equal(init.params.iss, LTI_SIM_ISSUER)
  assert.equal(init.params.client_id, LTI_SIM_CLIENT_ID)
  assert.ok(init.params.lti_message_hint && init.params.login_hint && init.params.target_link_uri && init.params.lti_deployment_id)
  const answer = lms.authorize(authQuery(init))
  assert.equal(answer.status, 200)
  assert.equal(answer.form.action, LTI_SIM_TOOL_LAUNCH_URL)
  assert.equal(answer.form.fields.state, 'state-1')
  assert.match(answer.body, /<form method="post" action="https:\/\/tool\.northstar\.example\.edu/)
  const claims = claimsOf(answer.form.fields.id_token)
  assert.equal(claims.nonce, 'nonce-1')
  assert.equal(claims[`${NS}message_type`], 'LtiResourceLinkRequest')
  assert.equal(claims[`${NS}version`], LTI_VERSION)
})

test('the token is RS256, signed by the key set the platform publishes, and carries the claims the contract requires', () => {
  const lms = make()
  const jwt = lms.launchToken({ login: 'learner-1', nonce: 'n' })
  assert.equal(headerOf(jwt).alg, 'RS256')
  const key = lms.jwks().keys.find((item) => item.kid === headerOf(jwt).kid)
  assert.ok(key)
  const [head, body, signature] = jwt.split('.')
  assert.equal(verify('sha256', Buffer.from(`${head}.${body}`), createPublicKey({ key, format: 'jwk' }), Buffer.from(signature, 'base64url')), true)
  const claims = claimsOf(jwt)
  const required = LTI_LAUNCH_CLAIMS.filter((item) => item.required.includes('LtiResourceLinkRequest')).map((item) => item.claim)
  for (const claim of required) assert.ok(claim in claims, `missing ${claim}`)
  assert.equal(claims.aud, LTI_SIM_CLIENT_ID)
  assert.equal(claims.iss, LTI_SIM_ISSUER)
  assert.ok(claims.exp > claims.iat)
  assert.equal(claims[`${NS}deployment_id`], lms.deploymentId)
})

test('learner, instructor, assistant, content developer and administrator carry the roles the contract maps', () => {
  const lms = make()
  const rolesOf = (login) => claimsOf(lms.launchToken({ login, nonce: 'n' }))[`${NS}roles`]
  assert.deepEqual(mapLtiRoles(rolesOf('learner-1')), ['student'])
  assert.deepEqual(mapLtiRoles(rolesOf('instructor')), ['staff'])
  assert.deepEqual(ltiContextRoles(rolesOf('assistant')), ['Instructor#TeachingAssistant'])
  assert.deepEqual(ltiContextRoles(rolesOf('developer')), ['ContentDeveloper'])
  assert.deepEqual(mapLtiRoles(rolesOf('developer')), [])
  assert.deepEqual(ltiContextRoles(rolesOf('lms-admin')), ['Administrator'])
  assert.deepEqual(mapLtiRoles(rolesOf('lms-admin')), [])
})

test('a resource-link launch carries a resource link and a target, and the roster and grade service claims for a member', () => {
  const lms = make()
  const claims = claimsOf(lms.launchToken({ login: 'instructor', nonce: 'n', resourceLinkId: 'link-101-advising' }))
  assert.equal(claims[`${NS}resource_link`].id, 'link-101-advising')
  assert.equal(claims[`${NS}target_link_uri`], LTI_SIM_TOOL_LAUNCH_URL)
  assert.equal(claims[`${NS}context`].id, 'course-101')
  assert.match(claims['https://purl.imsglobal.org/spec/lti-nrps/claim/namesroleservice'].context_memberships_url, /\/courses\/course-101\/memberships$/)
  const ags = claims['https://purl.imsglobal.org/spec/lti-ags/claim/endpoint']
  assert.match(ags.lineitems, /\/courses\/course-101\/lineitems$/)
  assert.match(ags.lineitem, /\/lineitems\/item-1$/)
  assert.deepEqual(ags.scope, LTI_SERVICES.ags.scopes)
})

test('a deep-linking launch has deep linking settings and no resource link or target', () => {
  const lms = make()
  const claims = claimsOf(lms.launchToken({ login: 'instructor', nonce: 'n', messageType: 'LtiDeepLinkingRequest', data: 'opaque-data' }))
  assert.equal(claims[`${NS}message_type`], 'LtiDeepLinkingRequest')
  const settings = claims['https://purl.imsglobal.org/spec/lti-dl/claim/deep_linking_settings']
  assert.match(settings.deep_link_return_url, /\/courses\/course-101\/deep-link-return$/)
  assert.ok(settings.accept_types.includes('ltiResourceLink'))
  assert.equal(settings.data, 'opaque-data')
  assert.equal(`${NS}resource_link` in claims, false)
  assert.equal(`${NS}target_link_uri` in claims, false)
})

test('a submission-review launch names the learner it is for', () => {
  const lms = make()
  const claims = claimsOf(lms.launchToken({ login: 'instructor', nonce: 'n', messageType: 'LtiSubmissionReviewRequest', forUser: 'learner-2' }))
  assert.equal(claims[`${NS}message_type`], 'LtiSubmissionReviewRequest')
  assert.equal(claims['https://purl.imsglobal.org/spec/lti/claim/for_user'].user_id, LTI_SIM_PEOPLE.find((item) => item.login === 'learner-2').sub)
})

test('the authorization request is strict: each missing or wrong part is refused, and a hint works once', () => {
  const lms = make()
  const fresh = () => lms.loginInitiation({ login: 'learner-1' })
  for (const [change, pattern] of [
    [{ client_id: 'other' }, /Unknown client/], [{ redirect_uri: 'https://evil.example.com/cb' }, /not registered/], [{ response_type: 'code' }, /id_token/],
    [{ response_mode: 'query' }, /form_post/], [{ scope: 'openid profile' }, /openid/], [{ prompt: 'login' }, /none/], [{ state: '' }, /state/], [{ nonce: '' }, /nonce/],
    [{ lti_message_hint: 'nope' }, /hint/], [{ login_hint: 'learner-2' }, /login_hint/],
  ]) {
    const init = fresh()
    const answer = lms.authorize(authQuery(init, change))
    assert.equal(answer.status, 400, JSON.stringify(change))
    assert.match(answer.body.error_description, pattern)
  }
  const init = fresh()
  assert.equal(lms.authorize(authQuery(init)).status, 200)
  assert.equal(lms.authorize(authQuery(init)).status, 400)
})

test('a launch started for someone not in the course is refused at initiation; a person with no course can still be launched to test matching', () => {
  const lms = make()
  assert.throws(() => lms.loginInitiation({ login: 'learner-1', course: 'course-201' }), SimulatedLtiError)
  assert.throws(() => lms.loginInitiation({ login: 'unknown' }), SimulatedLtiError)
  const claims = claimsOf(lms.launchToken({ login: 'nobody', nonce: 'n' }))
  assert.deepEqual(claims[`${NS}roles`], [])
  assert.equal('https://purl.imsglobal.org/spec/lti-nrps/claim/namesroleservice' in claims, false)
})

test('overrides build a deliberately wrong token, and the platform can sign with another key or algorithm header', () => {
  const lms = make()
  const wrongAudience = claimsOf(lms.launchToken({ login: 'learner-1', nonce: 'n', overrides: { aud: 'someone-else' } }))
  assert.equal(wrongAudience.aud, 'someone-else')
  const noDeployment = claimsOf(lms.launchToken({ login: 'learner-1', nonce: 'n', overrides: { [`${NS}deployment_id`]: undefined } }))
  assert.equal(`${NS}deployment_id` in noDeployment, false)
  assert.equal(headerOf(lms.signToken({ a: 1 }, { alg: 'none' })).alg, 'none')
  assert.throws(() => lms.launchToken({ login: 'learner-1' }), /nonce/)
  assert.throws(() => lms.launchToken({ login: 'learner-1', nonce: 'n', messageType: 'LtiMadeUp' }), /message type/)
})

test('the registration it gives a tool is one the contract accepts, with an https issuer and addresses', () => {
  const registration = make().registration()
  assert.deepEqual(validateLtiRegistration(registration), [])
  assert.equal(registration.issuer, LTI_SIM_ISSUER)
  assert.equal(registration.lmsProduct, 'canvas')
})

test('the token endpoint grants a short-lived token only for a valid, single-use client assertion and known scopes', async () => {
  const lms = make()
  const ok = await tokenFor(lms, [NRPS, SCORE])
  assert.equal(ok.status, 200)
  assert.equal(ok.body.token_type, 'Bearer')
  assert.equal(ok.body.scope, `${NRPS} ${SCORE}`)
  assert.ok(ok.body.expires_in > 0)
  const reused = assertion(lms, { jti: 'same-jti' })
  const send = (jwt) => lms.fetch(`${LTI_SIM_BASE}/token`, { method: 'POST', body: new URLSearchParams({ grant_type: 'client_credentials', client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer', client_assertion: jwt, scope: NRPS }).toString() })
  assert.equal((await send(reused)).status, 200)
  const second = await send(reused)
  assert.equal(second.status, 401)
  assert.match((await second.json()).error_description, /already used/)
})

test('each way a client assertion can be wrong is refused', async () => {
  const lms = make()
  const stranger = generateKeyPairSync('rsa', { modulusLength: 2048 })
  for (const [over, opts, pattern] of [
    [{ iss: 'other' }, undefined, /issuer and subject/], [{ sub: 'other' }, undefined, /issuer and subject/], [{ aud: 'https://elsewhere.example.com' }, undefined, /audience/],
    [{ exp: nowSec() - 10 }, undefined, /expired/], [{ iat: nowSec() + 3600, exp: nowSec() + 3700 }, undefined, /future/], [{ exp: nowSec() + 4000 }, undefined, /five minutes/],
    [{ jti: '' }, undefined, /jti/], [{}, { key: stranger.privateKey }, /signature/], [{}, { header: { alg: 'HS256' } }, /RS256/], [{}, { header: { kid: 'unknown' } }, /signature/],
  ]) {
    const result = await tokenFor(lms, [NRPS], over, opts)
    assert.equal(result.status, 401, JSON.stringify(over))
    assert.match(result.body.error_description, pattern)
  }
})

test('the token endpoint refuses a wrong grant, a missing assertion, no scope and a scope it does not grant', async () => {
  const lms = make()
  const send = (form) => lms.handle({ method: 'POST', path: '/token', body: form })
  assert.equal(send({ grant_type: 'authorization_code' }).status, 400)
  assert.equal(send({ grant_type: 'client_credentials' }).status, 401)
  const valid = () => ({ grant_type: 'client_credentials', client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer', client_assertion: assertion(lms) })
  assert.equal(send({ ...valid(), scope: '' }).body.error, 'invalid_scope')
  assert.equal(send({ ...valid(), scope: 'https://purl.imsglobal.org/spec/lti-ags/scope/everything' }).body.error, 'invalid_scope')
})

test('with no tool key set the platform cannot verify an assertion and refuses it', async () => {
  const lms = createSimulatedLtiPlatform({ env: {} })
  assert.equal((await tokenFor(lms, [NRPS])).status, 401)
})

test('the roster is served only to a token with the roster scope, and only for a known course', async () => {
  const lms = make()
  assert.equal((await get(lms, '/courses/course-101/memberships', 'nope')).status, 401)
  const wrong = await tokenFor(lms, [SCORE])
  assert.equal((await get(lms, '/courses/course-101/memberships', wrong.body.access_token)).status, 403)
  const right = await tokenFor(lms, [NRPS])
  assert.equal((await get(lms, '/courses/course-999/memberships', right.body.access_token)).status, 404)
  const roster = await get(lms, '/courses/course-101/memberships', right.body.access_token)
  assert.equal(roster.status, 200)
  assert.match(roster.headers['content-type'], /membershipcontainer/)
  assert.equal(roster.body.context.id, 'course-101')
  assert.equal(roster.body.members.length, 7)
  const inactive = roster.body.members.find((member) => member.status === 'Inactive')
  assert.ok(inactive)
  for (const member of roster.body.members) {
    for (const [key, value] of Object.entries(member)) if (typeof value === 'string' && /@/.test(value)) assert.match(value, /\.example\.edu$/, key)
  }
})

test('the roster pages with a Link header, a role filter and a page size cap, and a tool can follow it to the end', async () => {
  const lms = make({ options: { pageSize: 4, extraLearners: 6 } })
  const { body: { access_token: access } } = await tokenFor(lms, [NRPS])
  const seen = []
  let path = '/courses/course-101/memberships?limit=100'
  let pages = 0
  while (path) {
    const page = await get(lms, path, access)
    assert.ok(page.body.members.length <= 4)
    seen.push(...page.body.members.map((member) => member.user_id))
    const next = /<([^>]+)>; rel="next"/.exec(page.headers.link || '')
    path = next ? new URL(next[1]).pathname.replace(new URL(LTI_SIM_BASE).pathname, '') + new URL(next[1]).search : null
    pages += 1
    assert.ok(pages < 20)
  }
  assert.equal(seen.length, 13)
  assert.equal(new Set(seen).size, 13)
  const learners = await get(lms, '/courses/course-101/memberships?role=Learner&limit=100', access)
  assert.ok(learners.body.members.every((member) => member.roles[0].endsWith('#Learner')))
})

test('line items can be listed, created, read and filtered, and a creator needs the line item scope', async () => {
  const lms = make()
  const read = (await tokenFor(lms, [LINEITEM_RO])).body.access_token
  const listed = await get(lms, '/courses/course-101/lineitems', read)
  assert.equal(listed.status, 200)
  assert.deepEqual(listed.body.map((item) => item.label), ['Quiz 1', 'Reflection'])
  assert.equal((await get(lms, '/courses/course-101/lineitems?tag=quiz', read)).body.length, 1)
  assert.equal((await get(lms, '/courses/course-101/lineitems?resource_link_id=link-101-advising', read)).body.length, 1)
  assert.equal((await post(lms, '/courses/course-101/lineitems', read, { label: 'Essay', scoreMaximum: 20 })).status, 403)
  const write = (await tokenFor(lms, [LINEITEM])).body.access_token
  const created = await post(lms, '/courses/course-101/lineitems', write, { label: 'Essay', scoreMaximum: 20, tag: 'essay' })
  assert.equal(created.status, 201)
  assert.equal(created.body.scoreMaximum, 20)
  const single = await get(lms, new URL(created.body.id).pathname.replace(new URL(LTI_SIM_BASE).pathname, ''), read)
  assert.equal(single.body.label, 'Essay')
  assert.equal((await post(lms, '/courses/course-101/lineitems', write, { label: '', scoreMaximum: 20 })).status, 400)
  assert.equal((await post(lms, '/courses/course-101/lineitems', write, { label: 'X', scoreMaximum: 0 })).status, 400)
})

const learnerSub = (login) => LTI_SIM_PEOPLE.find((item) => item.login === login).sub
const itemPath = (lms) => new URL(lms.lineItems()[0].id).pathname.replace(new URL(LTI_SIM_BASE).pathname, '')
const score = (login, extra = {}) => ({ userId: learnerSub(login), scoreGiven: 80, scoreMaximum: 100, activityProgress: 'Completed', gradingProgress: 'FullyGraded', timestamp: new Date().toISOString(), ...extra })

test('a score posts to the grade book and reads back as a result', async () => {
  const lms = make()
  const access = (await tokenFor(lms, [SCORE, RESULT_RO])).body.access_token
  const posted = await post(lms, `${itemPath(lms)}/scores`, access, score('learner-1'))
  assert.equal(posted.status, 204)
  const results = await get(lms, `${itemPath(lms)}/results`, access)
  assert.equal(results.status, 200)
  assert.equal(results.body.length, 1)
  assert.equal(results.body[0].resultScore, 80)
  assert.equal(results.body[0].userId, learnerSub('learner-1'))
  assert.equal(lms.resultsFor(lms.lineItems()[0].id).length, 1)
})

test('each way a score can be wrong is refused: scope, member, role, range, maximum, progress values, timestamp and order', async () => {
  const lms = make()
  const access = (await tokenFor(lms, [SCORE])).body.access_token
  const path = `${itemPath(lms)}/scores`
  assert.equal((await post(lms, path, (await tokenFor(lms, [RESULT_RO])).body.access_token, score('learner-1'))).status, 403)
  assert.equal((await post(lms, path, access, score('nobody'))).status, 422)
  assert.equal((await post(lms, path, access, { ...score('learner-1'), userId: 'unknown' })).status, 422)
  assert.equal((await post(lms, path, access, score('instructor'))).status, 422)
  assert.equal((await post(lms, path, access, score('learner-1', { scoreGiven: -1 }))).status, 400)
  assert.equal((await post(lms, path, access, score('learner-1', { scoreGiven: 101 }))).status, 422)
  assert.equal((await post(lms, path, access, score('learner-1', { scoreMaximum: 50 }))).status, 422)
  assert.equal((await post(lms, path, access, score('learner-1', { scoreMaximum: undefined }))).status, 400)
  assert.equal((await post(lms, path, access, score('learner-1', { activityProgress: 'Done' }))).status, 400)
  assert.equal((await post(lms, path, access, score('learner-1', { gradingProgress: 'Done' }))).status, 400)
  assert.equal((await post(lms, path, access, score('learner-1', { timestamp: 'yesterday' }))).status, 400)
  assert.equal((await post(lms, path, access, score('learner-1', { timestamp: '2026-01-02T00:00:00Z' }))).status, 204)
  assert.equal((await post(lms, path, access, score('learner-1', { timestamp: '2026-01-01T00:00:00Z' }))).status, 409)
  assert.equal(lms.postedScores().length, 1)
})

test('the grade book has no idempotency: the same score posted twice is accepted twice, and both are visible', async () => {
  const lms = make()
  const access = (await tokenFor(lms, [SCORE])).body.access_token
  const body = score('learner-1', { timestamp: '2026-03-01T10:00:00Z' })
  assert.equal((await post(lms, `${itemPath(lms)}/scores`, access, body)).status, 204)
  assert.equal((await post(lms, `${itemPath(lms)}/scores`, access, body)).status, 204)
  assert.equal(lms.postedScores().length, 2)
  assert.deepEqual(lms.postedScores().map((item) => item.scoreGiven), [80, 80])
})

test('a score above the maximum is accepted only where the vendor allows extra credit', async () => {
  const lms = make({ options: { allowOverMaximum: true } })
  const access = (await tokenFor(lms, [SCORE])).body.access_token
  assert.equal((await post(lms, `${itemPath(lms)}/scores`, access, score('learner-1', { scoreGiven: 105 }))).status, 204)
})

test('the vendor can change the score maximum, the page size and the role style', async () => {
  const lms = make({ options: { scoreMaximum: 20, pageSize: 2, roleStyle: 'short' } })
  assert.equal(lms.lineItems()[0].scoreMaximum, 20)
  const access = (await tokenFor(lms, [SCORE, NRPS])).body.access_token
  assert.equal((await post(lms, `${itemPath(lms)}/scores`, access, score('learner-1', { scoreMaximum: 100 }))).status, 422)
  assert.equal((await post(lms, `${itemPath(lms)}/scores`, access, score('learner-1', { scoreGiven: 15, scoreMaximum: 20 }))).status, 204)
  const roster = await get(lms, '/courses/course-101/memberships', access)
  assert.equal(roster.body.members.length, 2)
  assert.match(roster.headers.link, /rel="next"/)
  assert.ok(roster.body.members.every((member) => !member.roles[0].includes('http')))
  assert.deepEqual(claimsOf(lms.launchToken({ login: 'learner-1', nonce: 'n' }))[`${NS}roles`], ['Learner'])
  assert.deepEqual(mapLtiRoles(['Learner']), ['student'])
})

test('with institution and system roles added, only the context role grants anything', () => {
  const lms = make({ options: { roleStyle: 'with-institution' } })
  const roles = claimsOf(lms.launchToken({ login: 'lms-admin', nonce: 'n' }))[`${NS}roles`]
  assert.ok(roles.some((role) => role.includes('/system/person#Administrator')))
  assert.ok(roles.some((role) => role.includes('/institution/person#Administrator')))
  assert.deepEqual(mapLtiRoles(roles), [])
  const learner = claimsOf(lms.launchToken({ login: 'learner-1', nonce: 'n' }))[`${NS}roles`]
  assert.ok(learner.some((role) => role.includes('/institution/person#Student')))
  assert.deepEqual(mapLtiRoles(learner), ['student'])
})

test('with optional claims omitted the token keeps only what the contract requires, and a roster carries no personal fields', async () => {
  const lms = make({ options: { omitOptionalClaims: true, omitNrpsClaim: true, omitAgsClaim: true } })
  const claims = claimsOf(lms.launchToken({ login: 'learner-1', nonce: 'n' }))
  for (const optional of ['name', 'given_name', 'family_name', 'email', 'picture', 'locale', `${NS}lis`, `${NS}custom`, `${NS}tool_platform`, `${NS}launch_presentation`]) assert.equal(optional in claims, false, optional)
  assert.deepEqual(claims[`${NS}context`], { id: 'course-101' })
  for (const required of LTI_LAUNCH_CLAIMS.filter((item) => item.required.includes('LtiResourceLinkRequest'))) assert.ok(required.claim in claims, required.claim)
  assert.equal('https://purl.imsglobal.org/spec/lti-nrps/claim/namesroleservice' in claims, false)
  assert.equal('https://purl.imsglobal.org/spec/lti-ags/claim/endpoint' in claims, false)
  const access = (await tokenFor(lms, [NRPS])).body.access_token
  const roster = await get(lms, '/courses/course-101/memberships', access)
  assert.deepEqual(Object.keys(roster.body.members[0]).sort(), ['roles', 'status', 'user_id'])
})

test('a deep linking response signed by the tool is accepted, and each fault is refused', async () => {
  const lms = make()
  const items = [{ type: 'ltiResourceLink', url: 'https://tool.northstar.example.edu/v1/platform/lti/launch?item=advising', title: 'Advising' }]
  const good = () => ({
    iss: LTI_SIM_CLIENT_ID, aud: LTI_SIM_ISSUER, iat: nowSec(), exp: nowSec() + 120, nonce: 'n-1',
    [`${NS}message_type`]: 'LtiDeepLinkingResponse', [`${NS}version`]: LTI_VERSION, [`${NS}deployment_id`]: lms.deploymentId,
    'https://purl.imsglobal.org/spec/lti-dl/claim/content_items': items, 'https://purl.imsglobal.org/spec/lti-dl/claim/data': 'opaque-data',
  })
  const send = async (jwt) => lms.fetch(`${LTI_SIM_BASE}/courses/course-101/deep-link-return`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ JWT: jwt }) })
  const accepted = await send(toolJwt(good()))
  assert.equal(accepted.status, 200)
  assert.deepEqual(await accepted.json(), { accepted: 1 })
  assert.equal(lms.contentReturned()[0].data, 'opaque-data')
  const stranger = generateKeyPairSync('rsa', { modulusLength: 2048 })
  for (const [jwt, reason] of [
    [toolJwt(good(), { key: stranger.privateKey }), 'signature'], [toolJwt(good(), { header: { alg: 'HS256' } }), 'algorithm'], [toolJwt({ ...good(), iss: 'other' }), 'issuer'],
    [toolJwt({ ...good(), aud: 'https://elsewhere.example.com' }), 'audience'], [toolJwt({ ...good(), exp: nowSec() - 5 }), 'expired'],
    [toolJwt({ ...good(), [`${NS}message_type`]: 'LtiResourceLinkRequest' }), 'message_type'], [toolJwt({ ...good(), [`${NS}version`]: '1.1.0' }), 'version'],
    [toolJwt({ ...good(), [`${NS}deployment_id`]: 'other' }), 'deployment'], [toolJwt({ ...good(), nonce: '' }), 'nonce'],
    [toolJwt({ ...good(), 'https://purl.imsglobal.org/spec/lti-dl/claim/content_items': [{ type: 'ltiResourceLink', url: 'http://insecure.example.com' }] }), 'content_items'],
    ['not-a-token', 'not_a_token'],
  ]) {
    const refused = await send(jwt)
    assert.equal(refused.status, 400, reason)
    assert.match((await refused.json()).error_description, new RegExp(reason))
  }
  assert.equal(lms.contentReturned().length, 1)
})

test('the fetch answers only its own address, and unknown paths are 404', async () => {
  const lms = make()
  await assert.rejects(() => lms.fetch('https://lms.other.example.com/sim/jwks'), TypeError)
  assert.equal((await lms.fetch(`${LTI_SIM_BASE}/nothing`)).status, 404)
  const keys = await (await lms.fetch(`${LTI_SIM_BASE}/jwks`)).json()
  assert.equal(keys.keys[0].alg, 'RS256')
  assert.equal(keys.keys[0].d, undefined)
})

test('it is refused in production, off this machine, beside a real registration, and for a real address', () => {
  assert.throws(() => createSimulatedLtiPlatform({ env: { NODE_ENV: 'production' } }), /production/)
  assert.throws(() => createSimulatedLtiPlatform({ env: {}, host: '0.0.0.0' }), /this machine/)
  assert.throws(() => createSimulatedLtiPlatform({ env: {}, host: 'lms.college.edu' }), /this machine/)
  for (const name of REAL_LTI_SETTINGS) assert.throws(() => assertSimulatedLtiAllowed({ env: { [name]: 'x' } }), /real LTI registration/, name)
  for (const host of ['127.0.0.1', 'localhost', '::1']) assert.doesNotThrow(() => assertSimulatedLtiAllowed({ env: {}, host }))
  assert.throws(() => createSimulatedLtiPlatform({ env: {}, issuer: 'https://canvas.instructure.com', baseUrl: 'https://canvas.instructure.com/api' }), /reserved example/)
  assert.throws(() => createSimulatedLtiPlatform({ env: {}, redirectUris: ['https://tool.real-college.edu/launch'] }), /reserved example/)
  assert.throws(() => createSimulatedLtiPlatform({ env: {}, issuer: 'http://lms.northstar.example.edu', baseUrl: 'http://lms.northstar.example.edu/sim' }), /https/)
  assert.throws(() => createSimulatedLtiPlatform({ env: {}, options: { roleStyle: 'unknown' } }), /roleStyle/)
})

test('the seed holds only invented people on reserved example domains, with opaque subjects that are no record id', () => {
  for (const item of LTI_SIM_PEOPLE) {
    assert.match(item.email, /@(students\.)?northstar\.example\.edu$/)
    assert.match(item.picture, /\.invalid\//)
    assert.match(item.sub, /^\d{18}$/)
    assert.notEqual(item.sub, item.sourcedid)
  }
  assert.equal(new Set(LTI_SIM_PEOPLE.map((item) => item.sub)).size, LTI_SIM_PEOPLE.length)
  assert.deepEqual(LTI_SIM_COURSES.map((item) => item.id), ['course-101', 'course-201'])
  const lms = make()
  assert.equal(lms.people().length, LTI_SIM_PEOPLE.length)
  assert.equal(JSON.stringify(lms).includes('PRIVATE'), false)
})
