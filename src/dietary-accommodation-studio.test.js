import assert from 'node:assert/strict'
import test from 'node:test'
import { renderDietaryAccommodationStudio } from './dietary-accommodation-studio.js'

test('dietary review shows the service need boundary and escapes status text', () => {
  const html = renderDietaryAccommodationStudio({ escapeHtml: (value) => String(value).replaceAll('<', '&lt;'), request: { status: '<pending>' } })
  assert.match(html, /Review the dining need, not a diagnosis/)
  assert.match(html, /&lt;pending>/)
  assert.doesNotMatch(html, /<pending>/)
})
