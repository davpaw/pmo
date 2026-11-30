import assert from 'node:assert/strict'
import test from 'node:test'
import { RECORDS_PUBLISHED_ENTITIES, createRecordsReadHandlersFromPublished, releaseConsentsFromPublished, transcriptRequestsFromPublished, recordsTablesFromPublished, transcriptsFromPublished } from './published.js'

const source = (data) => ({ datasetRows: (entity) => data[entity] || [] })
const STUDENT = { student_id: 'S1', first_name: 'Ana', last_name: 'Ng', email: 'ana@college.edu', program_code: 'CS', term_code: 'F26', status: 'Active' }
const GRADES = [
  { student_id: 'S1', term_code: 'F26', course_code: 'CS 101', credits: 3, grade: 'a' },
  { student_id: 'S1', term_code: 'F26', course_code: 'CS 102', credits: 3, grade: 'B+' },
  { student_id: 'S1', term_code: 'F26', course_code: 'ART 100', credits: 3, grade: 'W' },
  { student_id: 'S1', term_code: 'F26', course_code: 'MUS 100', credits: 1, grade: 'P' },
]

test('nothing published means no tables, so the demonstration data stays', () => {
  assert.equal(recordsTablesFromPublished(source({ students: [STUDENT] })), null)
})

test('a published student carries a chosen name only when the college publishes one, never a copy of the legal first name', () => {
  const none = recordsTablesFromPublished(source({ students: [STUDENT], grades: GRADES })).students[0]
  assert.equal('preferred' in none.name, false)
  const chosen = recordsTablesFromPublished(source({ students: [{ ...STUDENT, preferred_name: 'Andy' }], grades: GRADES })).students[0]
  assert.equal(chosen.name.preferred, 'Andy')
})

test('points come from the file, else the standard scale; a grade the scale does not cover has none', () => {
  const rows = transcriptsFromPublished(source({ grades: [...GRADES, { student_id: 'S1', term_code: 'F26', course_code: 'X', credits: 3, grade: 'B', points: 2.5 }] }))
  assert.deepEqual(rows.map((row) => row.points), [4, 3.3, null, null, 2.5])
  assert.equal(rows[0].grade, 'A')
})

test('a transcript shows the published courses and an average that ignores withdrawals and uncovered grades', () => {
  const handlers = createRecordsReadHandlersFromPublished(source({ students: [STUDENT], programs: [{ program_code: 'CS', title: 'Computer Science' }], grades: GRADES }))
  const mine = handlers['highered.records.transcript']({ subject: 'S1' })
  assert.equal(mine.found, true)
  assert.equal(mine.major, 'Computer Science')
  assert.equal(mine.cumulativeGpa, 3.65)
  assert.deepEqual(mine.terms[0].courses.map((course) => course.courseId), ['CS 101', 'CS 102', 'ART 100', 'MUS 100'])
  assert.deepEqual([mine.requests, mine.releases], [[], []])
  assert.equal(handlers['highered.records.transcript']({ subject: 'someone-else' }).found, false)
})

const REQUESTS = [
  { request_id: 'TR-1', student_id: 'S1', recipient: 'Graduate School', purpose: 'Application', status: 'Received', requested_date: '2026-10-01' },
  { request_id: 'TR-2', student_id: 'S1', recipient: 'Employer', status: 'Sent', requested_date: '2026-09-01' },
  { request_id: 'TR-3', student_id: 'S2', recipient: 'Parent', status: 'Received', requested_date: '2026-10-02' },
]
const CONSENTS = [
  { consent_id: 'RC-1', student_id: 'S1', recipient: 'Parent or guardian', scope: 'Grades', granted_date: '2026-08-20', expires_date: '2026-12-01' },
  { consent_id: 'RC-2', student_id: 'S1', recipient: 'Employer', scope: 'Enrollment', expires_date: '2026-03-01' },
  { consent_id: 'RC-3', student_id: 'S2', recipient: 'Parent or guardian', scope: 'Grades', expires_date: '2027-01-01' },
]
const NOW = '2026-11-01T12:00:00.000Z'

test('requests and release consents come from what the college published, in the shape the service uses', () => {
  const requests = transcriptRequestsFromPublished(source({ transcript_requests: REQUESTS }))
  assert.deepEqual(requests[0], { id: 'TR-1', studentId: 'S1', recipient: 'Graduate School', purpose: 'Application', status: 'received', requestedAt: '2026-10-01T00:00:00.000Z' })
  assert.equal(requests[1].purpose, null)
  const consents = releaseConsentsFromPublished(source({ release_consents: CONSENTS }))
  assert.deepEqual(consents[0], { id: 'RC-1', studentId: 'S1', recipient: 'Parent or guardian', scope: 'Grades', expiresAt: '2026-12-01T00:00:00.000Z' })
  assert.deepEqual([transcriptRequestsFromPublished(source({})), releaseConsentsFromPublished(source({}))], [[], []])
})

test('a student sees only their own requests and releases, and a release ends on its expiry date as of now, not as of the demonstration data', () => {
  const handlers = createRecordsReadHandlersFromPublished(source({ students: [STUDENT], programs: [{ program_code: 'CS', title: 'Computer Science' }], grades: GRADES, transcript_requests: REQUESTS, release_consents: CONSENTS }), { now: () => NOW })
  const mine = handlers['highered.records.transcript']({ subject: 'S1' })
  assert.deepEqual(mine.requests.map((item) => item.id), ['TR-1', 'TR-2'])
  assert.ok(mine.requests.every((item) => !('studentId' in item)))
  assert.deepEqual(mine.releases.map((item) => [item.id, item.active]), [['RC-1', true], ['RC-2', false]], 'the March consent has ended, the December one has not')
  assert.equal(JSON.stringify(mine).includes('S2'), false, 'another student\\u2019s request or consent is never in the answer')
  const later = createRecordsReadHandlersFromPublished(source({ students: [STUDENT], grades: GRADES, release_consents: CONSENTS }), { now: () => '2027-02-01T00:00:00.000Z' })
  assert.equal(later['highered.records.transcript']({ subject: 'S1' }).releases.every((item) => item.active === false), true)
})

test('with no requests or consents published a student has none, and they are part of what rebuilds the live handlers', () => {
  const mine = createRecordsReadHandlersFromPublished(source({ students: [STUDENT], grades: GRADES }))['highered.records.transcript']({ subject: 'S1' })
  assert.deepEqual([mine.requests, mine.releases], [[], []])
  for (const entity of ['transcript_requests', 'release_consents']) assert.ok(RECORDS_PUBLISHED_ENTITIES.includes(entity), entity)
})
