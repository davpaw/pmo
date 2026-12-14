import test from 'node:test'
import assert from 'node:assert/strict'
import { createHarness } from './test-harness.js'
import { createEducatorReadHandlers, rosterOfClass } from './educator-classes.js'

// Step 8.81.8: grades are held on the server with their source, behind the instructor and lock checks.
const server = () => createHarness({ apiOptions: { readHandlers: createEducatorReadHandlers() } })
const CLASS = 'bio-201-p2'
const first = () => rosterOfClass('educator-1', CLASS).roster[0].id
const put = (h, who, classId, entries) => h.call(who, 'PUT', `/v1/platform/educator/grades/${classId}`, { body: { entries } })
const read = (h, who, classId) => h.call(who, 'GET', '/v1/records/class-grades', { query: { classId } })

test('confirmed grades are stored with their source and read back with the derived summary', async () => {
  const h = server()
  const saved = await put(h, 'educator-1', CLASS, [{ studentId: first(), grade: 'A-', comment: 'Strong lab', confirmed: true }])
  assert.equal(saved.status, 200)
  assert.equal(saved.body.data?.source ?? saved.body.source, 'educator')
  const got = (await read(h, 'educator-1', CLASS)).body.data
  assert.equal(got.lock, 'open')
  assert.equal(got.summary.graded, 1)
  const row = got.grades.find((item) => item.studentId === first())
  assert.equal(row.grade, 'A-')
  assert.equal(row.source, 'educator')
})

test('another instructor cannot read or write the class, and it answers like no class', async () => {
  const h = server()
  const denied = await put(h, 'educator-2', CLASS, [{ studentId: first(), grade: 'A', confirmed: true }])
  assert.equal(denied.status, 403)
  assert.equal(denied.body.error.code, 'NOT_YOUR_CLASS')
  const other = await read(h, 'educator-2', CLASS), missing = await read(h, 'educator-2', 'no-such-class')
  assert.equal(other.body.data.found, false)
  assert.deepEqual(other.body.data, missing.body.data)
})

test('an unconfirmed row, an unknown student and an invalid grade are refused and nothing is saved', async () => {
  const h = server()
  const cases = [
    [[{ studentId: first(), grade: 'A', confirmed: false }], 'NOT_CONFIRMED'],
    [[{ studentId: first(), grade: 'A' }], 'NOT_CONFIRMED'],
    [[{ studentId: 'S-999999', grade: 'A', confirmed: true }], 'STUDENT_NOT_IN_CLASS'],
    [[{ studentId: first(), grade: 'Z', confirmed: true }], 'GRADE_INVALID'],
    [[{ studentId: first(), grade: 'A', comment: 'x'.repeat(201), confirmed: true }], 'GRADE_INVALID'],
  ]
  for (const [entries, code] of cases) {
    const refused = await put(h, 'educator-1', CLASS, entries)
    assert.equal(refused.status, 400, code)
    assert.equal(refused.body.error.code, code)
  }
  assert.equal((await read(h, 'educator-1', CLASS)).body.data.summary.graded, 0)
})

test('a student or another role cannot write grades', async () => {
  const h = server()
  for (const who of ['student-1', 'advisor-1', 'registrar-1']) assert.equal((await put(h, who, CLASS, [{ studentId: first(), grade: 'A', confirmed: true }])).status, 403, who)
})

test('a class waiting for the registrar, or final, refuses a write; a decided unlock reopens it', async () => {
  const h = server()
  assert.equal((await put(h, 'educator-1', CLASS, [{ studentId: first(), grade: 'B', confirmed: true }])).status, 200)
  const filed = await h.call('educator-1', 'POST', '/v1/records/grade-finalization', { body: { summary: 'Finalize Biology 201.', payload: { classId: CLASS } } })
  assert.equal(filed.status, 202)
  assert.equal((await read(h, 'educator-1', CLASS)).body.data.lock, 'pending-finalize')
  const locked = await put(h, 'educator-1', CLASS, [{ studentId: first(), grade: 'A', confirmed: true }])
  assert.equal(locked.status, 409)
  assert.equal(locked.body.error.code, 'CLASS_LOCKED')
  const approved = await h.call('registrar-1', 'POST', `/v1/platform/proposals/${filed.body.proposal.id}/approve`, { body: { rationale: 'Grades reviewed.' } })
  assert.equal(approved.status, 200, JSON.stringify(approved.body))
  assert.equal((await read(h, 'educator-1', CLASS)).body.data.lock, 'final')
  assert.equal((await put(h, 'educator-1', CLASS, [{ studentId: first(), grade: 'A', confirmed: true }])).status, 409)
})

