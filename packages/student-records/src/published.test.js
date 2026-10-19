import assert from 'node:assert/strict'
import test from 'node:test'
import { createRecordsReadHandlersFromPublished, recordsTablesFromPublished, transcriptsFromPublished } from './published.js'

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
