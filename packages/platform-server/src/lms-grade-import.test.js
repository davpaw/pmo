import test from 'node:test'
import assert from 'node:assert/strict'
import { createHarness } from './test-harness.js'
import { createEducatorReadHandlers, rosterOfClass } from './educator-classes.js'
import { parseCsv, readBlackboard } from './lms-grade-import.js'

// Step 8.81.10: grades from a learning management system, by file or REST API, reviewed and confirmed by the instructor.
const CLASS = 'bio-201-p2'
const [A, B, C] = rosterOfClass('educator-1', CLASS).roster.map((student) => student.id)
const SECRET = ['lms', 'secret', 'value', '12345'].join('-')
const BOTH = { file: { enabled: true }, api: { url: 'https://blackboard.college.edu', appKey: 'app-key-value', appSecret: SECRET } }
const server = (lmsGrades = BOTH, lmsReadApi) => createHarness({ apiOptions: { readHandlers: createEducatorReadHandlers(), lmsGrades, ...(lmsReadApi ? { lmsReadApi } : {}) } })
const csv = (lines) => ['class_code,student_id,assignment_code,grade', ...lines].join('\n')
const stage = (h, who, body, classId = CLASS) => h.call(who, 'POST', `/v1/platform/educator/lms/${classId}/file`, { body })
const confirm = (h, who, importId, keys, classId = CLASS) => h.call(who, 'POST', `/v1/platform/educator/lms/${classId}/confirm`, { body: { importId, confirm: keys } })
const course = async (h) => (await h.call('educator-1', 'GET', '/v1/records/class-grades', { query: { classId: CLASS } })).body.data

test('a CSV reader handles quotes, doubled quotes, line endings and a byte-order mark', () => {
  assert.deepEqual(parseCsv('a,b\r\n"x, y","say ""hi"""\n'), [['a', 'b'], ['x, y', 'say "hi"']])
  assert.throws(() => parseCsv('a,"b'), /unclosed quote/)
})

test('with neither path configured nothing is read and both refuse', async () => {
  let reads = 0
  const h = server({}, async () => { reads++; return [] })
  const file = await stage(h, 'educator-1', { csv: csv([`${CLASS},${A},course,A`]) })
  assert.equal(file.status, 409); assert.equal(file.body.error.code, 'LMS_NOT_CONFIGURED')
  const api = await h.call('educator-1', 'POST', `/v1/platform/educator/lms/${CLASS}/api`, { body: {} })
  assert.equal(api.status, 409); assert.equal(api.body.error.code, 'LMS_NOT_CONFIGURED')
  assert.equal(reads, 0)
  // An API with a missing secret is not configured either.
  const partial = server({ api: { url: 'https://blackboard.college.edu', appKey: 'k' } }, async () => { reads++; return [] })
  assert.equal((await partial.call('educator-1', 'POST', `/v1/platform/educator/lms/${CLASS}/api`, { body: {} })).status, 409)
  assert.equal(reads, 0)
})

test('a file is staged for review: unmatched, unknown, invalid, repeated and other-class rows are flagged, a changed grade is shown', async () => {
  const h = server()
  await h.call('educator-1', 'PUT', `/v1/platform/educator/grades/${CLASS}`, { body: { entries: [{ studentId: B, grade: 'C', confirmed: true }] } })
  const staged = await stage(h, 'educator-1', { csv: csv([`${CLASS},${A},course,A-`, `${CLASS},${B},course,B`, `${CLASS},${C},course,Z`, `${CLASS},S-999,course,A`, `${CLASS},${A},course,B`, `chem-101-p1,${A},course,A`, `${CLASS},${C},no-such,A`]) })
  assert.equal(staged.status, 200)
  const rows = staged.body.rows
  assert.deepEqual(rows.map((row) => row.status), ['new', 'changed', 'invalid', 'unmatched', 'duplicate', 'other-class', 'unknown-assignment'])
  assert.equal(rows[1].current, 'C')
  assert.equal(staged.body.via, 'file')
  assert.equal((await course(h)).summary.graded, 1, 'staging writes nothing')
})