test('every write and every refusal reaches the audit trail', async () => {
  const h = server()
  await put(h, 'educator-1', CLASS, [{ studentId: first(), grade: 'A', confirmed: true }])
  await put(h, 'educator-2', CLASS, [{ studentId: first(), grade: 'A', confirmed: true }])
  await put(h, 'educator-1', CLASS, [{ studentId: first(), grade: 'A', confirmed: false }])
  const trail = JSON.stringify((await h.call('auditor-1', 'GET', '/v1/platform/audit')).body)
  assert.match(trail, /educator\.grade\.written/)
  assert.equal((trail.match(/educator\.grade\.refused/g) || []).length >= 2, true)
})

// Step 8.81.9: assignments, the reasoned export and the registrar's decision summary.
const addAssignment = (h, who, classId, title) => h.call(who, 'POST', `/v1/platform/educator/grades/${classId}/assignments`, { body: { title } })
const exportCsv = (h, who, classId, body) => h.call(who, 'POST', `/v1/platform/educator/grades/${classId}/export`, { body })

test('an instructor adds assignments, grades one, and filters by assignment, section and student', async () => {
  const h = server()
  const added = await addAssignment(h, 'educator-1', CLASS, 'Midterm Exam')
  assert.equal(added.status, 201)
  const id = added.body.data?.assignment?.id ?? added.body.assignment.id
  assert.equal((await addAssignment(h, 'educator-1', CLASS, 'midterm exam')).status, 400, 'a duplicate title is refused')
  const [a, b] = rosterOfClass('educator-1', CLASS).roster
  const saved = await h.call('educator-1', 'PUT', `/v1/platform/educator/grades/${CLASS}`, { body: { assignmentId: id, entries: [{ studentId: a.id, grade: 'B+', confirmed: true }, { studentId: b.id, grade: 'C', confirmed: true }] } })
  assert.equal(saved.status, 200)
  const mid = (await h.call('educator-1', 'GET', '/v1/records/class-grades', { query: { classId: CLASS, assignmentId: id } })).body.data
  assert.equal(mid.summary.graded, 2)
  assert.deepEqual(mid.assignments.map((item) => item.title), ['Course grade', 'Midterm Exam'])
  const course = (await read(h, 'educator-1', CLASS)).body.data
  assert.equal(course.summary.graded, 0, 'the midterm does not fill the course grade')
  const byStudent = (await h.call('educator-1', 'GET', '/v1/records/class-grades', { query: { classId: CLASS, assignmentId: id, studentId: a.id } })).body.data
  assert.deepEqual(byStudent.grades.map((row) => row.studentId), [a.id])
  const bySection = (await h.call('educator-1', 'GET', '/v1/records/class-grades', { query: { classId: CLASS, assignmentId: id, section: 'B' } })).body.data
  assert.ok(bySection.grades.length > 0 && bySection.grades.every((row) => row.section === 'B'))
  const unknown = await put(h, 'educator-1', CLASS, [{ studentId: a.id, grade: 'A', confirmed: true }])
  assert.equal(unknown.status, 200)
  assert.equal((await h.call('educator-1', 'PUT', `/v1/platform/educator/grades/${CLASS}`, { body: { assignmentId: 'a-99', entries: [{ studentId: a.id, grade: 'A', confirmed: true }] } })).status, 400)
  assert.equal((await addAssignment(h, 'educator-2', CLASS, 'Final')).status, 403, 'another instructor cannot add')
})

