import test from 'node:test'
import assert from 'node:assert/strict'
import { ACTORS, createHarness, TEST_POLICIES } from './test-harness.js'
import { FRONT_DOOR_POLICIES } from '../../../src/contracts/front-door-policies.js'
import { ACADEMIC_POLICIES } from '../../../src/contracts/academic-policies.js'

// Step 8.1.10: an independent access matrix for the three contextual journeys (admissions application status, enrollment offer, named
// program). The expectations are written here from the recorded decisions (8.9.2, 8.9.3, 8.9.7, 8.9.8, 8.21.3-8.21.6), not read back from
// what the server did, and the identities and policies are the harness's own and are never changed to fit a result. Owner answers are
// stubbed: this file tests who is let in and what is refused. The 7.4.3 matrix covers every unit for own, peer, no-reach, with-reach and proxy.

const DAY = 24 * 60 * 60 * 1000
const REASON = 'Checking the file for this person'
const STATUS = { id: 'highered.admissions.application-status', path: '/v1/admissions/application-status', marker: 'status-data' }
const OFFER = { id: 'highered.enrollment.offer', path: '/v1/enrollment/offer', marker: 'offer-data' }
const PROGRAM = { id: 'highered.programs.program-details', path: '/v1/programs/program-details', marker: 'program-data' }
const policies = [TEST_POLICIES[0], ...FRONT_DOOR_POLICIES, ...ACADEMIC_POLICIES]
const handlers = { readHandlers: {
  [STATUS.id]: ({ subject }) => ({ found: true, about: subject, marker: STATUS.marker }),
  [OFFER.id]: ({ subject }) => ({ found: true, about: subject, marker: OFFER.marker }),
  [PROGRAM.id]: ({ query }) => ({ found: true, majorName: query.major ?? null, marker: PROGRAM.marker }),
} }
const harness = (options = {}) => createHarness({ seedPolicies: policies, apiOptions: handlers, ...options })
const read = (h, who, unit, query = {}) => h.call(who, 'GET', unit.path, { query })
const named = (subject) => ({ subject, accessReason: REASON })
const allowed = async (response) => { assert.equal(response.status, 200, JSON.stringify(response.body)) }
const refused = async (response, unit) => {
  assert.ok([400, 403].includes(response.status), `expected a refusal, got ${response.status}`)
  assert.ok(!JSON.stringify(response.body).includes(unit.marker), 'a refusal carries no record data')
}

test('self and peer: a person reads their own status and offer, and a peer is refused with no data', async () => {
  const h = harness()
  for (const unit of [STATUS, OFFER]) {
    await allowed(await read(h, 'student-1', unit))
    await refused(await read(h, 'student-1', unit, named('student-2')), unit)
    await refused(await read(h, 'student-2', unit, named('student-1')), unit)
  }
})

test('assigned and unassigned: an advisor reads an assigned student\'s offer with a reason and is refused for any other student, with an audit entry', async () => {
  const h = harness()
  await allowed(await read(h, 'advisor-1', OFFER, named('student-1')))
  assert.equal((await read(h, 'advisor-1', OFFER, { subject: 'student-1' })).status, 400, 'the reason is required')
  const before = h.api.audit.entries().length
  await refused(await read(h, 'advisor-1', OFFER, named('S-not-assigned')), OFFER)
  assert.ok(h.api.audit.entries().length > before, 'the refused read is audited')
  const none = createHarness({ seedPolicies: policies, apiOptions: handlers, assignments: [] })
  await refused(await read(none, 'advisor-1', OFFER, named('student-1')), OFFER)
})

test('director and reader: a director reads a permitted offer, a reader is refused even in the shared admissions presentation, and a registrar reads a status with a reason', async () => {
  const h = harness()
  await allowed(await read(h, 'director-1', OFFER, named('student-1')))
  await refused(await read(h, 'reader-1', OFFER, named('student-1')), OFFER)
  await refused(await read(h, 'reader-1', OFFER), OFFER)
  await allowed(await read(h, 'registrar-1', STATUS, named('student-1')))
  assert.equal((await read(h, 'registrar-1', STATUS, { subject: 'student-1' })).status, 400, 'a registrar needs a reason')
})

