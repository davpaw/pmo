import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { SERVICES_POLICIES } from '../../../src/contracts/services-policies.js'
import { createEvent } from '../../../src/contracts/event.js'
import { createHarness, TEST_POLICIES } from './test-harness.js'

const SECRET_RATIONALE = 'Student described a panic disorder and asked for an absence note.'
const SECRET_REASON = 'Checking the immunization record after the panic disorder disclosure'
const STUDENT = 'S1000001'
const NOTE = '/v1/student-health/accommodation-note'
const HEALTH_UNIT = 'highered.student-health.accommodation-note'

const world = () => createHarness({
  seedPolicies: [TEST_POLICIES[0], ...SERVICES_POLICIES],
  apiOptions: { readHandlers: { 'highered.student-health.immunization': () => ({ items: [] }) } },
})

/** A student asks for an absence note, health staff read the student's record and approve it, with personal text in both. */
const healthCase = async () => {
  const h = world()
  for (const subject of ['student-1', STUDENT]) h.api.consent.set(subject, ['student-health:agent'])
  const made = await h.call('student-1', 'POST', NOTE, { body: { summary: 'I need an absence note.' } })
  assert.equal(made.status, 202)
  const read = await h.call('health-1', 'GET', '/v1/student-health/immunization', { query: { subject: STUDENT, accessReason: SECRET_REASON } })
  assert.equal(read.status, 200)
  const approved = await h.call('health-1', 'POST', `/v1/platform/proposals/${made.body.proposal.id}/approve`, { body: { rationale: SECRET_RATIONALE } })
  assert.equal(approved.body.proposal.status, 'approved')
  return { h, id: made.body.proposal.id }
}

const refOf = (h, type, key) => h.api.audit.query({ type })[0].event.payload[key]

test('audit entries carry references and hashes, not the personal text', async () => {
  const { h } = await healthCase()
  const everything = JSON.stringify(h.api.audit.entries())
  assert.equal(everything.includes('panic'), false, 'no rationale or access reason in the ledger')
  const approval = h.api.audit.query({ type: 'proposal.approval_recorded' })[0].event.payload
  assert.deepEqual(Object.keys(approval).sort(), ['rationaleHash', 'rationaleRef', 'status'])
  const access = h.api.audit.query({ type: 'access.cross_subject' })[0].event.payload
  assert.ok(access.reasonRef && access.reasonHash)
  assert.equal(access.reason, undefined)
  assert.equal(h.api.freeText.read(approval.rationaleRef), SECRET_RATIONALE)
  assert.equal(h.api.freeText.verify(access.reasonRef, access.reasonHash).status, 'verified')
  assert.equal(h.api.audit.verify().valid, true)
})

test('the person whose record was opened can read why, and an outsider cannot', async () => {
  const { h, id } = await healthCase()
  const ref = refOf(h, 'proposal.approval_recorded', 'rationaleRef')
  const owner = await h.call('student-1', 'GET', `/v1/platform/free-text/${ref}`)
  assert.equal(owner.status, 200)
  assert.equal(owner.body.entry.text, SECRET_RATIONALE)
  assert.equal(owner.body.entry.status, 'kept')
  for (const who of ['student-2', 'advisor-1', 'auditor-1', 'admin-1']) assert.equal((await h.call(who, 'GET', `/v1/platform/free-text/${ref}`)).status, 404, `${who} must not learn it exists`)
  assert.equal((await h.call('health-1', 'GET', `/v1/platform/free-text/${ref}`)).body.entry.text, SECRET_RATIONALE)
  assert.equal(h.api.proposals.get(id).approvals[0].rationaleRef, ref)
})

