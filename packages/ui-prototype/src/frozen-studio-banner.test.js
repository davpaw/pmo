import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// The root app role studios live in src/ at the repository root. Their render
// module needs a browser document, so this reads its source (no import leaves
// this package). Removing the banner from the studios fails these tests.
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const render = read('../../../src/app-render.js')

test('the role studio banner text is defined once and uses the frozen vocabulary', () => {
  const defs = [...render.matchAll(/export const FROZEN_STUDIO_BANNER_TEXT =\s*'([^']+)'/g)]
  assert.equal(defs.length, 1)
  const text = defs[0][1]
  assert.match(text, /^Frozen studio\./)
  assert.match(text, /No new features/)
  assert.match(text, /not shown to buyers/)
  assert.match(text, /suite \(ui-suite\)/)
})

test('the studio shell renders the banner through the escaping template', () => {
  assert.match(render, /id="frozen-banner"[^>]*role="note"[^>]*>\$\{FROZEN_STUDIO_BANNER_TEXT\}</)
  assert.doesNotMatch(render, /raw\(FROZEN_STUDIO_BANNER_TEXT\)/)
})

test('the banner stays off the root marketing pages', () => {
  for (const file of ['main.js', 'marketing-main.js', 'landing-view.js', 'marketing-view.js']) {
    assert.doesNotMatch(read(`../../../src/${file}`), /FROZEN_STUDIO_BANNER|frozen-banner/, `${file} must not show the studio banner`)
  }
})
