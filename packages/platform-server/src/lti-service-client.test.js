import test from 'node:test'
import assert from 'node:assert/strict'
import { inspect } from 'node:util'
import { createPublicKey, generateKeyPairSync, verify } from 'node:crypto'
import { createLtiToolKeys } from './lti-keys.js'
import { createLtiRegistrationStore } from './lti-registrations.js'
import { LTI_SERVICE_ADDRESSES_KEY, acceptableAddress, createLtiServiceAddressStore, serviceEndpointsFromClaims } from './lti-service-addresses.js'
import { ASSERTION_TYPE, createLtiServiceClient } from './lti-service-client.js'
import { createSimulatedLtiPlatform } from './simulated-lti-platform.js'

// The service client against the simulated LMS (3.7.3), with no network. Time is a clock the test moves.
const memory = (initial = {}) => {
  const data = new Map(Object.entries(initial))
  return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => { data.set(k, v) }, data }
}
const PEM = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' })
const START = '2026-11-06T12:00:00.000Z'
const NRPS = 'https://purl.imsglobal.org/spec/lti-nrps/scope/contextmembership.readonly'
const AGS = 'https://purl.imsglobal.org/spec/lti-ags/scope/'
const claimsOf = (jwt) => JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString('utf8'))
const headerOf = (jwt) => JSON.parse(Buffer.from(jwt.split('.')[0], 'base64url').toString('utf8'))

/**
 * One tool and one or two simulated LMSs. `fetches` records each request the client makes (address and form), so a
 * test can say a call made none; `wrap` lets a test replace the LMS's answer or fail the request.
 */
const world = ({ second = false, simOptions = {}, clientOptions = {}, audit = null } = {}) => {
  const clock = { time: Date.parse(START) }
  const now = () => new Date(clock.time).toISOString()
  const storage = memory()
  const keys = createLtiToolKeys({ storage, privateKeyPem: PEM, keyId: 'tool-1', now })
  const lms = createSimulatedLtiPlatform({ env: {}, now, toolJwks: () => keys.jwks(), options: simOptions })
  const other = second ? createSimulatedLtiPlatform({
    env: {}, now, toolJwks: () => keys.jwks(), issuer: 'https://other.northstar.example.edu', baseUrl: 'https://other.northstar.example.edu/sim', clientId: 'lti-tool-other',
  }) : null
  const registrations = createLtiRegistrationStore({ storage, now })
  registrations.add(lms.registration())
  if (other) registrations.add(other.registration())
  const addresses = createLtiServiceAddressStore({ storage, now })
  const fetches = []
  const behaviour = { wrap: null }
  const fetchImpl = async (url, init = {}) => {
    const form = init.body instanceof URLSearchParams ? Object.fromEntries(init.body) : {}
    fetches.push({ url: String(url), form, init })
    if (behaviour.wrap) {
      const answered = await behaviour.wrap(url, init, form, fetches.length)
      if (answered) return answered
    }
    const platform = other && String(url).startsWith('https://other.') ? other : lms
    return platform.fetch(url, init)
  }
  const client = createLtiServiceClient({ registrations, keys, addresses, fetchImpl, now, audit, ...clientOptions })
  /** What a launch to this course would have offered, kept as the launch route keeps it. */
  const launched = (platform = lms, { login = 'instructor', course = 'course-101' } = {}) => {
    const registration = registrations.list().find((item) => item.issuer === platform.issuer)
    const endpoints = serviceEndpointsFromClaims(claimsOf(platform.launchToken({ login, course, nonce: 'n-1' })))
    const kept = addresses.record(registration, endpoints)
    return { registration, endpoints, kept }
  }
  const call = (overrides = {}) => client.accessFor({ issuer: lms.issuer, clientId: lms.clientId, contextId: 'course-101', service: 'nrps', operation: 'members.list', ...overrides })
  return { clock, now, storage, keys, lms, other, registrations, addresses, fetches, behaviour, client, launched, call }
}
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

