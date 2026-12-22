import test from 'node:test'
import assert from 'node:assert/strict'
import { createHarness } from './test-harness.js'
import { REGISTRATION_EVENT_TYPES, registrationChangeOf } from './registration-events.js'

// Step 8.23.22: a published change to a hold or an enrollment is also an event, with its actor, cause and version, and no name.
const TERMS = [{ 'Term Code': 'F26', Name: 'Fall 2026', 'Start Date': '2026-08-24', 'End Date': '2026-12-18' }]
const PROGRAMS = [{ program_code: 'CS', title: 'Computer Science' }]
const COURSES = [{ course_code: 'CS101', title: 'Intro', credits: '3', subject: 'CS' }]
const student = (id) => ({ student_id: id, first_name: 'Ana', last_name: 'Ng', email: `${id.toLowerCase()}@college.edu`, program_code: 'CS', term_code: 'F26', status: 'active' })
const hold = (id, status, extra = {}) => ({ student_id: id, hold_code: 'ID-CHECK', hold_type: 'identity', label: 'Identity not verified for Ana Ng', owner: 'Registrar', placed_date: '2026-09-01', blocks_registration: 'yes', status, ...extra })
const enrollment = (id, status) => ({ student_id: id, term_code: 'F26', course_code: 'CS101', section_code: 'A', status })

const load = async (h, entity, rows) => {
  const staged = await h.call('admin-1', 'POST', '/v1/platform/imports', { body: { entity, rows } })
  assert.equal(staged.status, 201, JSON.stringify(staged.body))
  const done = await h.call('steward-1', 'POST', `/v1/platform/imports/${staged.body.import.id}/publish`, { body: { rationale: 'Counts match the registrar file.' } })
  assert.equal(done.status, 200, JSON.stringify(done.body))
}
const world = async () => {
  const h = createHarness()
  assert.equal((await h.call('admin-1', 'PUT', '/v1/platform/workspaces/declaration', { body: { required: false } })).status, 200)
  await load(h, 'terms', TERMS); await load(h, 'programs', PROGRAMS); await load(h, 'courses', COURSES); await load(h, 'students', [student('S1'), student('S2')])
  // The events go to the platform ledger, like the other owner-recorded events; this reads them as written.
  const seen = (_who, type) => h.api.audit.entries().map((entry) => entry.event).filter((event) => event.type === type)
  return { h, seen }
}

test('what a changed row means: a hold placed or removed, a course dropped, and nothing for a row sent again', () => {
  assert.equal(registrationChangeOf('holds', hold('S1', 'active'), undefined).type, REGISTRATION_EVENT_TYPES.holdPlaced)
  assert.equal(registrationChangeOf('holds', hold('S1', 'active'), { status: 'released' }).type, REGISTRATION_EVENT_TYPES.holdPlaced)
  assert.equal(registrationChangeOf('holds', hold('S1', 'active'), { status: 'active' }), null)
  assert.equal(registrationChangeOf('holds', hold('S1', 'released'), { status: 'active' }).type, REGISTRATION_EVENT_TYPES.holdRemoved)
  assert.equal(registrationChangeOf('holds', hold('S1', 'released'), undefined), null, 'a hold never seen active was not removed')
  assert.equal(registrationChangeOf('enrollments', enrollment('S1', 'dropped'), { status: 'enrolled' }).type, REGISTRATION_EVENT_TYPES.courseDropped)
  assert.equal(registrationChangeOf('enrollments', enrollment('S1', 'dropped'), undefined), null)
  assert.equal(registrationChangeOf('enrollments', enrollment('S1', 'dropped'), { status: 'dropped' }), null)
  assert.equal(registrationChangeOf('enrollments', enrollment('S1', 'enrolled'), { status: 'dropped' }), null)
  assert.equal(registrationChangeOf('terms', {}, undefined), null)
})

