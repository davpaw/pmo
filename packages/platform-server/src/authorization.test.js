import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createHarness } from './test-harness.js'

const TRANSCRIPT = { id: 'highered.records.transcript', path: '/v1/records/transcript' }
const ATTENDANCE = { id: 'highered.records.attendance', path: '/v1/records/attendance' }
const BALANCE = { id: 'highered.finances.account-balance', path: '/v1/finances/account-balance' }
const DAY = 24 * 60 * 60 * 1000

const harness = () => createHarness({
  apiOptions: {
    readHandlers: {
      [TRANSCRIPT.id]: ({ subject, actor }) => ({ about: subject, readBy: actor.id }),
      [ATTENDANCE.id]: ({ subject }) => ({ about: subject }),
      [BALANCE.id]: ({ subject }) => ({ about: subject }),
      'highered.student-health.immunization': () => ({ secret: true }),
    },
  },
})

const grant = (h, overrides = {}) => h.call('student-1', 'POST', '/v1/platform/authorizations', {
  body: {
    proxyId: 'proxy-1',
    recipient: { name: 'Dana Parent', relationship: 'parent' },
    purpose: 'Help me check my transcript and balance',
    records: [TRANSCRIPT.id, BALANCE.id],
    expiresAt: new Date(Date.parse('2026-10-18T12:00:00.000Z') + 30 * DAY).toISOString(),
    signature: { typedName: 'Sam Student', agree: true },
    ...overrides,
  },
})

const read = (h, who, unit, subject = 'student-1') => h.call(who, 'GET', unit.path, { query: { subject } })

test('an authorization names the recipient, purpose, records and expiry, and carries the student signature', async () => {
  const h = harness()
  const made = await grant(h)
  assert.equal(made.status, 201)
  const auth = made.body.authorization
  assert.equal(auth.studentId, 'student-1')
  assert.equal(auth.proxyId, 'proxy-1')
  assert.deepEqual(auth.recipient, { name: 'Dana Parent', relationship: 'parent' })
  assert.equal(auth.purpose, 'Help me check my transcript and balance')
  assert.deepEqual(auth.records, [BALANCE.id, TRANSCRIPT.id])
  assert.equal(auth.expiresAt, '2026-11-17T12:00:00.000Z')
  assert.equal(auth.status, 'active')
  assert.equal(auth.signature.signedBy, 'student-1')
  assert.equal(auth.signature.typedName, 'Sam Student')
  assert.match(auth.signature.statement, /Dana Parent/)
  assert.match(auth.signature.statementHash, /^[0-9a-f]{64}$/)

  const mine = await h.call('student-1', 'GET', '/v1/platform/authorizations')
  assert.equal(mine.body.given.length, 1)
  // The proxy sees what they may read, not the signed statement.
  const theirs = await h.call('proxy-1', 'GET', '/v1/platform/authorizations')
  assert.equal(theirs.body.received.length, 1)
  assert.equal(theirs.body.received[0].signature, undefined)
  assert.equal(theirs.body.given.length, 0)
})

test('an authorization is refused without a signature, a recipient, a purpose, a future expiry or a coverable record', async () => {
  const h = harness()
  const refused = async (overrides, code) => {
    const response = await grant(h, overrides)
    assert.equal(response.status, 400, JSON.stringify(overrides))
    if (code) assert.equal(response.body.error.code, code)
  }
  await refused({ signature: { typedName: 'Sam Student' } }, 'SIGNATURE_REQUIRED')
  await refused({ signature: { agree: true } })
  await refused({ signature: undefined }, 'SIGNATURE_REQUIRED')
  await refused({ recipient: { name: 'Dana' } })
  await refused({ recipient: { relationship: 'parent' } })
  await refused({ purpose: 'x' })
  await refused({ records: [] })
  await refused({ records: ['highered.nothing.here'] }, 'RECORDS_NOT_COVERABLE')
  await refused({ records: ['highered.student-health.immunization'] }, 'RECORDS_NOT_COVERABLE')
  await refused({ records: ['highered.records.disclosure'] }, 'RECORDS_NOT_COVERABLE')
  await refused({ expiresAt: '2026-10-01T00:00:00.000Z' })
  await refused({ expiresAt: 'soon' })
  await refused({ expiresAt: new Date(Date.parse('2026-10-18T12:00:00.000Z') + 400 * DAY).toISOString() })
  await refused({ proxyId: 'student-1' })
  await refused({ proxyId: '' })
  assert.equal((await h.call('student-1', 'GET', '/v1/platform/authorizations')).body.given.length, 0)
})

