import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultDataset, PITT_CATALOG } from '@highered/synthetic-data'
import { createRegistrationReadHandlers, createRegistrationService } from './service.js'

const dataset = defaultDataset()
const service = createRegistrationService(dataset)
const { enrollments, holds, sections } = dataset.tables

test('a student sees their own schedule with times and seats, and no instructor', () => {
  const enrolled = enrollments.find((item) => item.status === 'enrolled')
  const mine = service.schedule(enrolled.studentId)
  assert.ok(mine.meetings.length >= 1)
  assert.ok(mine.credits > 0)
  assert.ok(mine.meetings.every((item) => /^\d\d:\d\d$/.test(item.start) && !('instructorId' in item) && !('roomId' in item)))
})

test('section search filters by course and status and counts open seats', () => {
  const open = sections.find((item) => item.status === 'open')
  const rows = service.sections({ courseId: open.courseId })
  assert.ok(rows.length >= 1 && rows.every((item) => item.courseId === open.courseId))
  assert.ok(service.sections({ status: 'full' }).every((item) => item.seatsOpen === 0))
})

test('a hold that blocks registration is the first reason a student cannot add a section', () => {
  const hold = holds.find((item) => item.blocksRegistration)
  const open = sections.find((item) => item.status === 'open')
  const verdict = service.canRegister(hold.studentId, open.id)
  assert.equal(verdict.allowed, false)
  assert.equal(verdict.reason, 'hold')
})

test('a full section offers the waitlist rather than a seat', () => {
  const full = sections.find((item) => item.status === 'full')
  const free = dataset.tables.students.find((student) => !holds.some((item) => item.studentId === student.id && item.blocksRegistration)
    && !enrollments.some((item) => item.studentId === student.id && item.courseId === full.courseId))
  const verdict = service.canRegister(free.id, full.id)
  assert.equal(verdict.allowed, false)
  assert.ok(['full', 'time-conflict'].includes(verdict.reason))
})

test('seat pressure and override queue are counts and reasons without names', () => {
  const pressure = service.seatPressure('2026-fall')
  assert.equal(pressure.sections, sections.length)
  assert.equal(pressure.open + pressure.full + pressure.waitlist, pressure.sections)
  assert.ok(service.overrideQueue().every((item) => !('studentId' in item)))
})

test('registration evaluates catalog prerequisites and records evidence for an advisor override', () => {
  const targetSection = sections.find((item) => PITT_CATALOG.prerequisiteOf(item.courseId))
  assert.ok(targetSection)
  const prerequisite = PITT_CATALOG.prerequisiteOf(targetSection.courseId)
  const student = dataset.tables.students.find((item) => !holds.some((hold) => hold.studentId === item.id && hold.blocksRegistration)
    && !enrollments.some((enrollment) => enrollment.studentId === item.id && enrollment.courseId === targetSection.courseId)
    && !dataset.tables.transcripts.some((row) => row.studentId === item.id && row.courseId === prerequisite && !['F', 'W', 'I'].includes(row.grade)))
  const verdict = service.canRegister(student.id, targetSection.id)
  assert.equal(verdict.reason, 'prerequisite')
  assert.ok(verdict.missing.length > 0)
  assert.equal(verdict.override.decisionOwner, 'advisor')
  const accepted = createRegistrationService(dataset, { transferCredits: [{ studentId: student.id, equivalentCourseId: verdict.missing[0], status: 'accepted' }] })
    .canRegister(student.id, targetSection.id)
  assert.notEqual(accepted.reason, 'prerequisite')
})

test('the schedule handler returns found:false for a person with no classes', () => {
  const handlers = createRegistrationReadHandlers(service)
  assert.equal(handlers['highered.registration.schedule']({ subject: 'nobody' }).found, false)
  const result = handlers['highered.registration.course-search']({ query: { courseId: sections[0].courseId.toLowerCase(), status: 'open' } })
  assert.ok(result.rows.every((item) => item.status === 'open'))
})
