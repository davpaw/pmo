import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { renderApplicationStatus } from './read-presenters.js'

// Step 8.9.16: the server now sends a document count, not the evidence references, to anyone outside the admissions office.
const state = { locale: 'en', preferences: { locale: 'en-US' } }
const render = (data) => toHtml(renderApplicationStatus(data, state))

test('the application status shows the document count from the trimmed response and never a reference', () => {
  const html = render({ found: true, stage: 'in-review', term: 'F26', documentCount: 2 })
  assert.match(html, /<dd>2<\/dd>/)
  assert.doesNotMatch(html, /transcript/)
})
test('the count still comes from the full office list, and is left out when neither is sent', () => {
  assert.match(render({ found: true, stage: 'in-review', documents: ['transcript-reference'] }), /<dd>1<\/dd>/)
  assert.doesNotMatch(render({ found: true, stage: 'in-review', documents: ['transcript-reference'] }), /transcript/)
  assert.doesNotMatch(render({ found: true, stage: 'in-review', term: 'F26' }), /Documents/)
})
