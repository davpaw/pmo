import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultDataset } from '@highered/synthetic-data'
import { createRegistrationService } from './service.js'
import { REGISTRATION_PUBLISHED_ENTITIES, holdsFromPublished, parseClock, parseMeetingDays, registrationTablesFromPublished } from './published.js'

const source = (data) => ({ datasetRows: (entity) => data[entity] || [] })

test('meeting days are read from the ways a college writes them', () => {
  assert.deepEqual(parseMeetingDays('MWF'), ['M', 'W', 'F'])
  assert.deepEqual(parseMeetingDays('Tu/Th'), ['Tu', 'Th'])
  assert.deepEqual(parseMeetingDays('TR'), ['Tu', 'Th'])
  assert.deepEqual(parseMeetingDays('Mon Wed'), ['M', 'W'])
  assert.deepEqual(parseMeetingDays('Thursday, Saturday'), ['Th', 'Sa'])
  assert.deepEqual(parseMeetingDays('online'), [])
  assert.deepEqual(parseMeetingDays(''), [])
})

test('clock times come back as minutes, and nonsense as null', () => {
  assert.equal(parseClock('9:30'), 570)
  assert.equal(parseClock('1:15 pm'), 795)
  assert.equal(parseClock('12:05 AM'), 5)
  assert.equal(parseClock('13:15'), 795)
  for (const bad of ['', 'noon', '25:00', '9:75', '13:00 pm', null]) assert.equal(parseClock(bad), null, String(bad))
})

test('nothing published means no tables, so the demonstration data stays', () => {
  assert.equal(registrationTablesFromPublished(source({ courses: [{ course_code: 'A1', credits: '3' }] })), null)
})

test('a section with no stated capacity is neither open nor full, and demonstration holds are dropped', () => {
  const tables = registrationTablesFromPublished(source({
    sections: [{ term_code: 'F26', course_code: 'A 1', section_code: '01' }],
    enrollments: [{ student_id: 'S1', term_code: 'F26', course_code: 'A 1', section_code: '01', status: 'Registered' }],
  }))
  assert.equal(tables.sections[0].status, 'unknown')
  assert.equal(tables.sections[0].enrolled, 1)
  assert.equal(tables.enrollments[0].status, 'enrolled')
  assert.deepEqual([tables.holds, tables.seatRequests], [[], []])
})

const HOLDS = [
  { student_id: 'S1', hold_code: 'ADV', hold_type: 'Advising', label: 'Advising meeting required', owner: 'Academic Advising', placed_date: '2026-09-07', blocks_registration: 'yes', status: 'active' },
  { student_id: 'S1', hold_code: 'LIB', hold_type: 'Library', label: 'Overdue book', blocks_registration: 'no', status: 'active' },
  { student_id: 'S2', hold_code: 'BUR', hold_type: 'Financial', status: 'active' },
  { student_id: 'S3', hold_code: 'OLD', hold_type: 'Financial', released_date: '2026-09-30', status: 'active' },
  { student_id: 'S4', hold_code: 'GONE', hold_type: 'Conduct', blocks_registration: 'yes', status: 'released' },
]

test('holds come from what the college published: released ones are left out, and one with no stated flag blocks', () => {
  const holds = holdsFromPublished(source({ holds: HOLDS }))
  assert.deepEqual(holds.map((hold) => hold.id), ['HOLD-S1-ADV', 'HOLD-S1-LIB', 'HOLD-S2-BUR'])
  assert.deepEqual(holds.map((hold) => hold.blocksRegistration), [true, false, true], 'no flag means it blocks')
  assert.deepEqual(holds[0], { id: 'HOLD-S1-ADV', studentId: 'S1', type: 'advising', label: 'Advising meeting required', owner: 'Academic Advising', placedAt: '2026-09-07T00:00:00.000Z', blocksRegistration: true })
  assert.equal(holds[2].label, 'Financial')
  assert.equal(holds[2].owner, null)
})

test('a published hold blocks registration through the service, and a released or non-blocking one does not', () => {
  const tables = registrationTablesFromPublished(source({
    sections: [{ term_code: 'F26', course_code: 'A 1', section_code: '01', capacity: '30' }],
    enrollments: [{ student_id: 'S9', term_code: 'F26', course_code: 'B 2', section_code: '01', status: 'Registered' }],
    holds: HOLDS,
  }))
  const base = defaultDataset()
  const service = createRegistrationService({ ...base, tables: { ...base.tables, ...tables } })
  const section = tables.sections[0].id
  assert.deepEqual(service.canRegister('S1', section), { allowed: false, reason: 'hold', holds: ['advising'] })
  assert.equal(service.canRegister('S2', section).reason, 'hold')
  for (const student of ['S3', 'S4', 'S5']) assert.equal(service.canRegister(student, section).allowed, true, student)
  assert.deepEqual(service.holds('S1').map((hold) => hold.type), ['advising', 'library'])
})

test('holds are part of what makes the live handlers rebuild, and a college with sections but no holds has none', () => {
  assert.ok(REGISTRATION_PUBLISHED_ENTITIES.includes('holds'))
  const tables = registrationTablesFromPublished(source({ sections: [{ term_code: 'F26', course_code: 'A 1', section_code: '01' }] }))
  assert.deepEqual(tables.holds, [])
})