test('only a student signs, and always for themselves', async () => {
  const h = harness()
  assert.equal((await h.call('proxy-1', 'POST', '/v1/platform/authorizations', { body: { studentId: 'student-1' } })).status, 403)
  assert.equal((await h.call('advisor-1', 'POST', '/v1/platform/authorizations', { body: {} })).status, 403)
  // A body cannot name whose records are being shared: the signer is the session.
  const made = await grant(h, { studentId: 'student-2', subject: 'student-2', signedBy: 'student-2' })
  assert.equal(made.body.authorization.studentId, 'student-1')
  assert.equal((await read(h, 'proxy-1', TRANSCRIPT, 'student-2')).status, 403)
})

test('a proxy reads what is covered, as the student, and each read is audited and shown to the student', async () => {
  const h = harness()
  const { body: { authorization } } = await grant(h)
  const response = await read(h, 'proxy-1', TRANSCRIPT)
  assert.equal(response.status, 200)
  assert.deepEqual(response.body.data, { about: 'student-1', readBy: 'proxy-1' })
  assert.equal((await read(h, 'proxy-1', BALANCE)).status, 200)

  const logged = h.api.audit.query({ type: 'access.proxy' })
  assert.equal(logged.length, 2)
  assert.equal(logged[0].event.actor.id, 'proxy-1')
  assert.deepEqual(logged[0].event.entityRefs, [{ type: 'person', id: 'student-1' }])
  assert.deepEqual(logged[0].event.payload, { byPersonId: 'proxy-1', workUnitId: TRANSCRIPT.id, mode: 'read', authorizationId: authorization.id })

  const log = (await h.call('student-1', 'GET', '/v1/platform/access-log')).body.accesses
  assert.deepEqual(log.map((item) => [item.byActorId, item.workUnitId, item.via, item.authorizationId, item.reason]), [
    ['proxy-1', TRANSCRIPT.id, 'proxy', authorization.id, 'Help me check my transcript and balance'],
    ['proxy-1', BALANCE.id, 'proxy', authorization.id, 'Help me check my transcript and balance'],
  ])
  assert.deepEqual((await h.call('student-2', 'GET', '/v1/platform/access-log')).body.accesses, [])
})

test('a proxy is refused what is not covered, another student, health records, and any change', async () => {
  const h = harness()
  await grant(h)
  const refusal = await read(h, 'proxy-1', ATTENDANCE)
  assert.equal(refusal.status, 403)
  assert.equal(refusal.body.error.code, 'PROXY_NOT_AUTHORIZED')
  assert.equal((await read(h, 'proxy-1', TRANSCRIPT, 'student-2')).status, 403)
  // Another proxy has no authorization from this student.
  assert.equal((await read(h, 'proxy-2', TRANSCRIPT)).status, 403)
  // Health is outside a proxy's scopes altogether.
  assert.equal((await h.call('proxy-1', 'GET', '/v1/student-health/immunization', { query: { subject: 'student-1' } })).status, 403)
  // A proxy proposes nothing, for the student or for themselves.
  const plan = await h.call('proxy-1', 'POST', '/v1/academics/academic-plan', { body: { subject: 'student-1', goal: 'Change the plan' } })
  assert.equal(plan.status, 403)
  assert.equal(h.api.proposals.list().length, 0)
  assert.equal(h.api.audit.query({ type: 'access.proxy' }).length, 0)
  // Denials are recorded against the proxy, with the reason kept for the reviewer.
  const denied = h.api.audit.query({ type: 'access.denied' })
  assert.ok(denied.every((item) => ['proxy-1', 'proxy-2'].includes(item.event.actor.id)))
  assert.ok(denied.some((item) => item.event.payload.code === 'NOT_COVERED'))
  assert.ok(denied.some((item) => item.event.payload.code === 'NO_AUTHORIZATION'))
  // The refusal does not tell the proxy whether the student exists or why.
  assert.equal((await read(h, 'proxy-1', TRANSCRIPT, 'nobody-at-all')).body.error.code, 'PROXY_NOT_AUTHORIZED')
})

