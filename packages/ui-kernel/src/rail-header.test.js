import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DEFAULT_HEADER_LAYOUT, HEADER_LAYOUTS } from './part.js'
import { createHost, defineModule, html, renderAppHtml, roleOf } from './index.js'

// Step 8.2.5: headerLayout 'rail' is the demo design from 768px; below that the compact header stays. Opt in per module.
const clock = () => new Date('2026-10-18T14:00:00Z')
const mod = (id, role, landing, extra = {}) => defineModule({ id, role: roleOf(role, landing), routes: [{ id: landing, label: 'Home', icon: 'H' }, { id: 'more', label: 'More', icon: 'M' }], views: { [landing]: () => html`<h1>${id} home</h1>`, more: () => html`<h1>${id} more</h1>` }, ...extra })
const render = modules => { const store = createHost({ modules, clock }); return renderAppHtml(store.getState(), store.meta) }
const count = (text, pattern) => [...text.matchAll(pattern)].length

test('rail is the default layout; the retired compact and standard desktop headers can no longer be named', () => {
  assert.deepEqual([...HEADER_LAYOUTS], ['rail'])
  assert.equal(DEFAULT_HEADER_LAYOUT, 'rail')
  for (const name of ['sideways', 'compact', 'standard']) assert.throws(() => mod('bad', 'advisor', 'inbox', { headerLayout: name }), /Unknown header layout/)
})

test('a rail module renders the demo bar, rail layout and ask box, and keeps the compact header for narrow screens', () => {
  const out = render([mod('rl-advisor', 'advisor', 'inbox', { headerLayout: 'rail' }), mod('rl-auditor', 'auditor', 'log')])
  assert.match(out, /class="ds-demo-bar"/)
  assert.match(out, /class="ds-shell"/)
  assert.match(out, /<aside class="ds-rail"/)
  assert.match(out, /class="ds-ask" data-form="ask"/)
  assert.match(out, /class="topbar compact-topbar"/)
  assert.match(out, /rail-narrow/)
  assert.match(out, /<h1>rl-advisor home<\/h1>/)
})

test('both headers can be in the page without repeating an id', () => {
  const out = render([mod('id-advisor', 'advisor', 'inbox', { headerLayout: 'rail' }), mod('id-auditor', 'auditor', 'log')])
  const ids = [...out.matchAll(/ id="([^"]+)"/g)].map(match => match[1])
  assert.deepEqual(ids.filter((id, index) => ids.indexOf(id) !== index), [])
  assert.equal(count(out, /id="main"/g), 1)
  assert.equal(count(out, /data-form="ask"/g), 2)
})

test('every route is a rail item and the ask box submits as the header does', () => {
  const out = render([mod('nav-advisor', 'advisor', 'inbox', { headerLayout: 'rail' })])
  assert.ok(count(out, /data-action="navigate" data-route="more"/g) >= 1)
  assert.match(out, /name="utterance"/)
})

test('a module that names no header option renders the rail layout, the same as one that names rail', () => {
  const plain = render([mod('plain-advisor', 'advisor', 'inbox')])
  for (const pattern of [/class="ds-demo-bar"/, /class="ds-shell"/, /<aside class="ds-rail"/, /rail-narrow/, /class="topbar compact-topbar"/, /<h1>plain-advisor home<\/h1>/]) assert.match(plain, pattern)
  assert.equal(count(plain, /id="main"/g), 1)
  assert.ok(!plain.includes('layout--compact'))
  assert.equal(plain.replaceAll('plain-', 'x-'), render([mod('plain-advisor', 'advisor', 'inbox', { headerLayout: 'rail' })]).replaceAll('plain-', 'x-'))
})

test('the compact header is only the narrow header: the stylesheet hides it from 768px', () => {
  const css = readFileSync(new URL('./style.css', import.meta.url), 'utf8')
  assert.match(css, /@media \(min-width: 768px\) \{\s*\.rail-narrow \{ display: none; \}/)
})

test('the stylesheet shows one header at a time, switching at 768px, with logical properties', () => {
  const css = readFileSync(new URL('./style.css', import.meta.url), 'utf8')
  const block = css.slice(css.indexOf("headerLayout 'rail'"))
  assert.match(block, /@media \(min-width: 768px\)[^}]*\.rail-narrow \{ display: none; \}/)
  assert.match(block, /@media \(max-width: 767\.98px\)/)
  assert.ok(!/(margin|padding|border)-(left|right)|\b(left|right):/.test(block), 'physical properties')
  assert.ok(!/#[0-9a-f]{3,8}\b/i.test(block), 'a hex colour')
})
