import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// The interactive demo shell lives in src/ at the repository root. Its render module needs a browser document, so this
// reads its source (no import leaves this package). The banner was removed in step 8.78.7; these tests keep it out.
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const render = read('../../../src/app-render.js')

test('the interactive demo shell shows no Frozen studio banner (step 8.78.7)', () => {
  assert.doesNotMatch(render, /FROZEN_STUDIO_BANNER|frozen-banner|Frozen studio/)
})

test('the banner stays off the root marketing pages', () => {
  for (const file of ['main.js', 'marketing-main.js', 'landing-view.js', 'marketing-view.js']) {
    assert.doesNotMatch(read(`../../../src/${file}`), /FROZEN_STUDIO_BANNER|frozen-banner/, `${file} must not show the studio banner`)
  }
})