test('publishing a hold appends placed, then removed, each with its actor, its cause and the version in force, and nothing for a repeat', async () => {
  const { h, seen } = await world()
  await load(h, 'holds', [hold('S1', 'active'), hold('S2', 'released')])
  const placed = seen('registrar-1', REGISTRATION_EVENT_TYPES.holdPlaced)
  assert.equal(placed.length, 1)
  const [event] = placed
  assert.deepEqual(event.actor, { kind: 'person', id: 'steward-1' })
  assert.deepEqual(event.entityRefs, [{ type: 'student', id: 'S1' }, { type: 'hold', id: 'ID-CHECK' }])
  assert.equal(event.policyVersions.length, 1)
  assert.equal(event.policyVersions[0].id, 'dataset.holds'); assert.ok(event.policyVersions[0].version >= 1)
  const published = h.api.audit.entries().map((entry) => entry.event).find((item) => item.id === event.causedBy.eventId)
  assert.equal(published?.type, 'import.published', 'the cause is the publication that made it a fact')
  await load(h, 'holds', [hold('S1', 'active')])
  assert.equal(seen('registrar-1', REGISTRATION_EVENT_TYPES.holdPlaced).length, 1, 'a row sent again records nothing')
  await load(h, 'holds', [hold('S1', 'released', { released_date: '2026-10-01' })])
  assert.equal(seen('registrar-1', REGISTRATION_EVENT_TYPES.holdRemoved).length, 1)
})

test('a course dropped is its own event, only for an enrollment that stood', async () => {
  const { h, seen } = await world()
  await load(h, 'sections', [{ term_code: 'F26', course_code: 'CS101', section_code: 'A' }])
  await load(h, 'enrollments', [enrollment('S1', 'enrolled'), enrollment('S2', 'dropped')])
  assert.equal(seen('registrar-1', REGISTRATION_EVENT_TYPES.courseDropped).length, 0)
  await load(h, 'enrollments', [enrollment('S1', 'dropped')])
  const [dropped] = seen('registrar-1', REGISTRATION_EVENT_TYPES.courseDropped)
  assert.deepEqual(dropped.payload, { termCode: 'F26', courseCode: 'CS101', sectionCode: 'A', workspaceId: 'records', importId: dropped.payload.importId, cause: 'import_published' })
  assert.deepEqual(dropped.entityRefs, [{ type: 'student', id: 'S1' }, { type: 'section', id: 'F26-CS101-A' }])
})

test('no event carries a name, a label, an owner or a note', async () => {
  const { h } = await world()
  await load(h, 'holds', [hold('S1', 'active')])
  const events = h.api.audit.entries().map((entry) => entry.event).filter((event) => event.type.startsWith('registration.'))
  assert.equal(events.length, 1)
  assert.doesNotMatch(JSON.stringify(events), /Ana|Ng\b|Identity not verified|Registrar|college\.edu/)
  assert.deepEqual(Object.keys(events[0].payload).sort(), ['blocksRegistration', 'cause', 'holdCode', 'holdType', 'importId', 'workspaceId'])
})

test('read access is unchanged: the ledger shows an administrator and an auditor only a stub, and a student or the registrar cannot read the ledger feed', async () => {
  const { h, seen } = await world()
  await load(h, 'holds', [hold('S1', 'active')])
  assert.equal(seen('x', REGISTRATION_EVENT_TYPES.holdPlaced)[0].payload.workspaceId, 'records', 'the events belong to the protected records workspace')
  for (const who of ['admin-1', 'auditor-1']) {
    const feed = await h.call(who, 'GET', '/v1/platform/audit', { query: { limit: 500 } })
    const entry = feed.body.entries.find((item) => item.event.type === REGISTRATION_EVENT_TYPES.holdPlaced)
    assert.equal(entry.restricted, true, who)
    assert.deepEqual(Object.keys(entry.event).sort(), ['at', 'id', 'type'], who)
    assert.doesNotMatch(JSON.stringify(feed.body), /ID-CHECK|"S1"/, who)
  }
  for (const who of ['student-1', 'student-2', 'registrar-1', 'advisor-1', 'service-1']) assert.equal((await h.call(who, 'GET', '/v1/platform/audit')).status, 403, who)
})

// Step 8.23.23: a grade amended after it was recorded.
const grade = (id, value) => ({ student_id: id, term_code: 'F26', course_code: 'CS101', credits: '3', grade: value })

