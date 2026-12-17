import test from 'node:test'
import assert from 'node:assert/strict'
import { PRESETS, DEFAULT_PRESET, hexToRgb, checkTheme, contrast, getLucky, createThemeStore, deriveTokens, themeVars, presetTheme } from './theme-model.js'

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

test('the model reproduces the approved prototype: tokens, ratios and the seeded draw (golden values from 8.2.15)', () => {
  assert.deepEqual(themeVars(presetTheme('midnight')), { '--bg': '#0a1020', '--panel': '#141c30', '--panel-2': '#232b3e', '--text': '#e8edf7', '--muted': '#a4aab7', '--border': '#7e8594', '--hairline': '#363d50', '--accent': '#7aa7ff', '--accent-soft': '#283859', '--on-accent': '#000000', '--brand-red': '#f04842', '--radius': '12px', '--density': '1', '--scale': '1' })
  assert.deepEqual(themeVars(presetTheme('daylight')), { '--bg': '#f3f6fb', '--panel': '#ffffff', '--panel-2': '#efeff1', '--text': '#16213a', '--muted': '#616879', '--border': '#7f8593', '--hairline': '#dadbdf', '--accent': '#1d4ed8', '--accent-soft': '#d2dcf7', '--on-accent': '#ffffff', '--brand-red': '#d91812', '--radius': '12px', '--density': '1', '--scale': '1' })
  assert.equal(themeVars(presetTheme('contrast'))['--brand-red'], '#ee362f')
  assert.deepEqual(checkTheme(presetTheme('midnight')).rows.map((r) => [r.id, Number(r.ratio.toFixed(2))]), [['text', 16.15], ['text-panel', 14.44], ['muted', 7.28], ['button', 8.8], ['accent-bg', 7.94], ['accent-panel', 7.1], ['border', 4.58], ['brand-red', 4.61], ['brand-red-bg', 5.15]])
  assert.deepEqual(getLucky(42), { seed: 42, theme: { accent: '#c7460f', bg: '#f6faf9', panel: '#fcfdfd', text: '#131a18', radius: 8, density: 'compact', scale: 1.08 } })
})

test('a saved theme resumes in the store with its history empty and a gallery preset only when it is one', () => {
  const saved = createThemeStore({ theme: { ...presetTheme('plum'), accent: '#f0abfc' }, preset: null })
  assert.equal(saved.get().preset, null)
  assert.equal(saved.get().theme.accent, '#f0abfc')
  assert.equal(saved.get().canUndo, false)
  assert.equal(createThemeStore({ theme: presetTheme('forest'), preset: 'forest' }).get().preset, 'forest')
  assert.equal(createThemeStore({ theme: presetTheme('forest'), preset: 'nope' }).get().preset, null)
})

test('there is no seed control: the model exposes a seed only to reproduce a draw', () => {
  const store = createThemeStore()
  store.lucky(5)
  assert.equal(store.get().seed, 5)
})
