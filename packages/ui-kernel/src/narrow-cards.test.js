import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

// Step 4.8.13: at narrow widths and large text a card trims its padding (rem padding grows with text size), so a nested card keeps room for long words.
const css = readFileSync(new URL('./style.css', import.meta.url), 'utf8')
const block = css.match(/@media \(max-width: 52rem\) \{\s*\.card \{ padding: var\(--space-3\); \}[\s\S]*?\n\}/)?.[0] ?? ''

test('a card and a nested card use smaller padding below 52rem, with tokens only', () => {
  assert.ok(block, 'the narrow card rule is present')
  assert.match(block, /\.card \.card \{ padding: var\(--space-2\);/)
  assert.doesNotMatch(block, /#[0-9a-f]{3,8}\b|\d+px/i, 'tokens and rem only')
  assert.match(block, /overflow-wrap: break-word/, 'a word too long for any line still wraps instead of overflowing')
})
