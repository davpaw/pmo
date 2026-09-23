import assert from 'node:assert/strict'
import test from 'node:test'

import {
  normalizeGradebookState,
  parseDelimitedGradeRows,
  parseOcrGradeRows,
  serializeGradebookCsv,
} from '../src/gradebook-controller.js'

test('gradebook controller normalizes persisted state without dropping valid records', () => {
  const state = normalizeGradebookState({
    defaultGrade: 'not-a-grade',
    curveAdjustment: 2,
    students: [{ name: 'Ava Chen', grade: 'a-', source: 'voice' }, { grade: 'B' }],
  })

  assert.equal(state.defaultGrade, 'B')
  assert.equal(state.curveAdjustment, 1)
  assert.deepEqual(state.students, [{ id: 'student-1', name: 'Ava Chen', grade: 'A-', comment: '', source: 'voice' }])
})

test('gradebook controller parses spreadsheet and handwritten-style OCR intake', () => {
  assert.deepEqual(parseDelimitedGradeRows('student,grade,comment\nAva Chen,A-,Strong analysis'), [
    { name: 'Ava Chen', grade: 'A-', comment: 'Strong analysis', source: 'spreadsheet' },
  ])

  const ocr = parseOcrGradeRows('Teacher: Elena Rivera\nCourse: NUR-301\n1. Ava Chen A- Strong analysis')
  assert.equal(ocr.teacherName, 'Elena Rivera')
  assert.equal(ocr.className, 'NUR-301')
  assert.deepEqual(ocr.rows, [{ name: 'Ava Chen', grade: 'A-', comment: 'Strong analysis', source: 'ocr' }])
})

test('gradebook controller exports one header and preserves quoted feedback', () => {
  const csv = serializeGradebookCsv({
    teacherName: 'Elena Rivera',
    className: 'NUR-301',
    students: [{ name: 'Ava Chen', grade: 'A-', comment: 'Clear, "specific" feedback', source: 'manual' }],
  })

  assert.equal(csv.split('\n').length, 2)
  assert.match(csv, /"Clear, ""specific"" feedback"/)
})
