import test from 'node:test'
import assert from 'node:assert/strict'
import { createHarness } from './test-harness.js'
import { ATTENTION_WINDOW_DAYS, NOT_EVALUATED, attentionOf } from './registrar-attention.js'

// Step 8.23.24: the registrar's attention items from the recorded events.
const NOW = Date.parse('2026-12-21T12:00:00Z')
const ev = (type, student, at, extra = {}, refs = []) => ({ type, entityRefs: [{ type: 'student', id: student }, ...refs], at, policyVersions: [{ id: 'dataset.holds', version: 2 }], payload: extra })
const hold = (student, at, code = 'ID', blocks = true) => ev('registration.hold_placed', student, at, { blocksRegistration: blocks }, [{ type: 'hold', id: code }])
const removed = (student, at, code = 'ID') => ev('registration.hold_removed', student, at, {}, [{ type: 'hold', id: code }])

test('a hold that blocks registration and was not removed is High, counted by student, with the version the event carried', () => {
  const out = attentionOf([hold('S1', '2026-12-01T00:00:00Z'), hold('S2', '2026-12-02T00:00:00Z'), hold('S3', '2026-12-03T00:00:00Z'), removed('S2', '2026-12-04T00:00:00Z'), hold('S4', '2026-12-05T00:00:00Z', 'FEE', false)], { now: NOW })
  assert.deepEqual(out.items, [{ id: 'holds', event: 'registration.hold_placed', rank: 'high', count: 2, latestAt: '2026-12-03T00:00:00Z', policy: { id: 'dataset.holds', version: 2 }, evaluation: 'record-and-monitor' }])
  assert.equal(JSON.stringify(out).includes('S1'), false, 'no student is named')
  assert.deepEqual(attentionOf([hold('S1', '2026-12-01T00:00:00Z'), removed('S1', '2026-12-02T00:00:00Z'), hold('S1', '2026-12-03T00:00:00Z')], { now: NOW }).items[0].count, 1, 'placed again after removal is active again')
})

test('courses dropped and grades amended are Upcoming and counted only inside the window', () => {
  const day = (n) => new Date(NOW - n * 86400000).toISOString()
  const out = attentionOf([ev('registration.course_dropped', 'S1', day(2)), ev('registration.course_dropped', 'S2', day(40)), ev('records.grade_amended', 'S1', day(1)), ev('records.grade_amended', 'S3', day(3))], { now: NOW })
  assert.deepEqual(out.items.map((item) => [item.id, item.rank, item.count]), [['dropped', 'upcoming', 1], ['grades', 'upcoming', 2]])
  assert.equal(out.windowDays, ATTENTION_WINDOW_DAYS)
})

test('with no events the list is empty and the read still says which families it did not evaluate and which step adds them', () => {
  const out = attentionOf([], { now: NOW })
  assert.deepEqual(out.items, [])
  assert.deepEqual(out.notEvaluated.map((item) => [item.id, item.step, item.reason]), NOT_EVALUATED.map((item) => [item.id, item.step, 'no_event_source']))
})

const TERMS = [{ 'Term Code': 'F26', Name: 'Fall 2026', 'Start Date': '2026-08-24', 'End Date': '2026-12-18' }]
const load = async (h, entity, rows) => {
  const staged = await h.call('admin-1', 'POST', '/v1/platform/imports', { body: { entity, rows } })
  assert.equal(staged.status, 201, JSON.stringify(staged.body))
  assert.equal((await h.call('steward-1', 'POST', `/v1/platform/imports/${staged.body.import.id}/publish`, { body: { rationale: 'Counts match the registrar file.' } })).status, 200)
}

test('the route serves the registrar only, from the events a published import recorded, and audits counts without naming anyone', async () => {
  const h = createHarness()
  await load(h, 'terms', TERMS); await load(h, 'programs', [{ program_code: 'CS', title: 'CS' }])
  await load(h, 'students', ['S1', 'S2'].map((id) => ({ student_id: id, first_name: 'Ana', last_name: 'Ng', email: `${id}@college.edu`, program_code: 'CS', term_code: 'F26', status: 'active' })))
  const hold = (id) => ({ student_id: id, hold_code: 'ID-CHECK', hold_type: 'identity', label: 'Identity not verified for Ana Ng', blocks_registration: 'yes', status: 'active' })
  await load(h, 'holds', [hold('S1'), hold('S2')])
  for (const who of ['student-1', 'advisor-1', 'admin-1', 'auditor-1', 'service-1']) assert.equal((await h.call(who, 'GET', '/v1/platform/registrar/attention')).status, 403, who)
  assert.equal((await h.call(null, 'GET', '/v1/platform/registrar/attention')).status, 401)
  const got = await h.call('registrar-1', 'GET', '/v1/platform/registrar/attention')
  assert.equal(got.status, 200)
  assert.deepEqual(got.body.items.map((item) => [item.id, item.rank, item.count]), [['holds', 'high', 2]])
  assert.equal(got.body.items[0].policy.id, 'dataset.holds')
  assert.doesNotMatch(JSON.stringify(got.body), /S1|S2|Ana|ID-CHECK|college\.edu/)
  const read = h.api.audit.entries().map((entry) => entry.event).filter((event) => event.type === 'platform.registrar_attention_read')
  assert.equal(read.length, 1); assert.deepEqual(read[0].payload, { items: 1 })
})