test('the assertion is RS256 with the tool key id, a fresh jti, a short life, the client id as issuer and subject, and the token endpoint as audience', async () => {
  const w = world()
  w.launched()
  assert.equal((await w.call()).ok, true)
  w.clock.time += 3600 * 1000
  assert.equal((await w.call()).ok, true)
  assert.equal(w.fetches.length, 2)
  const [first, second] = w.fetches.map((item) => item.form)
  for (const form of [first, second]) {
    assert.equal(form.grant_type, 'client_credentials')
    assert.equal(form.client_assertion_type, ASSERTION_TYPE)
    assert.equal(form.scope, NRPS)
  }
  const reg = w.lms.registration()
  for (const { client_assertion: assertion } of [first, second]) {
    assert.deepEqual(headerOf(assertion), { alg: 'RS256', typ: 'JWT', kid: 'tool-1' })
    const claims = claimsOf(assertion)
    assert.equal(claims.iss, reg.clientId)
    assert.equal(claims.sub, reg.clientId)
    assert.equal(claims.aud, reg.tokenEndpoint)
    assert.ok(claims.exp > claims.iat && claims.exp - claims.iat <= 300, 'a few minutes at most')
    const [head, body, signature] = assertion.split('.')
    const jwk = w.keys.jwks().keys[0]
    assert.equal(verify('sha256', Buffer.from(`${head}.${body}`), createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(signature, 'base64url')), true)
  }
  assert.notEqual(claimsOf(first.client_assertion).jti, claimsOf(second.client_assertion).jti, 'a fresh jti each time')
  assert.equal(w.fetches.every((item) => item.init.redirect === 'error'), true, 'a redirect is never followed')
})

test('roster and grade tokens work against the simulated services, and only for the scope asked', async () => {
  const w = world()
  const { endpoints } = w.launched()
  const roster = await w.call()
  assert.equal(roster.ok, true)
  assert.deepEqual(roster.scopes, [NRPS])
  assert.equal(roster.addresses.nrps, endpoints.nrps)
  const members = await w.lms.fetch(roster.addresses.nrps, { headers: { authorization: roster.authorization } })
  assert.equal(members.status, 200)
  assert.ok((await members.json()).members.length > 0)

  const lines = await w.call({ service: 'ags', operation: 'lineitems.list' })
  assert.equal(lines.ok, true)
  assert.deepEqual(lines.scopes, [`${AGS}lineitem.readonly`])
  assert.equal((await w.lms.fetch(lines.addresses.lineitems, { headers: { authorization: lines.authorization } })).status, 200)
  // The read-only token does not let a score be posted.
  const [item] = w.lms.lineItems()
  const post = await w.lms.fetch(`${item.id}/scores`, {
    method: 'POST', headers: { authorization: lines.authorization, 'content-type': 'application/vnd.ims.lis.v1.score+json' }, body: JSON.stringify({ userId: 'x', scoreGiven: 1, scoreMaximum: 100, activityProgress: 'Completed', gradingProgress: 'FullyGraded', timestamp: START }),
  })
  assert.equal(post.status, 403)
  // The roster token does not read grades either.
  assert.equal((await w.lms.fetch(lines.addresses.lineitems, { headers: { authorization: roster.authorization } })).status, 403)
})

test('an operation that changes the LMS is refused without an approved proposal, and with one it gets only the scope it needs', async () => {
  const w = world()
  w.launched()
  for (const operation of ['lineitem.create', 'score.post']) {
    const refused = await w.call({ service: 'ags', operation })
    assert.deepEqual([refused.ok, refused.reason], [false, 'approval_required'], operation)
    assert.equal((await w.call({ service: 'ags', operation, approvedProposalId: '  ' })).reason, 'approval_required')
  }
  assert.equal(w.fetches.length, 0, 'nothing was sent')
  const approved = await w.call({ service: 'ags', operation: 'score.post', approvedProposalId: 'proposal-1' })
  assert.equal(approved.ok, true)
  assert.deepEqual(approved.scopes, [`${AGS}score`])
  assert.equal(w.fetches.at(-1).form.scope, `${AGS}score`)
})

test('what is not allowed is refused before any request is made', async () => {
  const w = world()
  w.launched()
  const cases = [
    [{ issuer: 'https://nobody.example.edu' }, 'unknown_registration'],
    [{ clientId: 'someone-else' }, 'unknown_registration'],
    [{ service: 'core', operation: 'launch' }, 'unknown_operation'],
    [{ service: 'nrps', operation: 'nothing' }, 'unknown_operation'],
    [{ service: 'deepLinking', operation: 'return' }, 'unknown_operation'],
    [{ contextId: 'course-999' }, 'unknown_context'],
    [{ contextId: undefined }, 'unknown_context'],
  ]
  for (const [overrides, reason] of cases) assert.equal((await w.call(overrides)).reason, reason, JSON.stringify(overrides))
  assert.equal(w.fetches.length, 0)
})

