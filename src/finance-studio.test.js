import test from 'node:test'
import assert from 'node:assert/strict'
import { FINANCE_STUDIO_VIEWS, renderFinanceStudio } from './finance-studio.js'

test('finance studio prioritizes student decisions, exceptions, and automation', () => {
  assert.deepEqual(FINANCE_STUDIO_VIEWS.map((view) => view.id), ['student', 'exceptions', 'operations'])
  const html = renderFinanceStudio({ escapeHtml: String })
  assert.match(html, /Your next best action/)
  assert.match(html, /AI explanation, not pressure/)
})