test('a grade amended is an event that says it happened and who amended it, and never carries either grade', async () => {
  const { h, seen } = await world()
  await load(h, 'grades', [grade('S1', 'B+'), grade('S2', 'A-')])
  assert.equal(seen('x', 'records.grade_amended').length, 0, 'a first recording is not an amendment')
  await load(h, 'grades', [grade('S1', 'B+')])
  assert.equal(seen('x', 'records.grade_amended').length, 0, 'a row sent again is not an amendment')
  await load(h, 'grades', [grade('S1', 'A')])
  const [event] = seen('x', 'records.grade_amended')
  assert.deepEqual(event.actor, { kind: 'person', id: 'steward-1' })
  assert.deepEqual(event.entityRefs, [{ type: 'student', id: 'S1' }, { type: 'course', id: 'F26-CS101' }])
  assert.equal(event.policyVersions[0].id, 'dataset.grades')
  assert.deepEqual(event.payload, { termCode: 'F26', courseCode: 'CS101', affectedStudents: 1, workspaceId: 'records', importId: event.payload.importId, cause: 'import_published' })
  assert.doesNotMatch(JSON.stringify(event), /B\+|"A"|A-|Ana|college\.edu/)
  const feed = await h.call('auditor-1', 'GET', '/v1/platform/audit', { query: { limit: 500 } })
  const entry = feed.body.entries.find((item) => item.event.type === 'records.grade_amended')
  assert.equal(entry.restricted, true)
  assert.deepEqual(Object.keys(entry.event).sort(), ['at', 'id', 'type'])
})

// Step 8.23.29: a section cancelled by a department, with the count of students enrolled in it and no student named.
const SECTION = (code, status) => ({ term_code: 'F26', course_code: 'CS101', section_code: code, ...(status === undefined ? {} : { status }) })

test('what a changed section means: cancelled after it was published, not a section sent cancelled, active or with no status', () => {
  const stood = (status) => ({ status })
  assert.equal(registrationChangeOf('sections', SECTION('A', 'cancelled'), stood(undefined), { enrolled: () => 7 }).payload.affectedStudents, 7)
  assert.equal(registrationChangeOf('sections', SECTION('A', 'Cancelled'), stood('active')).type, REGISTRATION_EVENT_TYPES.sectionCancelled)
  assert.equal(registrationChangeOf('sections', SECTION('A', 'cancelled'), undefined), null, 'never seen running')
  assert.equal(registrationChangeOf('sections', SECTION('A', 'cancelled'), stood('cancelled')), null, 'a repeat')
  assert.equal(registrationChangeOf('sections', SECTION('A', 'active'), stood('cancelled')), null)
  assert.equal(registrationChangeOf('sections', SECTION('A'), stood('active')), null)
})

test('a file with no status column still loads and every section is active; cancelling one appends an event with the section codes and the enrolled count and no student', async () => {
  const { h, seen } = await world()
  await load(h, 'sections', [SECTION('A'), SECTION('B')])
  await load(h, 'enrollments', [enrollment('S1', 'enrolled'), enrollment('S2', 'dropped')])
  assert.equal(seen('x', REGISTRATION_EVENT_TYPES.sectionCancelled).length, 0)
  await load(h, 'sections', [SECTION('A', 'cancelled'), SECTION('B', 'active')])
  const [event, ...more] = seen('x', REGISTRATION_EVENT_TYPES.sectionCancelled)
  assert.equal(more.length, 0)
  assert.deepEqual(event.actor, { kind: 'person', id: 'steward-1' })
  assert.deepEqual(event.entityRefs, [{ type: 'section', id: 'F26-CS101-A' }])
  assert.deepEqual(event.payload, { termCode: 'F26', courseCode: 'CS101', sectionCode: 'A', affectedStudents: 1, workspaceId: 'records', importId: event.payload.importId, cause: 'import_published' })
  assert.doesNotMatch(JSON.stringify(event), /"S1"|"S2"|Ana/)
  await load(h, 'sections', [SECTION('A', 'cancelled')])
  assert.equal(seen('x', REGISTRATION_EVENT_TYPES.sectionCancelled).length, 1, 'a repeat records nothing')
})