test('a course whose launch offered no address, or no grade scope, is refused before any request', async () => {
  const none = world({ simOptions: { omitNrpsClaim: true, omitAgsClaim: true } })
  none.launched()
  assert.equal((await none.call()).reason, 'unknown_context', 'nothing was offered, so nothing is stored')
  const gradesOnly = world({ simOptions: { omitNrpsClaim: true } })
  gradesOnly.launched()
  assert.equal((await gradesOnly.call()).reason, 'no_address', 'no roster address was offered')
  assert.equal((await gradesOnly.call({ service: 'ags', operation: 'lineitems.list' })).ok, true)
  // The LMS offered an address but not the score scope: a score token is not asked for.
  const w = world()
  const { registration } = w.launched()
  w.addresses.record(registration, { contextId: 'course-101', lineitems: w.lms.registration().tokenEndpoint.replace('/token', '/courses/course-101/lineitems'), scopes: [`${AGS}lineitem.readonly`] })
  const before = w.fetches.length
  assert.equal((await w.call({ service: 'ags', operation: 'score.post', approvedProposalId: 'p-1' })).reason, 'scope_not_granted')
  assert.equal((await w.call({ service: 'ags', operation: 'lineitems.list' })).ok, true)
  assert.equal(w.fetches.length, before + 1)
})

test('a token is cached for its scopes until shortly before it expires, then asked for again', async () => {
  const w = world({ clientOptions: { refreshMarginSeconds: 30 } })
  w.launched()
  const first = await w.call()
  assert.equal(first.cached, false)
  w.clock.time += 3000 * 1000
  const second = await w.call()
  assert.equal(second.cached, true)
  assert.equal(second.authorization, first.authorization)
  assert.equal(w.fetches.length, 1)
  // The simulated token lives 3600 seconds; inside the 30-second margin it is replaced.
  w.clock.time += 580 * 1000
  const third = await w.call()
  assert.equal(third.cached, false)
  assert.notEqual(third.authorization, first.authorization)
  assert.equal(w.fetches.length, 2)
  // Another scope set is a different token.
  const grades = await w.call({ service: 'ags', operation: 'lineitems.list' })
  assert.notEqual(grades.authorization, third.authorization)
  assert.equal(w.fetches.length, 3)
})

test('the cache is bounded', async () => {
  const w = world({ clientOptions: { cacheLimit: 2 } })
  w.launched()
  await w.call()
  await w.call({ service: 'ags', operation: 'lineitems.list' })
  await w.call({ service: 'ags', operation: 'score.post', approvedProposalId: 'p-1' })
  assert.ok(w.client.cacheSize() <= 2)
})

test('one registration’s token, address or scope is never used for another', async () => {
  const w = world({ second: true })
  w.launched(w.lms)
  w.launched(w.other)
  const a = await w.call()
  const b = await w.call({ issuer: w.other.issuer, clientId: w.other.clientId })
  assert.equal(a.ok && b.ok, true)
  assert.notEqual(a.authorization, b.authorization)
  assert.equal(w.fetches.length, 2)
  assert.equal(w.fetches[0].url, w.lms.registration().tokenEndpoint)
  assert.equal(w.fetches[1].url, w.other.registration().tokenEndpoint)
  assert.equal(claimsOf(w.fetches[1].form.client_assertion).aud, w.other.registration().tokenEndpoint)
  assert.ok(b.addresses.nrps.startsWith('https://other.northstar.example.edu/'))
  // A token from the other LMS does not work at this one.
  assert.equal((await w.lms.fetch(a.addresses.nrps, { headers: { authorization: b.authorization } })).status, 401)
  // The course kept for one registration is not found under the other.
  assert.equal(w.addresses.get(w.registrations.list()[1], 'course-101').nrps.startsWith('https://other.'), true)
  const onlyFirst = world({ second: true })
  onlyFirst.launched(onlyFirst.lms)
  assert.equal((await onlyFirst.call({ issuer: onlyFirst.other.issuer, clientId: onlyFirst.other.clientId })).reason, 'unknown_context')
})

