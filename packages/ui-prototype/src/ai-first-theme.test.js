import test from 'node:test'
import assert from 'node:assert/strict'
import { PRESETS, DEFAULT_PRESET, hexToRgb, checkTheme, contrast, getLucky, createThemeStore, deriveTokens, themeVars, presetTheme } from './ai-first-theme.js'

test('contrast follows the WCAG formula', () => {
  assert.equal(contrast('#000000', '#ffffff').toFixed(1), '21.0')
  assert.equal(contrast('#777777', '#777777'), 1)
})

test('Midnight is the default and every preset passes the contrast rules', () => {
  assert.equal(DEFAULT_PRESET, 'midnight')
  assert.ok(Object.keys(PRESETS).length >= 5)
  for (const id of Object.keys(PRESETS)) assert.equal(checkTheme(presetTheme(id)).ok, true, `${id} fails: ${JSON.stringify(checkTheme(presetTheme(id)).failures)}`)
})

test('the contrast guard names what fails', () => {
  const bad = { ...presetTheme('midnight'), text: '#2a3550' }
  const result = checkTheme(bad)
  assert.equal(result.ok, false)
  assert.ok(result.failures.some((f) => f.label === 'text-on-background'))
  const lowAccent = { ...presetTheme('daylight'), accent: '#f0f0f0' }
  assert.ok(checkTheme(lowAccent).failures.some((f) => f.id === 'accent-bg'))
})

test('derived muted text and control borders always pass against the panel', () => {
  for (const id of Object.keys(PRESETS)) {
    const d = deriveTokens(presetTheme(id))
    assert.ok(contrast(d.muted, d.panel) >= 4.5)
    assert.ok(contrast(d.border, d.panel) >= 3)
  }
})

test('Get lucky: 1,000 seeds all pass contrast, and a seed reproduces its theme', () => {
  const seen = new Set()
  for (let seed = 1; seed <= 1000; seed += 1) {
    const { theme } = getLucky(seed)
    const check = checkTheme(theme)
    assert.equal(check.ok, true, `seed ${seed}: ${JSON.stringify(check.failures)}`)
    assert.ok(theme.scale >= 0.9 && theme.scale <= 1.25)
    seen.add(theme.accent + theme.bg)
  }
  assert.ok(seen.size > 900, 'seeds should give varied themes')
  assert.deepEqual(getLucky(42), getLucky(42))
})

test('theme store: presets, edits, Get lucky, undo and reset', () => {
  const store = createThemeStore()
  assert.equal(store.get().preset, 'midnight')
  assert.equal(store.get().canUndo, false)
  store.choosePreset('daylight')
  assert.equal(store.get().theme.bg, PRESETS.daylight.theme.bg)
  store.set({ accent: '#f0f0f0' })
  assert.equal(store.get().preset, null)
  assert.equal(store.get().check.ok, false, 'an edit that fails contrast is flagged, not blocked')
  store.lucky(7)
  assert.equal(store.get().seed, 7)
  assert.equal(store.get().check.ok, true)
  store.undo()
  assert.equal(store.get().theme.accent, '#f0f0f0')
  store.undo(); store.undo()
  assert.equal(store.get().preset, 'midnight')
  assert.equal(store.undo(), false)
  store.lucky(9); store.reset()
  assert.equal(store.get().preset, 'midnight')
  assert.equal(store.get().seed, null)
})

test('themeVars gives tokens only, with radius, density and scale', () => {
  const vars = themeVars({ ...presetTheme('plum') })
  assert.equal(vars['--radius'], '24px')
  assert.equal(vars['--density'], '1.25')
  assert.ok(Object.values(vars).every((v) => typeof v === 'string'))
})

const isRed = (hex) => { const [r, g, b] = hexToRgb(hex); return r > 150 && r > g * 1.4 && r > b * 1.4 }

test('brand red reads 4.5:1 on the bar and the page in every preset and for 1,000 Get lucky seeds, and stays red', () => {
  const themes = [...Object.keys(PRESETS).map((id) => presetTheme(id)), ...Array.from({ length: 1000 }, (_, i) => getLucky(i + 1).theme)]
  const values = new Set()
  for (const theme of themes) {
    const d = deriveTokens(theme)
    assert.ok(contrast(d.brandRed, d.panel) >= 4.5, `bar ${JSON.stringify(theme)}`)
    assert.ok(contrast(d.brandRed, d.bg) >= 4.5, `page ${JSON.stringify(theme)}`)
    assert.ok(isRed(d.brandRed), `${d.brandRed} should be red`)
    assert.equal(themeVars(theme)['--brand-red'], d.brandRed)
    values.add(d.brandRed)
  }
  assert.ok(values.size >= 2, 'light and dark themes get different reds')
})
