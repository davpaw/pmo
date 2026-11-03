import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultDataset, planFor } from '@highered/synthetic-data'
import { createAcademicsReadHandlers, createAcademicsService, DEFAULT_PROGRESS_RULES } from './service.js'

const dataset = defaultDataset()
const service = createAcademicsService(dataset)
const student = dataset.tables.students.find((item) => dataset.tables.transcripts.some((row) => row.studentId === item.id))

test('degree progress counts credits, core courses left, and labels the projection modeled', () => {
  const progress = service.degreeProgress(student.id)
  assert.equal(progress.coreDone + progress.coreRemaining.length, progress.coreRequired)
  assert.equal(progress.creditsEarned + progress.creditsLeft >= DEFAULT_PROGRESS_RULES.creditsToGraduate, true)
  assert.equal(progress.projection.basis, 'modeled')
  assert.equal(typeof progress.projection.onTrack, 'boolean')
})

test('a withdrawn course earns no credit', () => {
  const failing = dataset.tables.transcripts.find((row) => row.grade === 'W')
  const before = service.degreeProgress(failing.studentId).creditsEarned
  const total = dataset.tables.transcripts.filter((row) => row.studentId === failing.studentId).reduce((sum, row) => sum + row.credits, 0)
  assert.ok(before < total)
})

test('an office can change the assumptions and the projection moves with them', () => {
  const strict = createAcademicsService(dataset, { ...DEFAULT_PROGRESS_RULES, creditsPerTerm: 3 })
  assert.ok(strict.degreeProgress(student.id).projection.termsNeeded >= service.degreeProgress(student.id).projection.termsNeeded)
  assert.ok(strict.offTrackCount() >= service.offTrackCount())
})

test('course fit says whether a course counts toward the major and that prerequisites are not modeled', () => {
  const { core } = planFor(student.major)
  const fit = service.courseFit(student.id, core[0].id)
  assert.equal(fit.countsTowardMajor, true)
  assert.equal(fit.as, 'core')
  assert.equal(fit.prerequisites, 'not modeled')
  assert.equal(service.courseFit(student.id, 'NOSUCH9999').countsTowardMajor, false)
})

test('handlers answer for the subject and say plainly when there is no record', () => {
  const handlers = createAcademicsReadHandlers(service)
  assert.equal(handlers['highered.academics.degree-progress']({ subject: 'nobody' }).found, false)
  assert.equal(handlers['highered.academics.degree-progress']({ subject: student.id }).found, true)
  assert.equal(handlers['highered.academics.course-fit']({ subject: student.id, query: {} }).found, false)
})

test('academics points at records for an official transcript and does not issue one', () => {
  const link = service.transcriptLink(student.id)
  assert.equal(link.ownedBy, 'records')
  assert.equal(link.official, false)
  assert.equal(link.workUnitId, 'highered.records.record-request')
  assert.equal(service.transcriptLink('nobody'), null)
})