test('an LMS that refuses, fails, times out or answers badly gives a plain reason and nothing from its answer', async () => {
  const cases = [
    ['refuses', () => json(401, { error: 'invalid_client', error_description: 'SECRET-DETAIL-FROM-LMS' }), 'token_refused'],
    ['fails', () => json(503, { error: 'busy' }), 'unreachable'],
    ['throttles', () => json(429, {}), 'unreachable'],
    ['drops', () => { throw new TypeError('connect ECONNREFUSED 10.0.0.1') }, 'unreachable'],
    ['sends junk', () => new Response('<html>nope</html>', { status: 200 }), 'token_invalid'],
    ['sends no token', () => json(200, { token_type: 'Bearer', expires_in: 60 }), 'token_invalid'],
    ['sends another token type', () => json(200, { access_token: 'abc', token_type: 'mac', expires_in: 60 }), 'token_invalid'],
    ['sends a token with a space in it', () => json(200, { access_token: 'a b', token_type: 'Bearer', expires_in: 60 }), 'token_invalid'],
    ['sends no lifetime', () => json(200, { access_token: 'abc', token_type: 'Bearer' }), 'token_invalid'],
    ['grants other scopes', () => json(200, { access_token: 'abc', token_type: 'Bearer', expires_in: 60, scope: `${AGS}score` }), 'token_invalid'],
    ['sends a huge body', () => new Response('x'.repeat(70000), { status: 200 }), 'token_invalid'],
  ]
  for (const [name, answer, reason] of cases) {
    const w = world()
    w.launched()
    w.behaviour.wrap = answer
    const result = await w.call()
    assert.deepEqual([result.ok, result.reason], [false, reason], name)
    assert.equal(JSON.stringify(result).includes('SECRET-DETAIL'), false, name)
    assert.equal(JSON.stringify(result).includes('10.0.0.1'), false, name)
    assert.equal(w.client.cacheSize(), 0, `${name}: nothing was cached`)
  }
})

test('a request that never answers is cut off by the timeout', async () => {
  const w = world({ clientOptions: { timeoutMs: 20 } })
  w.launched()
  w.behaviour.wrap = (url, init) => new Promise((resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))))
  const result = await w.call()
  assert.deepEqual([result.ok, result.reason], [false, 'unreachable'])
})

test('after a failure the same request is not repeated until a cooling-off time that doubles', async () => {
  const w = world({ clientOptions: { cooldownSeconds: 30, maxCooldownSeconds: 100 } })
  w.launched()
  w.behaviour.wrap = () => json(503, {})
  assert.equal((await w.call()).reason, 'unreachable')
  assert.equal(w.fetches.length, 1)
  for (let i = 0; i < 20; i += 1) assert.equal((await w.call()).reason, 'cooling_down')
  assert.equal(w.fetches.length, 1, 'no loop against a down LMS')
  w.clock.time += 31 * 1000
  assert.equal((await w.call()).reason, 'unreachable')
  assert.equal(w.fetches.length, 2)
  w.clock.time += 31 * 1000
  assert.equal((await w.call()).reason, 'cooling_down', 'the second wait is 60 seconds')
  w.clock.time += 30 * 1000
  assert.equal((await w.call()).reason, 'unreachable')
  assert.equal(w.fetches.length, 3)
  // A different scope set is not held back by this failure.
  w.behaviour.wrap = null
  assert.equal((await w.call({ service: 'ags', operation: 'lineitems.list' })).ok, true)
  // And success clears it.
  w.clock.time += 101 * 1000
  assert.equal((await w.call()).ok, true)
  assert.equal((await w.call()).cached, true)
})

test('callers that arrive together share one request, and a failure counts once', async () => {
  const w = world()
  w.launched()
  let release
  w.behaviour.wrap = () => new Promise((resolve) => { release = () => resolve(json(503, {})) })
  const all = [w.call(), w.call(), w.call()]
  await new Promise((resolve) => setImmediate(resolve))
  release()
  const results = await Promise.all(all)
  assert.deepEqual(results.map((item) => item.reason), ['unreachable', 'unreachable', 'unreachable'])
  assert.equal(w.fetches.length, 1)
  w.behaviour.wrap = null
  w.clock.time += 31 * 1000
  assert.equal((await w.call()).ok, true, 'one failure means one 30-second wait')
})

test('an assertion the LMS has already seen is refused, and a new one is made for each request', async () => {
  const w = world()
  w.launched()
  assert.equal((await w.call()).ok, true)
  const sent = w.fetches[0].form.client_assertion
  w.clock.time += 3600 * 1000
  w.behaviour.wrap = (url, init) => w.lms.fetch(url, { ...init, body: new URLSearchParams({ ...w.fetches[0].form, client_assertion: sent }) })
  const replayed = await w.call()
  assert.deepEqual([replayed.ok, replayed.reason], [false, 'token_refused'])
  w.behaviour.wrap = null
  w.clock.time += 31 * 1000
  assert.equal((await w.call()).ok, true, 'a fresh assertion is accepted')
})

