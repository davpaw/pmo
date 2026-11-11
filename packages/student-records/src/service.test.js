import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultDataset } from '@highered/synthetic-data'
import { createRecordsReadHandlers, createRecordsService } from './service.js'

const dataset = defaultDataset()
const service = createRecordsService(dataset)
const studentId = dataset.tables.transcripts[0].studentId

test('an unofficial transcript lists courses by term and says it is not official', () => {
  const transcript = service.transcript(studentId)
  assert.equal(transcript.official, false)
  assert.ok(transcript.terms.length >= 1)
  assert.ok(transcript.cumulativeGpa === null || (transcript.cumulativeGpa >= 0 && transcript.cumulativeGpa <= 4.3))
  assert.deepEqual(transcript.terms.map((item) => item.term), [...transcript.terms.map((item) => item.term)].sort())
})

test('a withdrawn course is listed but never counted in the GPA', () => {
  const withdrawn = dataset.tables.transcripts.find((row) => row.grade === 'W')
  const transcript = service.transcript(withdrawn.studentId)
  const term = transcript.terms.find((item) => item.term === withdrawn.term)
  assert.ok(term.courses.some((item) => item.courseId === withdrawn.courseId && item.grade === 'W'))
  assert.equal(term.credits, term.courses.filter((item) => item.grade !== 'W').reduce((total, item) => total + item.credits, 0))
})

test('releases say whether they are still in force', () => {
  const consent = dataset.tables.releaseConsents[0]
  const releases = service.releasesFor(consent.studentId)
  assert.ok(releases.some((item) => item.id === consent.id && typeof item.active === 'boolean'))
  const summary = service.releaseSummary()
  assert.equal(summary.active + summary.expired, dataset.tables.releaseConsents.length)
})

test('the request backlog is counts only', () => {
  const backlog = service.requestBacklog()
  assert.equal(Object.values(backlog.byStatus).reduce((a, b) => a + b, 0), dataset.tables.transcriptRequests.length)
  assert.ok(!('studentId' in backlog))
})

test('the transcript handler answers for the subject only and says when there is none', () => {
  const handlers = createRecordsReadHandlers(service)
  assert.equal(handlers['highered.records.transcript']({ subject: 'nobody' }).found, false)
  const mine = handlers['highered.records.transcript']({ subject: studentId })
  assert.equal(mine.found, true)
  assert.ok(mine.requests.every((item) => !('studentId' in item)))
})

const withAttendance = (rows) => createRecordsReadHandlers(createRecordsService({ ...dataset, tables: { ...dataset.tables, attendance: rows } }))['highered.records.attendance']
const ROWS = (id) => [
  { studentId: id, sectionId: 'BIO101-1', date: '2026-09-01', status: 'present' },
  { studentId: id, sectionId: 'BIO101-1', date: '2026-09-03', status: 'absent' },
  { studentId: id, sectionId: 'BIO101-1', date: '2026-09-08', status: 'late' },
  { studentId: id, sectionId: 'ENG102-2', date: '2026-09-02', status: 'excused' },
  { studentId: 'someone-else', sectionId: 'BIO101-1', date: '2026-09-03', status: 'absent' },
]

test('with no attendance data the handler says so and invents nothing', () => {
  const handlers = createRecordsReadHandlers(service)
  const answer = handlers['highered.records.attendance']({ subject: studentId })
  assert.equal(answer.found, false)
  assert.match(answer.message, /not recorded/)
  assert.deepEqual(Object.keys(answer).sort(), ['found', 'message'])
  assert.equal(handlers['highered.records.attendance']({ subject: 'nobody' }).found, false)
})

test('with attendance rows it answers for the subject only, by section, and can narrow to one section', () => {
  const run = withAttendance(ROWS(studentId))
  const all = run({ subject: studentId })
  assert.equal(all.found, true)
  assert.deepEqual(all.sections, [
    { sectionId: 'BIO101-1', sessions: 3, present: 1, absent: 1, late: 1, excused: 0 },
    { sectionId: 'ENG102-2', sessions: 1, present: 0, absent: 0, late: 0, excused: 1 },
  ])
  assert.equal(all.recent[0].date, '2026-09-08')
  assert.ok(all.recent.every((row) => !('studentId' in row)), 'rows carry no student id')
  const one = run({ subject: studentId, query: { section: 'ENG102-2' } })
  assert.deepEqual(one.sections.map((item) => item.sectionId), ['ENG102-2'])
  assert.deepEqual(one.recent.map((row) => row.sectionId), ['ENG102-2'])
  assert.equal(run({ subject: studentId, query: { section: 'NOPE' } }).found, false)
})

test('another student’s rows are never in the answer, and a student with none gets found:false', () => {
  const run = withAttendance(ROWS(studentId))
  assert.equal(JSON.stringify(run({ subject: studentId })).includes('someone-else'), false)
  const other = dataset.tables.students.find((row) => row.id !== studentId)
  assert.equal(run({ subject: other.id }).found, false)
})

test('reading attendance changes nothing', () => {
  const rows = ROWS(studentId)
  const before = JSON.stringify(rows)
  const answer = withAttendance(rows)({ subject: studentId })
  answer.sections.push({ sectionId: 'forged' })
  answer.recent.length = 0
  assert.equal(JSON.stringify(rows), before)
})

test('the public student directory only exposes name, status and program, and omits opt-outs', () => {
  const withOptOut = createRecordsService({
    ...dataset,
    tables: {
      ...dataset.tables,
      students: [
        { ...dataset.tables.students[0], directoryOptOut: false },
        { ...dataset.tables.students[1], directoryOptOut: true },
        { ...dataset.tables.students[2], name: { first: 'Zoe', last: 'Ng' }, status: 'on-leave', directoryOptOut: false, major: 'Design' },
      ],
    },
  })

  const directory = withOptOut.directory()
  const keys = Object.keys(directory[0]).sort()
  assert.deepEqual(keys, ['name', 'program', 'status'])
  assert.ok(directory.every((entry) => entry.status === 'active' || entry.status === 'on-leave'))
  assert.equal(directory.some((entry) => entry.name.first === dataset.tables.students[1].name.first), false)
  assert.ok(directory.some((entry) => entry.program === 'Design'))
})

test('the public directory handler reads only designated student fields and never exposes opt-outs', () => {
  const source = createRecordsReadHandlers(createRecordsService({
    ...dataset,
    tables: {
      ...dataset.tables,
      students: [
        { ...dataset.tables.students[0], directoryOptOut: false },
        { ...dataset.tables.students[1], directoryOptOut: true },
      ],
    },
  }))
  const answer = source['highered.records.directory']({})
  assert.equal(answer.found, true)
  assert.ok(answer.entries.length > 0)
  assert.deepEqual(Object.keys(answer.entries[0]).sort(), ['name', 'program', 'status'])
  assert.equal(answer.entries.some((entry) => entry.name.first === dataset.tables.students[1].name.first), false)
})