test('access ends when the authorization expires, on the next read', async () => {
  const h = harness()
  await grant(h)
  assert.equal((await read(h, 'proxy-1', TRANSCRIPT)).status, 200)
  h.advance(29 * DAY)
  h.renewTokens()
  assert.equal((await read(h, 'proxy-1', TRANSCRIPT)).status, 200)
  h.advance(2 * DAY)
  h.renewTokens()
  assert.equal((await read(h, 'proxy-1', TRANSCRIPT)).status, 403)
  assert.equal((await h.call('student-1', 'GET', '/v1/platform/authorizations')).body.given[0].status, 'expired')
  assert.equal(h.api.audit.query({ type: 'access.denied' }).at(-1).event.payload.code, 'EXPIRED')
})

test('only the student who signed can withdraw, and access ends at once and stays ended after a restart', async () => {
  const h = harness()
  const { body: { authorization } } = await grant(h)
  const withdraw = (who) => h.call(who, 'POST', `/v1/platform/authorizations/${authorization.id}/withdraw`, { body: {} })
  assert.equal((await withdraw('student-2')).status, 404)
  assert.equal((await withdraw('proxy-1')).status, 403)
  assert.equal((await read(h, 'proxy-1', TRANSCRIPT)).status, 200)

  const done = await withdraw('student-1')
  assert.equal(done.status, 200)
  assert.equal(done.body.authorization.status, 'withdrawn')
  assert.equal((await read(h, 'proxy-1', TRANSCRIPT)).status, 403)
  assert.equal(h.api.audit.query({ type: 'access.denied' }).at(-1).event.payload.code, 'WITHDRAWN')
  assert.equal((await withdraw('student-1')).status, 200)

  h.restart()
  assert.equal((await read(h, 'proxy-1', TRANSCRIPT)).status, 403)
  assert.equal((await h.call('student-1', 'GET', '/v1/platform/authorizations')).body.given[0].status, 'withdrawn')
})

test('an authorization survives a restart, and the ledger holds ids and codes but no purpose or name', async () => {
  const h = harness()
  const { body: { authorization } } = await grant(h)
  h.restart()
  assert.equal((await read(h, 'proxy-1', TRANSCRIPT)).status, 200)
  const granted = h.api.audit.query({ type: 'consent.authorization_granted' })
  assert.equal(granted.length, 1)
  assert.equal(granted[0].event.actor.id, 'student-1')
  assert.deepEqual(granted[0].event.payload, { authorizationId: authorization.id, proxyId: 'proxy-1', workUnitIds: authorization.records, expiresAt: authorization.expiresAt })
  const ledger = fs.readFileSync(path.join(h.dir, 'ledger', 'audit-v1.json'), 'utf8')
  assert.equal(ledger.includes('Dana Parent'), false)
  assert.equal(ledger.includes('Sam Student'), false)
  assert.equal(ledger.includes('transcript and balance'), false)
})

test('a platform actor cannot report the reserved authorization or proxy-access event types', async () => {
  const h = harness()
  for (const type of ['consent.authorization_granted', 'access.proxy']) {
    const response = await h.call('service-1', 'POST', '/v1/platform/events', { body: { type, entityRefs: [], payload: {} } })
    assert.equal(response.status, 400, type)
    assert.equal(response.body.error.code, 'EVENT_TYPE_RESERVED')
  }
})

test('an authorization store that cannot be read stops startup rather than forgetting a withdrawal', async () => {
  const h = harness()
  await grant(h)
  fs.writeFileSync(path.join(h.dir, 'records', 'authorizations-v1.json'), '{not json')
  assert.throws(() => h.restart(), /unreadable/i)
})

test('a student has a bounded number of active authorizations', async () => {
  const h = harness()
  for (let index = 0; index < 20; index += 1) assert.equal((await grant(h, { proxyId: `proxy-${index + 10}` })).status, 201)
  const over = await grant(h, { proxyId: 'proxy-99' })
  assert.equal(over.status, 409)
  assert.equal(over.body.error.code, 'AUTHORIZATION_LIMIT')
})
