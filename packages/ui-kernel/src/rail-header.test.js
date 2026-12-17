import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DEFAULT_HEADER_LAYOUT, HEADER_LAYOUTS } from './part.js'
import { createHost, defineModule, html, renderAppHtml, roleOf } from './index.js'
import { initialHostPreferences } from './preferences.js'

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

// Step 8.2.16: the brand bar holds the brand only; the rail holds the cards, navigation, session tools and display choices.
const railOf = out => out.slice(out.indexOf('<aside class="ds-rail"'), out.indexOf('</aside>', out.indexOf('<aside class="ds-rail"')))
const barOf = out => out.slice(out.indexOf('<header class="brand-bar"'), out.indexOf('</header>', out.indexOf('<header class="brand-bar"')))

test('the brand bar is the brand and nothing else, with Ed in the brand red token', () => {
  const out = render([mod('bb-advisor', 'advisor', 'inbox'), mod('bb-auditor', 'auditor', 'log')])
  const bar = barOf(out)
  assert.match(bar, /Higher<span class="ed">Ed<\/span>/)
  assert.doesNotMatch(bar, /<(a|button|input|select|summary|form|nav)\b|tabindex|data-action/)
  assert.equal(count(out, /class="brand-bar"/g), 1)
  assert.ok(out.indexOf('class="brand-bar"') < out.indexOf('<aside class="ds-rail"'), 'the bar comes before the rail')
  const css = readFileSync(new URL('./style.css', import.meta.url), 'utf8')
  assert.match(css, /--brand-red: var\(--danger\)/)
  assert.match(css, /\.brand-bar \.ed \{ color: var\(--brand-red\); \}/)
  assert.match(css, /\.brand-bar \{[^}]*position: sticky;[^}]*inline-size: 100%/)
})

const luminance = hex => { const [r, g, b] = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const ratio = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05) }

test('the brand red is the danger token, and it is at least 4.5 to 1 on the bar background in every theme', () => {
  const tokens = readFileSync(new URL('../../shared-personalization/src/tokens.css', import.meta.url), 'utf8')
  const themes = [...tokens.matchAll(/:root(?:,\s*:root)?\[data-theme='(\w+)'\]\s*\{([^}]*)\}/g)]
  assert.deepEqual(themes.map(match => match[1]).sort(), ['access', 'daylight', 'midnight'])
  for (const [, theme, block] of themes) {
    const token = name => block.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'i'))[1]
    assert.ok(ratio(token('danger'), token('surface-1')) >= 4.5, `${theme}: Ed on the bar ${ratio(token('danger'), token('surface-1')).toFixed(2)}:1`)
  }
})