test('redacting free text removes it everywhere and leaves the audit chain verifying', async () => {
  const { h, id } = await healthCase()
  const ref = refOf(h, 'proposal.approval_recorded', 'rationaleRef')
  const reasonRef = refOf(h, 'access.cross_subject', 'reasonRef')
  const before = JSON.stringify(h.api.audit.entries())

  assert.equal((await h.call('student-1', 'POST', `/v1/platform/free-text/${ref}/redact`, { body: { reason: 'amendment' } })).status, 403, 'the person cannot redact their own audit trail')
  assert.equal((await h.call('admin-1', 'POST', `/v1/platform/free-text/${ref}/redact`, { body: { reason: 'because I said so' } })).status, 400)
  assert.equal((await h.call('admin-1', 'POST', '/v1/platform/free-text/ft-unknown/redact', { body: { reason: 'erasure' } })).status, 404)
  const done = await h.call('admin-1', 'POST', `/v1/platform/free-text/${ref}/redact`, { body: { reason: 'amendment' } })
  assert.equal(done.status, 200)
  assert.equal(done.body.entry.status, 'redacted')
  assert.equal((await h.call('registrar-1', 'POST', `/v1/platform/free-text/${reasonRef}/redact`, { body: { reason: 'erasure' } })).status, 200)

  // the chain: earlier entries are byte-for-byte unchanged, and it verifies from end to end
  assert.equal(JSON.stringify(h.api.audit.entries().slice(0, JSON.parse(before).length)), before)
  assert.equal((await h.call('auditor-1', 'GET', '/v1/platform/audit/verify')).body.valid, true)
  const tombstoneEntry = h.api.audit.query({ type: 'platform.free_text_redacted' })
  assert.equal(tombstoneEntry.length, 2)
  assert.deepEqual(Object.keys(tombstoneEntry[0].event.payload).sort(), ['freeTextRef', 'hash', 'kind', 'reasonCode'])
  assert.equal(tombstoneEntry[0].event.actor.id, 'admin-1')

  // the text is gone from the store, the proposal record, the answers and the file on disk
  assert.equal(h.api.freeText.read(ref), '[redacted]')
  assert.equal(h.api.proposals.get(id).approvals[0].rationale, '[redacted]')
  assert.equal((await h.call('student-1', 'GET', `/v1/platform/free-text/${ref}`)).body.entry.text, '[redacted]')
  assert.equal((await h.call('student-1', 'GET', `/v1/platform/proposals/${id}`)).body.proposal.approvals[0].rationale, '[redacted]')
  const restarted = h.restart()
  assert.equal(restarted.freeText.read(ref), '[redacted]')
  for (const file of ['free-text-v1.json', 'proposals-v1.json']) assert.equal(fs.readFileSync(path.join(h.dir, 'records', file), 'utf8').includes('panic'), false, file)
  assert.equal(restarted.audit.verify().valid, true)
  // redacting again changes nothing and does not add to the ledger
  assert.equal((await h.call('admin-1', 'POST', `/v1/platform/free-text/${ref}/redact`, { body: { reason: 'erasure' } })).status, 200)
  assert.equal(h.api.audit.query({ type: 'platform.free_text_redacted' }).length, 2)
})

test('an auditor or administrator reading the feeds sees no content from a protected workspace', async () => {
  const { h } = await healthCase()
  const posted = await h.call('service-1', 'POST', '/v1/platform/events', { body: { type: 'student_health.visit_logged', workspace: 'student-health', entityRefs: [{ type: 'person', id: STUDENT }], payload: { workUnitId: HEALTH_UNIT, term: 'F26' } } })
  assert.equal(posted.status, 201)
  await h.call('service-1', 'POST', '/v1/platform/events', { body: { type: 'enrollment.confirmed', workspace: 'enrollment', entityRefs: [{ type: 'student', id: 'student-1' }], payload: { term: 'F26' } } })

  for (const who of ['auditor-1', 'admin-1']) {
    const feed = await h.call(who, 'GET', '/v1/platform/audit', { query: { limit: 500 } })
    const hidden = feed.body.entries.filter((entry) => entry.restricted)
    assert.ok(hidden.length >= 5, who)
    for (const entry of hidden) {
      assert.deepEqual(Object.keys(entry.event).sort(), ['at', 'id', 'type'], who)
      assert.match(entry.hash, /^[0-9a-f]{64}$/)
    }
    assert.ok(hidden.some((entry) => entry.event.type === 'consent.granted'))
    assert.ok(hidden.some((entry) => entry.event.type === 'access.cross_subject'))
    assert.ok(hidden.some((entry) => entry.event.type === 'proposal.approval_recorded'))
    assert.equal(feed.body.protectedCounts['student-health'], hidden.length, who)
    const shown = JSON.stringify(feed.body.entries.filter((entry) => !entry.restricted))
    assert.equal(shown.includes(HEALTH_UNIT), false, who)
    assert.equal(shown.includes(STUDENT), false, who)

    // An event about the student in the protected workspace is not returned at all: it is counted, not described.
    const events = await h.call(who, 'GET', '/v1/platform/events')
    assert.equal(events.body.events.length, 1)
    assert.equal(events.body.events.some((event) => event.restricted), false)
    assert.equal(events.body.withheld, 1)
    assert.equal(events.body.events[0].payload.term, 'F26')
    assert.equal(JSON.stringify(events.body).includes(STUDENT), false, who)
  }
  // the chain a reader sees as stubs still verifies on the server
  assert.equal((await h.call('auditor-1', 'GET', '/v1/platform/audit/verify')).body.valid, true)
  // the workspace's own role does not get the audit feed by holding that role: the feed is for auditors and administrators
  assert.equal((await h.call('health-1', 'GET', '/v1/platform/audit')).status, 403)
})

