import test from 'node:test'
import assert from 'node:assert/strict'

import {
  GRADEBOOK_SOURCE_OPTIONS,
  buildDemoGradeSourceRows,
  buildGradeCompletionMessage,
  normalizeGradebookSourceName,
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