test('the token is not in the result when it is printed or serialised, nor in the audit trail, and no key appears anywhere', async () => {
  const events = []
  const w = world({ audit: { append: (entry) => events.push(entry) } })
  w.launched()
  const ok = await w.call()
  w.behaviour.wrap = () => json(503, {})
  w.clock.time += 7200 * 1000
  const failed = await w.call()
  assert.equal(ok.ok && !failed.ok, true)
  const token = ok.authorization.replace('Bearer ', '')
  for (const shown of [JSON.stringify(ok), inspect(ok, { depth: 5 }), JSON.stringify(Object.entries(ok)), JSON.stringify(events), JSON.stringify(failed)]) {
    assert.equal(shown.includes(token), false)
    assert.equal(shown.includes('Bearer'), false)
  }
  assert.equal(Object.keys(ok).includes('authorization'), false)
  const assertion = w.fetches[0].form.client_assertion
  assert.equal(JSON.stringify(events).includes(assertion), false)
  assert.equal(JSON.stringify(events).includes(assertion.split('.')[2]), false)
  assert.deepEqual(events.map((entry) => [entry.event.type, entry.event.payload.outcome, entry.event.payload.reason]), [['lti.service_token', 'issued', undefined], ['lti.service_token', 'refused', 'unreachable']])
  const everything = JSON.stringify([...w.storage.data.values(), events, w.fetches.map((item) => item.form)])
  assert.equal(everything.includes('PRIVATE'), false)
  assert.equal(everything.includes('"d"'), false)
})

test('the client needs its parts', () => {
  const w = world()
  for (const missing of ['registrations', 'keys', 'addresses']) {
    assert.throws(() => createLtiServiceClient({ registrations: w.registrations, keys: w.keys, addresses: w.addresses, fetchImpl: globalThis.fetch, [missing]: undefined }), TypeError, missing)
  }
})

// ---- the address store ------------------------------------------------------------------------------------

const REG = { issuer: 'https://lms.northstar.example.edu', clientId: 'c-1', deploymentIds: ['d-1'], authorizationEndpoint: 'https://lms.northstar.example.edu/authorize', tokenEndpoint: 'https://lms-api.northstar.example.edu/token', jwksUri: 'https://lms.northstar.example.edu/jwks', lmsProduct: 'canvas' }

test('an address is kept only if it is https, has no credentials or fragment, and is on a host the registration names', () => {
  const good = ['https://lms.northstar.example.edu/api/courses/1/memberships', 'https://lms-api.northstar.example.edu/api/courses/1/lineitems?type=x']
  for (const url of good) assert.ok(acceptableAddress(url, REG), url)
  const bad = [
    'http://lms.northstar.example.edu/x', 'https://evil.example.com/x', 'https://lms.northstar.example.edu.evil.com/x', 'https://lms.northstar.example.edu:8443/x',
    'https://user:pass@lms.northstar.example.edu/x', 'https://lms.northstar.example.edu/x#frag', 'https://127.0.0.1/x', 'https://localhost/x', 'https://169.254.169.254/latest',
    'https://lms.northstar.example.edu/x y', 'https://lms.northstar.example.edu/x\n', '//lms.northstar.example.edu/x', 'ftp://lms.northstar.example.edu/x', '', 42, null, `https://lms.northstar.example.edu/${'a'.repeat(2100)}`,
  ]
  for (const url of bad) assert.equal(acceptableAddress(url, REG), null, String(url).slice(0, 60))
})

test('addresses from a launch are kept per registration and course, replaced by a later launch, and survive a restart', () => {
  const storage = memory()
  const store = createLtiServiceAddressStore({ storage, now: () => START })
  const offered = {
    contextId: 'course-1', nrps: 'https://lms.northstar.example.edu/api/courses/1/memberships', lineitems: 'https://lms.northstar.example.edu/api/courses/1/lineitems', scopes: [`${AGS}score`, `${AGS}lineitem`, 'https://evil.example.com/scope/everything'],
  }
  assert.deepEqual(store.record(REG, offered), { stored: ['nrps', 'lineitems'], refused: [] })
  const entry = store.get(REG, 'course-1')
  assert.deepEqual(entry.scopes.sort(), [`${AGS}lineitem`, `${AGS}score`], 'only scopes the tool knows')
  assert.equal(store.get({ ...REG, clientId: 'c-2' }, 'course-1'), null)
  assert.equal(store.get(REG, 'course-2'), null)
  assert.equal(store.record(REG, { ...offered, nrps: 'https://lms.northstar.example.edu/api/courses/1/members2' }).stored.includes('nrps'), true)
  assert.equal(store.count(), 1, 'a later launch for the same course replaces the entry')
  assert.equal(createLtiServiceAddressStore({ storage }).get(REG, 'course-1').nrps, 'https://lms.northstar.example.edu/api/courses/1/members2')
  const [kept] = JSON.parse(storage.getItem(LTI_SERVICE_ADDRESSES_KEY))
  assert.deepEqual(Object.keys(kept).sort(), ['clientId', 'contextId', 'issuer', 'lineitems', 'nrps', 'recordedAt', 'scopes'], 'addresses and scope names only; nothing about a person')
})