test('entries written before the free-text store have their text left out of the feeds', async () => {
  const h = world()
  h.api.audit.append({ event: createEvent({
    // not a proposal ref: an entry naming a proposal the store no longer holds (for example after disposal) is stubbed for every protected workspace
    type: 'proposal.approval_recorded', entityRefs: [{ type: 'person', id: 'student-2' }], actor: { kind: 'person', id: 'adv-1' },
    at: '2026-10-01T00:00:00.000Z', payload: { status: 'awaiting_approval', rationale: 'Legacy rationale with a name in it' },
  }) })
  h.api.audit.append({ event: createEvent({
    type: 'access.cross_subject', entityRefs: [{ type: 'person', id: 'student-2' }], actor: { kind: 'person', id: 'advisor-1' },
    at: '2026-10-01T00:00:00.000Z', payload: { byPersonId: 'advisor-1', workUnitId: 'highered.academics.academic-plan', reason: 'Legacy reason text here' },
  }) })
  const feed = (await h.call('auditor-1', 'GET', '/v1/platform/audit')).body.entries
  assert.equal(JSON.stringify(feed).includes('Legacy'), false)
  const legacy = feed.find((entry) => entry.event.type === 'proposal.approval_recorded')
  assert.equal(legacy.projected, true)
  assert.equal(legacy.event.textWithheld, true)
  assert.equal(legacy.event.payload.status, 'awaiting_approval')
  // the person's own access log still shows an old reason, since it is theirs to read
  assert.equal((await h.call('student-2', 'GET', '/v1/platform/access-log')).body.accesses[0].reason, 'Legacy reason text here')
  assert.equal(h.api.audit.verify().valid, true)
})

test('an audit reader can check an unprotected entry still matches its hash without seeing the text', async () => {
  const h = world()
  for (const subject of ['student-1', STUDENT]) h.api.consent.set(subject, ['student-health:agent'])
  const made = await h.call('dept-admin-1', 'POST', '/v1/people/role-request', { body: { summary: 'Add advisor access for a new hire.' } })
  const approved = await h.call('admin-1', 'POST', `/v1/platform/proposals/${made.body.proposal.id}/approve`, { body: { rationale: 'Confirmed with the department chair.' } })
  assert.equal(approved.status, 200)
  const ref = refOf(h, 'proposal.approval_recorded', 'rationaleRef')
  const seen = await h.call('auditor-1', 'GET', `/v1/platform/free-text/${ref}`)
  assert.equal(seen.status, 200)
  assert.equal(seen.body.entry.integrity, 'verified')
  assert.equal(seen.body.entry.text, undefined)
  assert.equal(seen.body.entry.owner, undefined)
  assert.equal((await h.call('student-1', 'GET', `/v1/platform/free-text/${ref}`)).status, 404)
})

test('a posted event payload with free text or nested data is refused, naming fields and never values', async () => {
  const h = world()
  const post = (payload, entityRefs = [], type = 'enrollment.confirmed') => h.call('service-1', 'POST', '/v1/platform/events', { body: { type, workspace: 'enrollment', entityRefs, payload } })
  assert.equal((await post({ term: 'F26', studentId: 'S1000001', creditCount: 12, confirmedAt: '2026-10-18T12:00:00.000Z', flagCodes: ['A', 'B'] })).status, 201)

  const prose = await post({ note: 'Student told us about a panic disorder' })
  assert.equal(prose.status, 400)
  assert.equal(prose.body.error.code, 'EVENT_PAYLOAD_REJECTED')
  assert.deepEqual(prose.body.error.details.fields, ['note'])
  assert.equal(JSON.stringify(prose.body).includes('panic'), false)
  const spaced = await post({ status: 'in review by a nurse' })
  assert.equal(spaced.status, 400)
  assert.deepEqual(spaced.body.error.details.fields, ['status'])
  assert.equal(JSON.stringify(spaced.body).includes('nurse'), false)
  for (const payload of [{ nested: { a: 1 } }, { studentIds: [{ a: 1 }] }, 'text', ['x'], { message: 'x' }, { reason: 'x' }, { rationale: 'x' }, { outcome: 'x' }, { comment: 'x' }]) {
    assert.equal((await post(payload)).status, 400, JSON.stringify(payload))
  }
  assert.equal((await post({ cohortCode: 'x'.repeat(500) })).status, 400)
  assert.equal(h.api.eventStore.all({ actor: { id: 'auditor-1', roles: ['auditor'] } }).length, 1, 'only the valid event was written')

  // an entity ref carries a type and an id and nothing else
  assert.equal((await post({}, [{ type: 'student', id: 'S1', note: 'prose' }])).status, 201)
  assert.deepEqual(h.api.eventStore.all({ actor: { id: 'auditor-1', roles: ['auditor'] } }).at(-1).entityRefs, [{ type: 'student', id: 'S1' }])
  assert.equal((await post({}, [{ type: 'student', id: 'a name with spaces' }])).status, 400)
  assert.equal((await post({}, 'student-1')).status, 400)
})

test('an unreadable free-text store stops startup instead of starting empty', async () => {
  const { h } = await healthCase()
  fs.writeFileSync(path.join(h.dir, 'records', 'free-text-v1.json'), '{truncated')
  assert.throws(() => h.restart(), /unreadable/i)
})