test('rows become records with the source lms only after the instructor confirms them, one by one', async () => {
  const h = server()
  const staged = (await stage(h, 'educator-1', { csv: csv([`${CLASS},${A},course,A-`, `${CLASS},${B},course,B`, `${CLASS},S-999,course,A`]) })).body
  const unconfirmed = await confirm(h, 'educator-1', staged.importId, [])
  assert.equal(unconfirmed.status, 400); assert.equal(unconfirmed.body.error.code, 'NOT_CONFIRMED')
  assert.equal((await course(h)).summary.graded, 0)
  const unmatched = await confirm(h, 'educator-1', staged.importId, [staged.rows[2].key])
  assert.equal(unmatched.status, 400); assert.equal(unmatched.body.error.code, 'ROW_NOT_CONFIRMABLE')
  const ok = await confirm(h, 'educator-1', staged.importId, [staged.rows[0].key])
  assert.equal(ok.status, 200); assert.equal(ok.body.written, 1)
  const data = await course(h)
  assert.equal(data.summary.graded, 1)
  const row = data.grades.find((item) => item.studentId === A)
  assert.deepEqual([row.grade, row.source, row.via], ['A-', 'lms', 'file'])
  assert.equal(data.grades.find((item) => item.studentId === B).grade, undefined, 'a row left unchecked is not saved')
  assert.equal((await confirm(h, 'educator-1', staged.importId, [staged.rows[1].key])).body.error.code, 'IMPORT_NOT_FOUND', 'an import is used once')
})

test('a class waiting for the registrar, or final, refuses the import when staging and when confirming', async () => {
  const h = server()
  const staged = (await stage(h, 'educator-1', { csv: csv([`${CLASS},${A},course,A`]) })).body
  const filed = await h.call('educator-1', 'POST', '/v1/records/grade-finalization', { body: { summary: 'Finalize.', payload: { classId: CLASS } } })
  assert.equal(filed.status, 202)
  const afterStage = await confirm(h, 'educator-1', staged.importId, [staged.rows[0].key])
  assert.equal(afterStage.status, 409); assert.equal(afterStage.body.error.code, 'CLASS_LOCKED')
  const again = await stage(h, 'educator-1', { csv: csv([`${CLASS},${A},course,A`]) })
  assert.equal(again.status, 409); assert.equal(again.body.error.code, 'CLASS_LOCKED')
  assert.equal((await course(h)).summary.graded, 0)
})

test('only the instructor of the class can stage or confirm, and a staged import is theirs alone', async () => {
  const h = server()
  assert.equal((await stage(h, 'educator-2', { csv: csv([`${CLASS},${A},course,A`]) })).status, 403)
  for (const who of ['student-1', 'registrar-1']) assert.equal((await stage(h, who, { csv: csv([`${CLASS},${A},course,A`]) })).status, 403, who)
  const staged = (await stage(h, 'educator-1', { csv: csv([`${CLASS},${A},course,A`]) })).body
  assert.equal((await confirm(h, 'educator-2', staged.importId, [staged.rows[0].key])).status, 403)
  assert.equal((await confirm(h, 'educator-2', staged.importId, [staged.rows[0].key], 'chem-101-p1')).body.error.code, 'IMPORT_NOT_FOUND')
})

test('assignments from the LMS are added with their code, and grades then match by that code', async () => {
  const h = server()
  const asg = (await stage(h, 'educator-1', { kind: 'assignments', csv: ['class_code,assignment_code,title', `${CLASS},BB-MID,Midterm Exam`].join('\n') })).body
  assert.equal(asg.rows[0].status, 'new')
  assert.equal((await confirm(h, 'educator-1', asg.importId, [asg.rows[0].key])).body.written, 1)
  const again = (await stage(h, 'educator-1', { kind: 'assignments', csv: ['class_code,assignment_code,title', `${CLASS},BB-MID,Midterm Exam`].join('\n') })).body
  assert.equal(again.rows[0].status, 'exists')
  const grades = (await stage(h, 'educator-1', { csv: csv([`${CLASS},${A},BB-MID,B+`]) })).body
  assert.equal(grades.rows[0].status, 'new')
  assert.equal((await confirm(h, 'educator-1', grades.importId, [grades.rows[0].key])).status, 200)
  const mid = (await h.call('educator-1', 'GET', '/v1/records/class-grades', { query: { classId: CLASS, assignmentId: 'a-1' } })).body.data
  assert.equal(mid.grades.find((row) => row.studentId === A).source, 'lms')
})

