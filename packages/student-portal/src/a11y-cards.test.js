import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('./main.js', import.meta.url), 'utf8')

// Opening tags of HTML elements written in main.js template markup.
const openingTags = () => source.match(/<[a-z][a-z0-9-]*\s[^<>]*?>/g) || []

test('no element in main.js markup declares aria-label more than once', () => {
  const duplicates = openingTags().filter((tag) => (tag.match(/\saria-label=/g) || []).length > 1)
  assert.deepEqual(duplicates, [])
})

test('every role="button" open-widget target is a <button> or has keyboard activation', () => {
  const targets = openingTags().filter((tag) => tag.includes('data-action="open-widget"'))
  assert.ok(targets.length > 0, 'expected open-widget targets in main.js')

  const roleButtons = targets.filter((tag) => !tag.startsWith('<button') && /\srole="button"/.test(tag))
  assert.ok(roleButtons.length >= 2, 'expected the needs-attention and module status cards')

  for (const tag of roleButtons) {
    assert.match(tag, /\stabindex="0"/, `focusable: ${tag}`)
    const labels = tag.match(/\saria-label="([^"]*)"/g) || []
    assert.equal(labels.length, 1, `one aria-label: ${tag}`)
    assert.match(labels[0], /aria-label="Open /, `label begins with Open: ${tag}`)
    assert.doesNotMatch(tag, /aria-live=/, `no aria-live on an actionable card: ${tag}`)
  }

  // The delegated open-widget binding activates role="button" targets on Enter and Space.
  const start = source.indexOf(`document.querySelectorAll('[data-action="open-widget"]').forEach(`)
  assert.ok(start >= 0, 'open-widget binding exists')
  const binding = source.slice(start, start + 1200)
  assert.match(binding, /addEventListener\('keydown'/)
  assert.match(binding, /event\.key === 'Enter'/)
  assert.match(binding, /event\.key === ' '/)
  assert.match(binding, /button\.click\(\)/)
})
