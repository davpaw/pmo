import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { FROZEN_BANNER_TEXT, installFrozenBanner } from './frozen-banner.js'

const fakeDocument = () => {
  const made = []
  const host = { id: 'app', parentNode: { insertBefore: (el) => made.push(el) } }
  return {
    made,
    getElementById: (id) => (id === 'app' ? host : made.find((el) => el.id === id) || null),
    createElement: () => ({ attrs: {}, setAttribute(k, v) { this.attrs[k] = v } }),
  }
}

test('the ui-prototype banner uses the frozen vocabulary and names the demo surface', () => {
  assert.match(FROZEN_BANNER_TEXT, /^Frozen prototype\./)
  assert.match(FROZEN_BANNER_TEXT, /No new features/)
  assert.match(FROZEN_BANNER_TEXT, /not shown to buyers/)
  assert.match(FROZEN_BANNER_TEXT, /suite \(ui-suite\)/)
})

test('installFrozenBanner writes the text once as text, not markup', () => {
  const doc = fakeDocument()
  const banner = installFrozenBanner(doc)
  installFrozenBanner(doc)
  assert.equal(doc.made.length, 1)
  assert.equal(banner.textContent, FROZEN_BANNER_TEXT)
  assert.equal(banner.attrs.role, 'note')
  assert.equal(installFrozenBanner({ getElementById: () => null }), null)
})

test('the entry point installs the banner (removing it fails this test)', () => {
  const main = readFileSync(new URL('./main.js', import.meta.url), 'utf8')
  assert.match(main, /import \{ installFrozenBanner \} from '\.\/frozen-banner\.js'/)
  assert.match(main, /^installFrozenBanner\(\)/m)
})