test('mixed roles: holding a student role and a reader role adds no authority the reader did not have', async (t) => {
  ACTORS.push({ id: 'mixed-1', roles: ['student', 'admissions-reader'] })
  t.after(() => { ACTORS.pop() })
  const h = harness()
  await allowed(await read(h, 'mixed-1', OFFER))
  await refused(await read(h, 'mixed-1', OFFER, named('student-1')), OFFER)
  await refused(await read(h, 'mixed-1', OFFER, named('student-2')), OFFER)
})

test('missing and revoked policy: nothing is let through, and a policy revoked afterwards stops every one of these reads', async () => {
  const missing = createHarness({ accessPolicy: false, seedPolicies: policies, apiOptions: handlers })
  for (const [who, unit, query] of [['student-1', STATUS, {}], ['student-1', OFFER, {}], ['registrar-1', STATUS, named('student-1')], ['director-1', OFFER, named('student-1')], ['advisor-1', OFFER, named('student-1')], ['student-1', PROGRAM, { major: 'Theatre Arts, BA' }]]) {
    const response = await read(missing, who, unit, query)
    assert.equal(response.status, 403, `${who} ${unit.id}`)
    assert.ok(!JSON.stringify(response.body).includes(unit.marker))
  }
  const h = harness()
  await allowed(await read(h, 'director-1', OFFER, named('student-1')))
  const published = (await h.call('admin-1', 'GET', '/v1/platform/access-policy')).body.published
  const version = published.at(-1).policy.version
  assert.equal((await h.call('admin-1', 'POST', '/v1/platform/access-policy/revoke', { body: { version, rationale: 'Withdraw this published grant to prove the reads stop.' } })).status, 200)
  for (const [who, unit, query] of [['student-1', STATUS, {}], ['director-1', OFFER, named('student-1')], ['registrar-1', STATUS, named('student-1')], ['student-1', PROGRAM, { major: 'Theatre Arts, BA' }]]) {
    const response = await read(h, who, unit, query)
    assert.equal(response.status, 403, `${who} ${unit.id}`)
    assert.ok(!JSON.stringify(response.body).includes(unit.marker))
  }
})

for (const unit of [STATUS, OFFER]) {
  test(`proxy grants for ${unit.id}: absent, then covered, then expired, then withdrawn, with no data once refused`, async () => {
    const h = harness()
    const proxyRead = () => read(h, 'proxy-1', unit, { subject: 'student-1' })
    await refused(await proxyRead(), unit)
    const sign = () => h.call('student-1', 'POST', '/v1/platform/authorizations', { body: {
      proxyId: 'proxy-1', recipient: { name: 'Dana Parent', relationship: 'parent' }, purpose: 'Helping with college paperwork', records: [unit.id],
      expiresAt: new Date(h.clock.time + 10 * DAY).toISOString(), signature: { typedName: 'Sam Student', agree: true } } })
    const made = await sign()
    assert.equal(made.status, 201, JSON.stringify(made.body))
    await allowed(await proxyRead())
    await refused(await read(h, 'proxy-1', unit, { subject: 'student-2' }), unit)
    h.advance(11 * DAY); h.renewTokens()
    await refused(await proxyRead(), unit)
    assert.equal(h.api.audit.query({ type: 'access.denied' }).at(-1).event.payload.code, 'EXPIRED')
    const second = await sign()
    await allowed(await proxyRead())
    assert.equal((await h.call('student-1', 'POST', `/v1/platform/authorizations/${second.body.authorization.id}/withdraw`, { body: {} })).status, 200)
    await refused(await proxyRead(), unit)
    assert.equal(h.api.proposals.list().length, 0, 'no proposal came from any of these reads')
  })
}

test('program: the four roles read one definition; reader and unauthenticated callers are refused; no one reads a program as a peer student', async () => {
  const h = harness()
  for (const who of ['student-1', 'advisor-1', 'registrar-1']) await allowed(await read(h, who, PROGRAM, { major: 'Theatre Arts, BA' }))
  await refused(await read(h, 'reader-1', PROGRAM, { major: 'Theatre Arts, BA' }), PROGRAM)
  assert.equal((await read(h, null, PROGRAM, { major: 'Theatre Arts, BA' })).status, 401)
  await refused(await read(h, 'student-1', PROGRAM, { major: 'Theatre Arts, BA', ...named('student-2') }), PROGRAM)
  assert.equal(h.api.proposals.list().length, 0)
})
