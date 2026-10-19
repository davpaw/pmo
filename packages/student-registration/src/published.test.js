import assert from 'node:assert/strict'
import test from 'node:test'
import { parseClock, parseMeetingDays, registrationTablesFromPublished } from './published.js'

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
