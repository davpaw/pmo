import test from 'node:test'
import assert from 'node:assert/strict'
import { createHarness } from './test-harness.js'

const stageAndPublish = async (h, rows) => {
  const staged = await h.call('admin-1', 'POST', '/v1/platform/imports', { body: { entity: 'courses', rows } })
  assert.equal(staged.status, 201, JSON.stringify(staged.body))
  const done = await h.call('steward-1', 'POST', `/v1/platform/imports/${staged.body.import.id}/publish`, { body: { rationale: 'Counts match the file.' } })
  assert.equal(done.status, 200, JSON.stringify(done.body))
  return staged.body.import
}

test('a long Markdown course description, its declared format and its language survive staging and publication unchanged', async () => {
  const h = createHarness()
  const paragraph = 'Limits, continuity and **derivatives** of functions of one variable.\n\n- first\n- second\n\n> A quote.\n\n'
  const description = `# Calculus\n\n${paragraph.repeat(40)}`.trim()
  assert.ok(description.length > 3000 && description.length < 8000)
  const staged = await stageAndPublish(h, [
    { course_code: 'MATH 0220', title: 'Calculus 1', credits: '4', subject: 'MATH', description, description_format: 'Markdown', description_language: 'en-US' },
    { course_code: 'ART 100', title: 'Studio Art', credits: '3', subject: 'ART', description: 'Draw and paint.', description_format: '', description_language: '' },
    { course_code: 'HIS 100', title: 'History', credits: '3', subject: 'HIS' },
    { course_code: 'BIO 100', title: 'Biology', credits: '3', subject: 'BIO', description: 'Cells.', description_format: 'html' },
  ])
  assert.equal(staged.summary.accepted, 4, JSON.stringify(staged.summary))
  const rows = Object.fromEntries(h.api.imports.datasetRows('courses').map((row) => [row.course_code, row]))
  assert.equal(rows['MATH 0220'].description, description, 'nothing is cut, collapsed or rewritten')
  assert.equal(rows['MATH 0220'].description_format, 'Markdown', 'the declared format is stored as the source wrote it; the readers recognise the spelling')
  assert.equal(rows['MATH 0220'].description_language, 'en-US')
  assert.equal(rows['ART 100'].description_format ?? '', '', 'no format is invented for a description whose source said nothing')
  assert.equal(rows['HIS 100'].description ?? '', '', 'a missing description stays missing')
  assert.equal(rows['BIO 100'].description_format, 'html', 'an unlisted format is kept as written, never coerced; the reader treats it as literal text')
})

test('a description beyond the stated bound is refused with its row and column, never silently cut', async () => {
  const h = createHarness()
  const staged = await h.call('admin-1', 'POST', '/v1/platform/imports', { body: { entity: 'courses', rows: [{ course_code: 'X 1', title: 'Fine', credits: '1' }, { course_code: 'X 2', title: 'Long', credits: '1', description: 'a'.repeat(8001) }] } })
  assert.equal(staged.status, 400)
  assert.equal(staged.body.error.code, 'IMPORT_INVALID')
  assert.match(staged.body.error.message, /Row 2: description is longer than 8000/)
  assert.equal(JSON.stringify(staged.body).includes('aaaa'), false, 'the value is never echoed')
  const exact = await h.call('admin-1', 'POST', '/v1/platform/imports', { body: { entity: 'courses', rows: [{ course_code: 'X 3', title: 'Exact', credits: '1', description: 'a'.repeat(8000) }] } })
  assert.equal(exact.status, 201)
})
