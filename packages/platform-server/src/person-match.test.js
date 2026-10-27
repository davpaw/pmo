import { credentialHash, withAuthContext } from './auth-context.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { comparableEmail, createPersonMatcher } from './person-match.js'
import { ACTORS, createHarness } from './test-harness.js'

const TERMS = [{ term_code: 'F26', name: 'Fall 2026', start_date: '2026-08-24', end_date: '2026-12-18' }]
const PROGRAMS = [{ program_code: 'CS', title: 'Computer Science' }]
const student = (id, email) => ({ student_id: id, first_name: 'Ana', last_name: 'Ng', email, program_code: 'CS', term_code: 'F26', status: 'active' })
const staff = (id, email) => ({ staff_id: id, name: 'Sam Advisor', email, role: 'advisor' })

/** A provider: the bearer "idp:<name>" is a person the provider signed in, with an opaque subject and the email it verified (or none). */
const PEOPLE = {}
let current
const provider = {
  authenticate: (headers) => {
    // Development tokens still work beside the provider, as in the server.
    const bearer = /^Bearer (\S+)$/.exec(String(headers.authorization || ''))?.[1]
    const dev = ACTORS.find((actor) => current?.tokens[actor.id] === bearer)
    if (dev) return withAuthContext({ id: dev.id, kind: 'person', roles: [...dev.roles] }, { key: credentialHash('bearer', bearer), kind: 'test-token', issuedAt: null, expiresAt: null })
    const match = /^Bearer idp:(\S+)$/.exec(String(headers.authorization || ''))
    const person = match && PEOPLE[match[1]]
    return person ? withAuthContext({ id: person.sub, kind: 'person', roles: person.roles ?? ['student'], provider: { subject: person.sub, email: person.email ?? null } }, { key: credentialHash('bearer', bearer), kind: 'test-oidc', issuedAt: null, expiresAt: null }) : null
  },
}
const world = () => {
  const h = createHarness({ apiOptions: { authenticator: provider, readHandlers: { 'highered.identity.credential-status': ({ subject }) => ({ found: true, subject }) } } })
  current = h
  const load = (entity, rows) => {
    const batch = h.api.imports.stage({ actor: { id: 'admin-1' }, entity, rows })
    h.api.imports.publish(batch.id, { actor: { id: 'steward-1' }, rationale: 'Counts match the file.' })
  }
  load('terms', TERMS)
  load('programs', PROGRAMS)
  return { h, load }
}
const me = async (h, who) => (await h.call(`idp:${who}`, 'GET', '/v1/identity/credential-status')).body.data?.subject
const actorId = async (h, who) => (await h.call(`idp:${who}`, 'GET', '/v1/platform/state')).body.actorId

test('only a plain, whole address is compared', () => {
  assert.equal(comparableEmail('Ana@College.EDU'), 'ana@college.edu')
  for (const bad of [' ana@college.edu', 'ana@college.edu ', 'ana@@college.edu', 'ana@college', 'ana college@x.edu', 'ａna@college.edu', 'ana@college.edu\n', '', null, 7, '@college.edu', 'ana@']) assert.equal(comparableEmail(bad), null, JSON.stringify(bad))
})

test('a signed-in person is the one record their verified email names, and the ledger keeps the provider’s subject', async () => {
  const { h, load } = world()
  load('students', [student('S1', 'ana@college.edu'), student('S2', 'bo@college.edu')])
  PEOPLE.ana = { sub: '110000000000000000001', email: 'ANA@College.edu' }
  assert.equal(await me(h, 'ana'), 'S1', 'the record id is the person id for "my" reads, whatever the case')
  await me(h, 'ana')
  const matched = h.api.audit.query({ type: 'platform.person_matched' })
  assert.equal(matched.length, 1, 'recorded once, not on every request')
  assert.equal(matched[0].event.actor.id, '110000000000000000001')
  assert.deepEqual(matched[0].event.entityRefs, [{ type: 'person', id: 'S1' }])
  assert.deepEqual(matched[0].event.payload, { kind: 'student', via: 'verified-email' })
  assert.doesNotMatch(JSON.stringify(h.api.audit.entries()), /ana@college|ANA@/i, 'the email is never in the ledger')
})

test('staff are matched by their staff record, and a person on no list has no record', async () => {
  const { h, load } = world()
  load('staff', [staff('E1', 'sam@college.edu')])
  PEOPLE.sam = { sub: 'sam-sub', email: 'sam@college.edu', roles: ['advisor'] }
  PEOPLE.nobody = { sub: 'nobody-sub', email: 'nobody@college.edu' }
  assert.equal(await actorId(h, 'sam'), 'E1')
  assert.equal(await actorId(h, 'nobody'), 'unmatched:nobody-sub')
  const unmatched = h.api.audit.query({ type: 'platform.person_unmatched' })
  assert.deepEqual(unmatched[0].event.payload, { reason: 'no_record', records: 0 })
})

