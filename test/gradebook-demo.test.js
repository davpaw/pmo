import test from 'node:test'
import assert from 'node:assert/strict'

import {
  GRADEBOOK_SOURCE_OPTIONS,
  GRADE_ENTRY_METHODS,
  applyDefaultGradeWithExceptions,
  buildCurvePreview,
  buildRelativeUnderstandingIndex,
  buildDemoGradeSourceRows,
  buildGradeCompletionMessage,
  normalizeGradebookSourceName,
  parseVoiceGradeResponses,
} from '../src/gradebook-demo.js'

test('gradebook demo source options include all required sources', () => {
  const sourceIds = GRADEBOOK_SOURCE_OPTIONS.map((source) => source.id)

  assert.deepEqual(sourceIds, ['ai_interview', 'csv_upload', 'ocr', 'xls'])
})

test('demo grade rows are generated for each source with comments preserved', () => {
  const rows = buildDemoGradeSourceRows('ocr')

  assert.ok(rows.length >= 2)
  assert.ok(rows.every((row) => row.comment))
  assert.equal(rows[0].source, 'ocr')
})

test('grade completion message is generated for student portal messages', () => {
  const message = buildGradeCompletionMessage({
    studentName: 'Ava Chen',
    teacherName: 'Ms. Rivera',
    className: 'Biology 201',
    grade: 'A-',
    source: 'ai_interview',
    comment: 'Strong rubric alignment and thoughtful lab notes.',
  })

  assert.match(message.message, /A-/)
  assert.match(message.message, /Biology 201/)
  assert.equal(message.source, 'ai_interview')
  assert.equal(normalizeGradebookSourceName('AI Interview'), 'ai_interview')
})

test('gradebook supports reviewed voice entry and an explicit default with exceptions', () => {
  assert.ok(GRADE_ENTRY_METHODS.some((method) => method.id === 'voice_response'))
  const voiceRows = parseVoiceGradeResponses('Ava Chen | A- | Clear explanation\nMarcus Hill - B+ - Revise citations')
  assert.equal(voiceRows.length, 2)
  const applied = applyDefaultGradeWithExceptions({
    students: [{ id: '1', name: 'Ava Chen' }, { id: '2', name: 'Marcus Hill' }],
    defaultGrade: 'B', defaultComment: 'Complete work received.', exceptionsText: 'Ava Chen | A | Excellent synthesis',
  })
  assert.equal(applied.students[0].grade, 'A')
  assert.equal(applied.students[1].grade, 'B')
  assert.equal(applied.students[0].source, 'default_exception')
})

test('curve and relative understanding analysis stay reviewable and aggregate', () => {
  const students = [{ id: '1', name: 'Ava', grade: 'B' }, { id: '2', name: 'Marcus', grade: 'C+' }]
  const curve = buildCurvePreview({ students, adjustment: 0.4 })
  assert.equal(curve.changes.length, 2)
  const index = buildRelativeUnderstandingIndex(students)
  assert.equal(index.coverage, 100)
  assert.match(index.guardrail, /not a student ranking/i)
})