test('the REST path stages what the LMS returns and records the path; a failed read stages nothing and leaks no credential', async () => {
  const calls = []
  const h = server(BOTH, async (args) => { calls.push(args); return [{ class_code: CLASS, student_id: A, assignment_code: 'course', grade: 'B+' }, { class_code: CLASS, student_id: 'S-404', assignment_code: 'course', grade: 'A' }] })
  const staged = await h.call('educator-1', 'POST', `/v1/platform/educator/lms/${CLASS}/api`, { body: {} })
  assert.equal(staged.status, 200)
  assert.deepEqual(staged.body.rows.map((row) => row.status), ['new', 'unmatched'])
  assert.equal(calls[0].classId, CLASS)
  assert.equal(JSON.stringify(staged.body).includes(SECRET), false)
  assert.equal((await confirm(h, 'educator-1', staged.body.importId, [staged.body.rows[0].key])).body.via, 'api')
  assert.equal((await course(h)).grades.find((row) => row.studentId === A).via, 'api')

  const failing = server(BOTH, async () => { throw new Error(`bad response using ${SECRET}`) })
  const failed = await failing.call('educator-1', 'POST', `/v1/platform/educator/lms/${CLASS}/api`, { body: {} })
  assert.equal(failed.status, 502); assert.equal(failed.body.error.code, 'LMS_READ_FAILED')
  assert.equal(JSON.stringify(failed.body).includes(SECRET), false)
  const trail = JSON.stringify((await failing.call('auditor-1', 'GET', '/v1/platform/audit')).body)
  assert.equal(trail.includes(SECRET), false)
  assert.match(trail, /LMS_READ_FAILED/)
})

test('the stage, the confirmation and the refusals are audited without grades or names', async () => {
  const h = server()
  const staged = (await stage(h, 'educator-1', { csv: csv([`${CLASS},${A},course,A-`]) })).body
  await confirm(h, 'educator-1', staged.importId, [staged.rows[0].key])
  await stage(h, 'educator-2', { csv: csv([`${CLASS},${A},course,A`]) })
  const trail = JSON.stringify((await h.call('auditor-1', 'GET', '/v1/platform/audit')).body)
  for (const type of ['educator.lms.staged', 'educator.lms.confirmed', 'educator.lms.refused']) assert.match(trail, new RegExp(type.replaceAll('.', '\\.')))
  assert.doesNotMatch(trail, /Mateo Santos/)
})

test('the Blackboard reader asks for a token with the key and secret, then reads columns and scores, and never follows a redirect', async () => {
  const seen = []
  const fake = async (url, init) => {
    seen.push([url, init.method ?? 'GET', init.redirect, init.headers?.authorization?.split(' ')[0]])
    if (url.endsWith('/oauth2/token')) return { ok: true, json: async () => ({ access_token: 'tok' }) }
    if (url.endsWith('/columns')) return { ok: true, json: async () => ({ results: [{ id: '_1_1', externalId: 'BB-MID', name: 'Midterm' }] }) }
    return { ok: true, json: async () => ({ results: [{ externalId: A, text: 'B' }] }) }
  }
  const rows = await readBlackboard({ url: 'https://blackboard.college.edu/', appKey: 'k', appSecret: 's', classId: CLASS, fetchImpl: fake })
  assert.deepEqual(rows, [{ class_code: CLASS, student_id: A, assignment_code: 'BB-MID', assignment_title: 'Midterm', grade: 'B' }])
  assert.deepEqual(seen.map((item) => item[3]), ['Basic', 'Bearer', 'Bearer'])
  assert.ok(seen.every((item) => item[2] === 'error'))
  assert.match(seen[0][0], /^https:\/\/blackboard\.college\.edu\/learn\/api\/public\/v1\/oauth2\/token$/)
  await assert.rejects(readBlackboard({ url: 'https://blackboard.college.edu', appKey: 'k', appSecret: 's', classId: CLASS, fetchImpl: async () => ({ ok: false, status: 401 }) }), /did not answer/)
})
