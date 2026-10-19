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