test('the rail starts with the institution card and the person card, then the routes; the ask box opens the main column (8.2.20)', () => {
  const out = render([mod('rc-advisor', 'advisor', 'inbox')])
  const rail = railOf(out)
  const order = ['class="rail-portal"', 'class="rail-person"', 'data-route="inbox"', 'class="ds-demo-bar"'].map(part => rail.indexOf(part))
  assert.ok(order.every(position => position > 0) && order.every((position, index) => !index || order[index - 1] < position), `rail order ${order}`)
  assert.doesNotMatch(rail.slice(0, rail.indexOf('</aside>')), /class="ds-ask"/, 'the rail holds no ask box any more')
  const main = out.slice(out.indexOf('<main class="ds-main"'))
  assert.ok(main.indexOf('class="ask-first"') > 0 && main.indexOf('class="ask-first"') < main.indexOf('<h1>'), 'the ask box comes before the screen heading in the main column')
  assert.match(rail, /<p class="eyebrow">Opening portal<\/p>/)
  assert.match(rail, /rail-portal__name">University of Pittsburgh</)
  assert.match(rail, /<span class="rail-who__name">/)
  const css = readFileSync(new URL('./style.css', import.meta.url), 'utf8')
  assert.match(css, /--rail-institution-size: 1\.75rem/)
  assert.match(css, /\.rail-portal__name \{[^}]*font-size: var\(--rail-institution-size\)/)
})

test('the rail text is a message in both languages and the display choices are on the Preferences page, not in the rail or the header (8.2.37)', () => {
  const store = createHost({ modules: [mod('rt-advisor', 'advisor', 'inbox')], clock, preferences: initialHostPreferences({ language: 'es-US' }, 'daylight', 'es-US') })
  const rail = railOf(renderAppHtml(store.getState(), store.meta))
  assert.match(rail, /Portal de entrada/)
  assert.match(rail, /Universidad de Pittsburgh/)
  assert.match(rail, /data-action="open-preferences" >Preferencias<\/button>/)
  for (const id of ['wide-theme-select', 'wide-language-select', 'wide-text-size-select', 'wide-motion-select']) assert.ok(!rail.includes(`id="${id}"`), `${id} left the rail`)
  assert.doesNotMatch(rail, /rail-prefs"|rail-prefs-menu|<select id="[^"]*(language|text-size|theme)-select/)
  assert.doesNotMatch(barOf(renderAppHtml(store.getState(), store.meta)), /select|summary/)
})

test('the scenario (view-as) choice is in the rail when there is more than one role, never in the header', () => {
  const one = render([mod('vs-advisor', 'advisor', 'inbox')])
  assert.doesNotMatch(railOf(one), /rail-role-select/)
  const two = render([mod('vs2-advisor', 'advisor', 'inbox'), mod('vs2-auditor', 'auditor', 'log')])
  assert.match(railOf(two), /<select id="rail-role-select"/)
  assert.doesNotMatch(barOf(two), /select/)
})

test('the scenario choice and Reset demo are rendered only in a prototype or demonstration host (8.2.17)', () => {
  const store = createHost({ modules: [mod('sc-advisor', 'advisor', 'inbox'), mod('sc-auditor', 'auditor', 'log')], clock })
  assert.equal(store.meta.mode, 'demo')
  const demo = railOf(renderAppHtml(store.getState(), store.meta))
  assert.match(demo, /<select id="rail-role-select"/)
  assert.match(demo, /id="rail-reset"[^>]*data-action="reset"|data-action="reset"[^>]*id="rail-reset"/)
  assert.doesNotMatch(barOf(renderAppHtml(store.getState(), store.meta)), /select|reset/)
  for (const mode of ['platform', 'production', '']) {
    const meta = { ...store.meta, mode }
    for (const runtime of [{}, { debugMode: true, uatMode: true }]) {
      const out = railOf(renderAppHtml({ ...store.getState(), runtime: { ...store.getState().runtime, ...runtime } }, meta))
      assert.doesNotMatch(out, /rail-role-select/, `mode "${mode}" ${JSON.stringify(runtime)}`)
      assert.doesNotMatch(out, /data-action="reset"/, `mode "${mode}"`)
    }
  }
})

test('the scenario choice and Reset demo are messages in both languages', () => {
  const store = createHost({ modules: [mod('sm-advisor', 'advisor', 'inbox'), mod('sm-auditor', 'auditor', 'log')], clock, preferences: initialHostPreferences({ language: 'es-US' }, 'daylight', 'es-US') })
  const rail = railOf(renderAppHtml(store.getState(), store.meta))
  assert.match(rail, /Ver como/)
  assert.match(rail, /Restablecer demostración/)
})

test('a host view renders the same brand bar and rail, and keeps the compact top bar for narrow screens', () => {
  const view = { id: 'overview', label: 'All roles', audience: ['institution-admin'], view: () => html`<h1>Overview</h1>` }
  const store = createHost({ modules: [mod('hv-advisor', 'advisor', 'inbox'), mod('hv-auditor', 'auditor', 'log')], clock, hostViews: [view] })
  store.openHostView('overview')
  const out = renderAppHtml(store.getState(), store.meta)
  assert.match(out, /class="brand-bar"/)
  assert.match(out, /<aside class="ds-rail"/)
  assert.match(railOf(out), /rail-portal/)
  assert.match(railOf(out), /<option value="view:overview" selected>/)
  assert.match(out, /rail-narrow/)
  assert.equal(count(out, /id="main"/g), 1)
  const ids = [...out.matchAll(/ id="([^"]+)"/g)].map(match => match[1])
  assert.deepEqual(ids.filter((id, index) => ids.indexOf(id) !== index), [])
})