test('no email trick reaches another person’s record, and a signed-in stranger cannot read it by naming it', async () => {
  const { h, load } = world()
  load('students', [student('S1', 'ana@college.edu')])
  const tricks = ['ana+x@college.edu', ' ana@college.edu', 'ana@college.edu ', 'ana@college.edu.evil.example', 'ana@co11ege.edu', 'ana@college.edu\n', 'ａna@college.edu', 'a.na@college.edu', 'ana@college.edu@evil.example', 'ana@COLLEGE.edu.']
  for (const [index, email] of tricks.entries()) {
    PEOPLE[`t${index}`] = { sub: `trick-${index}`, email }
    assert.equal(await me(h, `t${index}`), `unmatched:trick-${index}`, JSON.stringify(email))
  }
  PEOPLE.unverified = { sub: 'unverified-sub', email: null }
  assert.equal(await me(h, 'unverified'), 'unmatched:unverified-sub')
  const named = await h.call('idp:t0', 'GET', '/v1/identity/credential-status', { query: { subject: 'S1' } })
  assert.equal(named.status, 403)
  PEOPLE.spoof = { sub: 'S1', email: null }
  assert.equal(await me(h, 'spoof'), 'unmatched:S1', 'a subject that looks like a record id is still no one’s record')
})

test('two records with one email match nobody, and the steward is told by id', async () => {
  const { h, load } = world()
  load('students', [student('S1', 'same@college.edu'), student('S2', 'Same@college.edu'), student('S3', 'solo@college.edu')])
  load('staff', [staff('E1', 'solo@college.edu')])
  PEOPLE.same = { sub: 'same-sub', email: 'same@college.edu' }
  PEOPLE.solo = { sub: 'solo-sub', email: 'solo@college.edu' }
  assert.equal(await actorId(h, 'same'), 'unmatched:same-sub')
  assert.equal(await actorId(h, 'solo'), 'unmatched:solo-sub', 'a student record and a staff record with one address is ambiguous too')
  assert.deepEqual(h.api.audit.query({ type: 'platform.person_unmatched' }).map((entry) => entry.event.payload), [{ reason: 'ambiguous', records: 2 }, { reason: 'ambiguous', records: 2 }])
  const report = (await h.call('steward-1', 'GET', '/v1/platform/imports/reconciliation')).body
  assert.equal(report.identity.ambiguousEmails.total, 2)
  assert.deepEqual(report.identity.ambiguousEmails.groups.map((group) => group.records.map((item) => `${item.kind}:${item.id}`).sort()), [['student:S1', 'student:S2'], ['staff:E1', 'student:S3']])
  assert.doesNotMatch(JSON.stringify(report), /@college/, 'ids, never addresses')
})

test('a record whose email changes stops matching the old address at once, and the new one matches', async () => {
  const { h, load } = world()
  load('students', [student('S1', 'ana@college.edu')])
  PEOPLE.old = { sub: 'old-sub', email: 'ana@college.edu' }
  PEOPLE.fresh = { sub: 'new-sub', email: 'ana.ng@college.edu' }
  assert.equal(await me(h, 'old'), 'S1')
  load('students', [student('S1', 'ana.ng@college.edu')])
  assert.equal(await me(h, 'old'), 'unmatched:old-sub')
  assert.equal(await me(h, 'fresh'), 'S1')
  assert.equal(h.api.audit.query({ type: 'platform.person_unmatched' }).length, 1, 'the change of outcome is recorded')
})

test('a development token already names a person and is not matched', async () => {
  const h = createHarness()
  assert.equal((await h.call('student-1', 'GET', '/v1/platform/state')).body.actorId, 'student-1')
  assert.equal(h.api.audit.query({ type: 'platform.person_matched' }).length + h.api.audit.query({ type: 'platform.person_unmatched' }).length, 0)
})

test('the matcher lists only addresses carried twice, and caps the list', () => {
  const rows = Array.from({ length: 30 }, (_, i) => [{ student_id: `A${i}`, email: `d${i}@x.edu` }, { student_id: `B${i}`, email: `D${i}@x.edu` }]).flat()
  const matcher = createPersonMatcher({ getImports: () => ({ datasetRows: (e) => (e === 'students' ? rows : []), datasetVersion: () => '1' }) })
  const listed = matcher.ambiguous()
  assert.deepEqual([listed.total, listed.groups.length, listed.truncated], [30, 20, true])
  assert.deepEqual(matcher.match('d1@x.edu'), { status: 'ambiguous', count: 2 })
})