test('an export needs a stated reason, covers only the instructor\'s own class, keeps formulas as text, and is audited', async () => {
  const h = server()
  await put(h, 'educator-1', CLASS, [{ studentId: first(), grade: 'A', comment: '=HYPERLINK("x")', confirmed: true }])
  assert.equal((await exportCsv(h, 'educator-1', CLASS, {})).status, 400)
  assert.equal((await exportCsv(h, 'educator-1', CLASS, { reason: 'short' })).status, 400)
  assert.equal((await exportCsv(h, 'educator-2', CLASS, { reason: 'Send grades to the department chair' })).status, 403)
  for (const who of ['student-1', 'registrar-1']) assert.equal((await exportCsv(h, who, CLASS, { reason: 'Send grades to the department chair' })).status, 403, who)
  const ok = await exportCsv(h, 'educator-1', CLASS, { reason: 'Send grades to the department chair' })
  assert.equal(ok.status, 200)
  const out = ok.body.data ?? ok.body
  assert.match(out.csv, /^Student ID,Student,Section,Assignment,Grade,Comment,Source\r\n/)
  assert.equal(out.rows, 5)
  assert.ok(out.csv.includes(`'=HYPERLINK(""x"")`), 'a formula is kept as text')
  const trail = JSON.stringify((await h.call('auditor-1', 'GET', '/v1/platform/audit')).body)
  assert.match(trail, /educator\.grade\.exported/)
  assert.match(trail, /department chair/)
  assert.match(trail, /REASON_REQUIRED/)
})

test('the registrar sees the grade summary and what changed since the last decision; no one else does', async () => {
  const h = server()
  const [a, b] = rosterOfClass('educator-1', CLASS).roster
  await put(h, 'educator-1', CLASS, [{ studentId: a.id, grade: 'B', confirmed: true }, { studentId: b.id, grade: 'C', confirmed: true }])
  const first1 = await h.call('educator-1', 'POST', '/v1/records/grade-finalization', { body: { summary: 'Finalize Biology 201.', payload: { classId: CLASS } } })
  let waiting = (await h.call('registrar-1', 'GET', '/v1/platform/educator/grade-requests')).body.requests
  assert.equal(waiting.length, 1)
  assert.equal(waiting[0].kind, 'finalize')
  assert.equal(waiting[0].summary.graded, 2)
  assert.equal(waiting[0].summary.total, 5)
  assert.equal(waiting[0].changes.length, 2, 'with no earlier decision, every change is shown')
  assert.ok(waiting[0].revision)
  h.advance(60000)
  assert.equal((await h.call('registrar-1', 'POST', `/v1/platform/proposals/${first1.body.proposal.id}/approve`, { body: { rationale: 'Reviewed.' } })).status, 200)
  // The registrar unlocks it later after a correction.
  const unlock = await h.call('educator-1', 'POST', '/v1/records/grade-unlock', { body: { summary: 'A grade was wrong.', payload: { classId: CLASS } } })
  assert.equal(unlock.status, 202)
  h.advance(60000)
  assert.equal((await h.call('registrar-1', 'POST', `/v1/platform/proposals/${unlock.body.proposal.id}/approve`, { body: { rationale: 'Agreed.' } })).status, 200)
  h.advance(60000)
  await put(h, 'educator-1', CLASS, [{ studentId: a.id, grade: 'A-', confirmed: true }])
  await h.call('educator-1', 'POST', '/v1/records/grade-finalization', { body: { summary: 'Finalize again.', payload: { classId: CLASS } } })
  waiting = (await h.call('registrar-1', 'GET', '/v1/platform/educator/grade-requests')).body.requests
  assert.equal(waiting.length, 1)
  assert.deepEqual(waiting[0].changes.map((item) => [item.student, item.from, item.to]), [[a.name, 'B', 'A-']], 'only the change since the last decision')
  for (const who of ['student-1', 'educator-1', 'advisor-1']) assert.equal((await h.call(who, 'GET', '/v1/platform/educator/grade-requests')).status, 403, who)
})

test('a read with no class answers like no class instead of failing', async () => {
  const h = server()
  const none = await h.call('educator-1', 'GET', '/v1/records/class-grades')
  assert.equal(none.status, 200)
  assert.equal(none.body.data.found, false)
})