test('read access is unchanged for the cancelled event: an administrator and an auditor see a stub, and no other role reads the ledger feed', async () => {
  const { h } = await world()
  await load(h, 'sections', [SECTION('A')]); await load(h, 'sections', [SECTION('A', 'cancelled')])
  for (const who of ['admin-1', 'auditor-1']) {
    const entry = (await h.call(who, 'GET', '/v1/platform/audit', { query: { limit: 500 } })).body.entries.find((item) => item.event.type === REGISTRATION_EVENT_TYPES.sectionCancelled)
    assert.equal(entry.restricted, true, who)
    assert.deepEqual(Object.keys(entry.event).sort(), ['at', 'id', 'type'], who)
  }
  for (const who of ['student-1', 'registrar-1', 'advisor-1', 'service-1']) assert.equal((await h.call(who, 'GET', '/v1/platform/audit')).status, 403, who)
})

const TRANSFER = (id, tid, status, extra = {}) => ({ student_id: id, transfer_id: tid, institution: 'Northern State College', credits: '12', status, received_date: '2026-12-01', ...extra })

const assertTransferPrivacy = event => {
  assert.deepEqual(event.entityRefs, [{ type: 'student', id: 'S1' }])
  assert.equal(typeof event.payload.importId, 'string')
  assert.ok(event.payload.importId.length > 0)
  // Credits are excluded by the exact payload shape, not by scanning digits in an allowed identifier.
  assert.deepEqual(event.payload, { awaitingCredits: 2, workspaceId: 'records', importId: event.payload.importId, cause: 'import_published' })
  assert.doesNotMatch(JSON.stringify({ refs: event.entityRefs, payload: event.payload }), /Northern|CS101|Ana/)
}

test('transfer privacy permits captured import UUIDs containing 12 but rejects leaked credit and identifying fields', () => {
  const event = importId => ({ entityRefs: [{ type: 'student', id: 'S1' }], payload: { awaitingCredits: 2, workspaceId: 'records', importId, cause: 'import_published' } })
  for (const id of ['f3fb5e0c-df12-462c-928e-86d09e56c8db', 'a540932a-a37e-4f9b-b770-044b84f12fa4']) assertTransferPrivacy(event(id))
  for (const [field, value] of [['credits', 12], ['credits', '12'], ['institution', 'Northern State College'], ['courseCode', 'CS101'], ['studentName', 'Ana Ng']]) {
    const leaked = event('f3fb5e0c-df12-462c-928e-86d09e56c8db')
    leaked.payload[field] = value
    assert.throws(() => assertTransferPrivacy(leaked), { name: 'AssertionError' }, `${field} must still be rejected`)
  }
})

test('what a transfer row means: awaiting evaluation now and not before, and nothing for evaluated, declined or a row that stood', () => {
  const type = REGISTRATION_EVENT_TYPES.transferArrived
  const of = (row, held) => registrationChangeOf('transfer_credits', row, held, { awaiting: () => 2 })
  assert.equal(of(TRANSFER('S1', 'T1', 'awaiting'), undefined).type, type)
  assert.deepEqual(of(TRANSFER('S1', 'T1', 'awaiting'), undefined).payload, { awaitingCredits: 2 })
  assert.equal(of(TRANSFER('S1', 'T1', 'awaiting'), { status: 'evaluated' }).type, type)
  assert.equal(of(TRANSFER('S1', 'T1', 'awaiting'), { status: 'awaiting' }), null)
  assert.equal(of(TRANSFER('S1', 'T1', 'evaluated'), undefined), null)
  assert.equal(of(TRANSFER('S1', 'T1', 'declined'), { status: 'awaiting' }), null)
})

test('a transfer transcript arriving appends one event with the count awaiting for the student and no institution, course or credit value; a repeat records nothing', async () => {
  const { h, seen } = await world()
  assert.equal(seen('x', REGISTRATION_EVENT_TYPES.transferArrived).length, 0, 'a college with no transfer credits file records nothing')
  await load(h, 'transfer_credits', [TRANSFER('S1', 'T1', 'awaiting'), TRANSFER('S1', 'T2', 'awaiting'), TRANSFER('S2', 'T3', 'evaluated')])
  const events = seen('x', REGISTRATION_EVENT_TYPES.transferArrived)
  assert.equal(events.length, 2)
  for (const event of events) {
    assert.deepEqual(event.actor, { kind: 'person', id: 'steward-1' })
    assertTransferPrivacy(event)
  }
  await load(h, 'transfer_credits', [TRANSFER('S1', 'T1', 'awaiting'), TRANSFER('S1', 'T2', 'evaluated')])
  assert.equal(seen('x', REGISTRATION_EVENT_TYPES.transferArrived).length, 2, 'a repeat and an evaluation record nothing')
})