// Step 8.23.27: no event family is resolved automatically; each decision is a row in AUTOMATIC_RESOLUTION and changing one is a deliberate change.
import { ATTENTION_FAMILIES, AUTOMATIC_RESOLUTION } from './registrar-attention.js'

test('no event family is allowed automatic resolution, every family has a decision, and every item reads record-and-monitor', () => {
  assert.deepEqual(Object.keys(AUTOMATIC_RESOLUTION).sort(), ATTENTION_FAMILIES.map((family) => family.id).sort(), 'every family has its own decision')
  assert.deepEqual(Object.values(AUTOMATIC_RESOLUTION), [false, false, false, false, false, false, false])
  assert.equal(Object.isFrozen(AUTOMATIC_RESOLUTION), true)
  const day = (n) => new Date(NOW - n * 86400000).toISOString()
  const out = attentionOf([hold('S1', day(1)), ev('registration.course_dropped', 'S1', day(1)), ev('records.grade_amended', 'S1', day(1)), { type: 'integration.failed', entityRefs: [], at: day(1), payload: { system: 'dining' } }, { type: 'registration.section_cancelled', entityRefs: [], at: day(1), payload: { affectedStudents: 12 } }, { type: 'records.transfer_transcript_arrived', entityRefs: [{ type: 'student', id: 'S1' }], at: day(1), payload: { awaitingCredits: 2 } }, { type: 'academics.requirement_changed', entityRefs: [{ type: 'program', id: 'CS' }], at: day(1), payload: { programCode: 'CS', affectedStudents: 40 } }], { now: NOW })
  assert.equal(out.items.length, 7)
  for (const item of out.items) assert.equal(item.evaluation, 'record-and-monitor', item.id)
  assert.equal(JSON.stringify(out).includes('automatic'), false)
})

test('a section cancelled in the window is an Upcoming item with the sections and the students it touches, and no longer not evaluated', () => {
  const day = (n) => new Date(NOW - n * 86400000).toISOString()
  const out = attentionOf([{ type: 'registration.section_cancelled', entityRefs: [], at: day(2), policyVersions: [{ id: 'dataset.sections', version: 3 }], payload: { affectedStudents: 12 } }, { type: 'registration.section_cancelled', entityRefs: [], at: day(1), policyVersions: [{ id: 'dataset.sections', version: 3 }], payload: { affectedStudents: 5 } }], { now: NOW })
  assert.deepEqual(out.items.map((item) => [item.id, item.rank, item.count, item.affectedStudents, item.policy]), [['cancelled', 'upcoming', 2, 17, { id: 'dataset.sections', version: 3 }]])
  assert.equal(out.notEvaluated.some((item) => item.id === 'section-cancelled'), false)
})

test('a transfer transcript arrived in the window is an Upcoming item and no longer not evaluated; nothing is left not evaluated', () => {
  const day = (n) => new Date(NOW - n * 86400000).toISOString()
  const out = attentionOf([{ type: 'records.transfer_transcript_arrived', entityRefs: [{ type: 'student', id: 'S1' }], at: day(2), policyVersions: [{ id: 'dataset.transfer_credits', version: 2 }], payload: { awaitingCredits: 2 } }, { type: 'records.transfer_transcript_arrived', entityRefs: [{ type: 'student', id: 'S2' }], at: day(40), payload: { awaitingCredits: 1 } }], { now: NOW })
  assert.deepEqual(out.items.map((item) => [item.id, item.rank, item.count, item.policy]), [['transcripts', 'upcoming', 1, { id: 'dataset.transfer_credits', version: 2 }]])
  assert.deepEqual(out.notEvaluated.map((item) => [item.id, item.step]), [])
  assert.equal(JSON.stringify(out.items).includes('S1'), false, 'the item names no student')
})

test('a requirement changed in the window is an Upcoming item that names no student or program', () => {
  const day = (n) => new Date(NOW - n * 86400000).toISOString()
  const out = attentionOf([{ type: 'academics.requirement_changed', entityRefs: [{ type: 'program', id: 'CS' }], at: day(3), policyVersions: [{ id: 'dataset.program_requirements', version: 4 }], payload: { programCode: 'CS', affectedStudents: 40 } }], { now: NOW })
  assert.deepEqual(out.items.map((item) => [item.id, item.rank, item.count, item.policy]), [['requirements', 'upcoming', 1, { id: 'dataset.program_requirements', version: 4 }]])
  assert.deepEqual(out.notEvaluated, [])
})
