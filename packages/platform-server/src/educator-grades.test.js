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