test('read access is unchanged for the transfer event: an administrator and an auditor see a stub, and no other role reads the ledger feed', async () => {
  const { h } = await world()
  await load(h, 'transfer_credits', [TRANSFER('S1', 'T1', 'awaiting')])
  for (const who of ['admin-1', 'auditor-1']) {
    const entry = (await h.call(who, 'GET', '/v1/platform/audit', { query: { limit: 500 } })).body.entries.find((item) => item.event.type === REGISTRATION_EVENT_TYPES.transferArrived)
    assert.equal(entry.restricted, true, who)
    assert.deepEqual(Object.keys(entry.event).sort(), ['at', 'id', 'type'], who)
  }
  for (const who of ['student-1', 'registrar-1', 'advisor-1', 'service-1']) assert.equal((await h.call(who, 'GET', '/v1/platform/audit')).status, 403, who)
})

const REQ = (code, extra = {}) => ({ program_code: 'CS', requirement_code: code, kind: 'core', credits_needed: '12', courses_needed: '4', ...extra })

test('what a requirement row means: a published requirement that is now different, and nothing for a first load, a row sent again or no held row', () => {
  const of = (row, held) => registrationChangeOf('program_requirements', row, held, { inProgram: () => 40 })
  const held = { kind: 'core', credits_needed: '12', courses_needed: '4' }
  assert.equal(of(REQ('R1'), undefined), null)
  assert.equal(of(REQ('R1'), held), null)
  assert.equal(of(REQ('R1', { credits_needed: '15' }), held).type, REGISTRATION_EVENT_TYPES.requirementChanged)
  assert.equal(of(REQ('R1', { kind: 'major' }), held).type, REGISTRATION_EVENT_TYPES.requirementChanged)
  assert.deepEqual(of(REQ('R1', { courses_needed: '5' }), held).payload, { programCode: 'CS', affectedStudents: 40 })
})

test('a requirement changing appends one event with the program code and the count of its students and no name; a first load and a repeat record nothing', async () => {
  const { h, seen } = await world()
  await load(h, 'program_requirements', [REQ('R1'), REQ('R2', { kind: 'elective' })])
  assert.equal(seen('x', REGISTRATION_EVENT_TYPES.requirementChanged).length, 0, 'a first load records nothing')
  await load(h, 'program_requirements', [REQ('R1', { credits_needed: '15' }), REQ('R2', { kind: 'elective' })])
  const [event, ...more] = seen('x', REGISTRATION_EVENT_TYPES.requirementChanged)
  assert.equal(more.length, 0)
  assert.deepEqual(event.actor, { kind: 'person', id: 'steward-1' })
  assert.deepEqual(event.entityRefs, [{ type: 'program', id: 'CS' }])
  assert.deepEqual(event.payload, { programCode: 'CS', affectedStudents: 2, workspaceId: 'records', importId: event.payload.importId, cause: 'import_published' })
  assert.doesNotMatch(JSON.stringify({ refs: event.entityRefs, payload: event.payload }), /"S1"|"S2"|Ana|Computer Science/)
  await load(h, 'program_requirements', [REQ('R1', { credits_needed: '15' })])
  assert.equal(seen('x', REGISTRATION_EVENT_TYPES.requirementChanged).length, 1, 'a repeat records nothing')
})

test('read access is unchanged for the requirement event: an administrator and an auditor see a stub, and no other role reads the ledger feed', async () => {
  const { h } = await world()
  await load(h, 'program_requirements', [REQ('R1')]); await load(h, 'program_requirements', [REQ('R1', { courses_needed: '6' })])
  for (const who of ['admin-1', 'auditor-1']) {
    const entry = (await h.call(who, 'GET', '/v1/platform/audit', { query: { limit: 500 } })).body.entries.find((item) => item.event.type === REGISTRATION_EVENT_TYPES.requirementChanged)
    assert.equal(entry.restricted, true, who)
    assert.deepEqual(Object.keys(entry.event).sort(), ['at', 'id', 'type'], who)
  }
  for (const who of ['student-1', 'registrar-1', 'advisor-1', 'service-1']) assert.equal((await h.call(who, 'GET', '/v1/platform/audit')).status, 403, who)
})
