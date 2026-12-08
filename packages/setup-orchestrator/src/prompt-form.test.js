import test from 'node:test'
import assert from 'node:assert/strict'

import { promptFormHtml as render } from './prompt-form.js'

// The caller supplies shared-ui's escapeHtml; this stands in for it so the module is tested without a dependency.
const escapeFor = (value) => String(value ?? '').split('<').join('&lt;').split('>').join('&gt;').split('"').join('&quot;')
const promptFormHtml = (prompt) => render(prompt, escapeFor)

const base = { moduleTitle: 'Catalog', label: 'Which term starts first?' }

test('a free answer is named by the question text', () => {
  const out = (promptFormHtml({ ...base, kind: 'text', placeholder: 'Fall 2027' }))
  const id = out.match(/<h2 id="([^"]+)">Which term starts first\?<\/h2>/)?.[1]
  assert.ok(id, 'the question has an id')
  assert.match(out, new RegExp(`<input[^>]*aria-labelledby="${id}"`))
})

test('choices are a fieldset with the question as its legend', () => {
  const out = (promptFormHtml({ ...base, kind: 'choice', options: [{ value: 'a', label: 'Fall' }, { value: 'b', label: 'Spring' }] }))
  assert.match(out, /<fieldset[^>]*><legend><h2>Which term starts first\?<\/h2><\/legend>/)
  assert.equal((out.match(/type="radio"/g) || []).length, 2)
})

test('the question text is escaped', () => {
  const out = (promptFormHtml({ ...base, label: '<img src=x onerror=1>', kind: 'text' }))
  assert.doesNotMatch(out, /<img/)
})