test('a bad address is left out, a launch with none usable stores nothing, and a bad context stores nothing', () => {
  const store = createLtiServiceAddressStore({ storage: memory() })
  assert.deepEqual(store.record(REG, { contextId: 'c', nrps: 'https://evil.example.com/x', lineitems: 'https://lms.northstar.example.edu/l' }), { stored: ['lineitems'], refused: ['nrps'] })
  assert.deepEqual(store.record(REG, { contextId: 'd', nrps: 'http://lms.northstar.example.edu/x' }), { stored: [], refused: ['nrps'] })
  assert.equal(store.get(REG, 'd'), null)
  for (const contextId of [undefined, '', 42, 'a b', 'x'.repeat(300)]) assert.deepEqual(store.record(REG, { contextId, nrps: 'https://lms.northstar.example.edu/x' }), { stored: [], refused: ['context'] })
  assert.equal(store.count(), 1)
})

test('the store is bounded and an unreadable store stops startup', () => {
  const store = createLtiServiceAddressStore({ storage: memory(), limit: 50 })
  for (let i = 0; i < 55; i += 1) store.record(REG, { contextId: `ctx-${i}`, nrps: 'https://lms.northstar.example.edu/x' })
  assert.equal(store.count(), 50)
  assert.equal(store.get(REG, 'ctx-0'), null)
  assert.ok(store.get(REG, 'ctx-54'))
  assert.throws(() => createLtiServiceAddressStore({ storage: memory({ [LTI_SERVICE_ADDRESSES_KEY]: '{not json' }) }), { code: 'LTI_ADDRESS_STORE_CORRUPT' })
  assert.throws(() => createLtiServiceAddressStore({ storage: memory({ [LTI_SERVICE_ADDRESSES_KEY]: '{}' }) }), { code: 'LTI_ADDRESS_STORE_CORRUPT' })
})

test('a stored address that no longer fits the registration is refused when it is used', async () => {
  const w = world()
  const { registration } = w.launched()
  assert.equal((await w.call()).ok, true)
  // The registration is replaced by one whose hosts no longer include the stored address.
  const moved = { ...registration, issuer: 'https://moved.northstar.example.edu', authorizationEndpoint: 'https://moved.northstar.example.edu/a', tokenEndpoint: 'https://moved.northstar.example.edu/token', jwksUri: 'https://moved.northstar.example.edu/jwks' }
  const entry = w.addresses.get(registration, 'course-101')
  w.storage.setItem(LTI_SERVICE_ADDRESSES_KEY, JSON.stringify([{ ...entry, issuer: moved.issuer }]))
  const registrations = createLtiRegistrationStore({ storage: memory(), now: w.now })
  registrations.add(moved)
  const client = createLtiServiceClient({ registrations, keys: w.keys, addresses: createLtiServiceAddressStore({ storage: w.storage }), fetchImpl: async () => { throw new Error('should not be called') }, now: w.now })
  const result = await client.accessFor({ issuer: moved.issuer, clientId: moved.clientId, contextId: 'course-101', service: 'nrps', operation: 'members.list' })
  assert.deepEqual([result.ok, result.reason], [false, 'address_refused'])
})

test('another key failing in between does not make a failing key start its waits over', async () => {
  const w = world({ clientOptions: { cooldownSeconds: 30, maxCooldownSeconds: 300 } })
  w.launched()
  w.behaviour.wrap = () => json(503, {})
  assert.equal((await w.call()).reason, 'unreachable')
  w.clock.time += 31 * 1000
  assert.equal((await w.call({ service: 'ags', operation: 'lineitems.list' })).reason, 'unreachable')
  assert.equal((await w.call()).reason, 'unreachable')
  w.clock.time += 31 * 1000
  assert.equal((await w.call()).reason, 'cooling_down', 'the second wait for the roster is 60 seconds, not 30')
})
