import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readPreferences, storePreferences } from '@highered/shared-personalization'
import { toHtml, PRESETS, presetTheme, checkTheme, contrast, deriveTokens, getLucky } from '@highered/shared-ui'
import { createThemeEditor, themeFromPreferences, themeProperties, applySavedTheme, storedTheme, THEME_EDIT_PROPERTIES } from './theme-editor.js'
import { renderPreferencesPage, renderPreferencesLink } from './theme-page.js'
import { SHELL_MESSAGES } from './shell-copy.js'

const memory = () => { const data = new Map(); return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value)), removeItem: (key) => data.delete(key), data } }
const rootStub = () => { const properties = new Map(), attributes = new Map(); return { properties, attributes, setAttribute: (k, v) => attributes.set(k, v), style: { setProperty: (k, v) => properties.set(k, v), removeProperty: (k) => properties.delete(k) } } }

/** An editor over a real preferences store, the way bootstrap wires it. */
const session = (initial = {}) => {
  const storage = memory()
  let preferences = readPreferences({ storage, browser: {}, institution: initial })
  const editor = createThemeEditor({
    read: () => preferences,
    save: (fields) => { const result = storePreferences(fields, { storage, browser: {}, institution: initial }); if (!result.ok) return false; preferences = result.preferences; return true },
  })
  return { storage, editor, saved: () => preferences }
}

test('existing packages render unchanged until a theme is edited: nothing saved sets no token and removes any left over', () => {
  const root = rootStub()
  for (const name of THEME_EDIT_PROPERTIES) root.style.setProperty(name, 'left-over')
  assert.deepEqual(applySavedTheme(readPreferences({ storage: null, browser: {} }), root), {})
  assert.equal(root.properties.size, 0, 'every editor token removed')
  assert.equal(root.attributes.has('data-theme'), false, 'the built-in theme is left alone')
  const { editor, saved } = session()
  editor.view()
  assert.equal(saved().custom, false); assert.equal(saved().look, false)
})

test('with nothing saved the editor starts from the preset that matches the built-in theme', () => {
  assert.equal(themeFromPreferences({ theme: 'midnight' }).preset, 'midnight')
  assert.equal(themeFromPreferences({ theme: 'access' }).preset, 'contrast')
  assert.deepEqual(themeFromPreferences({ theme: 'midnight' }).theme, presetTheme('midnight'))
})

test('a preset is saved per person in the preferences store and applied as tokens', () => {
  const { editor, saved, storage } = session()
  assert.equal(editor.choosePreset('plum'), true)
  assert.deepEqual(saved().custom, { accent: PRESETS.plum.theme.accent, bg: PRESETS.plum.theme.bg, panel: PRESETS.plum.theme.panel, text: PRESETS.plum.theme.text })
  assert.deepEqual(saved().look, { preset: 'plum', radius: 24, density: 'spacious', scale: 1 })
  assert.match(storage.getItem('highered-preferences-v1'), /"look"/)
  assert.doesNotMatch(storage.getItem('highered-preferences-v1'), /token|secret|key/i, 'only display choices are stored')
  const root = rootStub()
  const properties = applySavedTheme(saved(), root)
  assert.equal(root.properties.get('--accent'), PRESETS.plum.theme.accent)
  assert.equal(root.properties.get('--radius-md'), '20.4px')
  assert.equal(root.properties.get('--space-4'), '1.25rem', 'spacious spacing')
  assert.equal(root.attributes.get('data-theme'), 'midnight', 'a dark palette uses the dark base')
  assert.ok(Object.keys(properties).every((name) => THEME_EDIT_PROPERTIES.includes(name)))
  // A new session reads the same theme back.
  assert.equal(themeFromPreferences(saved()).preset, 'plum')
})

test('every edit is checked: a theme whose text fails 4.5 to 1 is refused with a plain notice and not saved', () => {
  const { editor, saved } = session()
  editor.choosePreset('daylight')
  const before = JSON.stringify(saved())
  editor.preview({ text: '#c8cfe0' })
  assert.equal(editor.view().check.ok, false, 'the live preview already shows the failure')
  assert.equal(editor.commit(), false)
  assert.equal(JSON.stringify(saved()), before, 'the failing theme was not saved')
  const view = editor.view()
  assert.equal(view.notice.kind, 'refused')
  assert.ok(view.notice.failures.some((row) => row.label === 'text-on-background' && row.ratio < 4.5 && row.min === 4.5))
  assert.equal(view.theme.text, PRESETS.daylight.theme.text, 'the last saved theme is back in the editor')
  const page = toHtml(renderPreferencesPage({ preferences: { language: 'en-US', locale: 'en-US' } }, view))
  assert.match(page, /role="alert"[^>]*>This theme was not saved because it is hard to read: Text on background: \d\.\d to 1, needs 4\.5 to 1/)
  assert.match(page, /Your last saved theme is still in use/)
})

test('a control pair that fails 3 to 1 is refused, and so is a pair the store itself rejects', () => {
  const { editor, saved } = session()
  editor.choosePreset('forest')
  editor.preview({ accent: '#13241c' })
  assert.ok(editor.view().check.failures.some((row) => row.min === 3))
  assert.equal(editor.commit(), false)
  assert.equal(saved().custom.accent, PRESETS.forest.theme.accent)
  const refusing = createThemeEditor({ read: () => readPreferences({ storage: null, browser: {} }), save: () => false })
  refusing.preview({ radius: 4 })
  assert.equal(refusing.commit(), false)
  assert.equal(refusing.view().notice.kind, 'refused')
  assert.deepEqual(refusing.view().notice.failures, [])
})

test('a passing edit is saved when it ends, previewed before, and undo steps back', () => {
  const { editor, saved } = session()
  editor.choosePreset('sandstone')
  editor.preview({ radius: 0 }); editor.preview({ radius: 4 })
  assert.equal(saved().look.radius, 8, 'nothing saved while the edit is in progress')
  assert.equal(editor.commit(), true)
  assert.equal(saved().look.radius, 4); assert.equal(saved().look.preset, null, 'an edited preset is no longer the preset')
  assert.equal(editor.view().notice.kind, 'saved')
  assert.equal(editor.undo(), true)
  assert.equal(saved().look.radius, 8); assert.equal(saved().look.preset, 'sandstone')
})

test('Get lucky always passes contrast, saves, and can be undone; reset clears the saved theme', () => {
  const { editor, saved } = session()
  editor.choosePreset('forest')
  for (let i = 0; i < 25; i += 1) { assert.equal(editor.lucky(), true); assert.equal(editor.view().check.ok, true) }
  assert.equal(checkTheme(themeFromPreferences(saved()).theme).ok, true)
  assert.equal(editor.view().canUndo, true)
  editor.undo()
  assert.equal(editor.view().check.ok, true)
  editor.reset()
  assert.equal(saved().custom, false); assert.equal(saved().look, false)
  assert.equal(editor.view().notice.kind, 'reset')
  assert.equal(editor.view().canUndo, false)
  const root = rootStub()
  applySavedTheme(saved(), root)
  assert.equal(root.properties.size, 0, 'reset puts the page back as it was')
})

test('sync picks up a change made elsewhere (another tab, a demo reset) but never interrupts an edit', () => {
  const storage = memory()
  let preferences = readPreferences({ storage, browser: {} })
  const editor = createThemeEditor({ read: () => preferences, save: (fields) => { const result = storePreferences(fields, { storage, browser: {} }); preferences = result.preferences; return result.ok } })
  editor.choosePreset('forest')
  editor.preview({ radius: 0 })
  editor.sync()
  assert.equal(editor.view().theme.radius, 0, 'the edit in progress is kept')
  editor.commit()
  // Another tab picks Plum.
  preferences = storePreferences({ custom: storedTheme(presetTheme('plum'), 'plum').custom, look: storedTheme(presetTheme('plum'), 'plum').look }, { storage, browser: {} }).preferences
  editor.sync()
  assert.equal(editor.view().preset, 'plum')
  assert.equal(editor.view().theme.accent, PRESETS.plum.theme.accent)
  // The demo reset clears it: the editor goes back to the built-in theme's preset (daylight is the default theme).
  preferences = storePreferences({ custom: false, look: false }, { storage, browser: {} }).preferences
  editor.sync()
  assert.equal(editor.view().preset, 'daylight')
})

test('the brand red is derived and kept above 4.5 to 1 on the bar and page: it shifts as the theme changes', () => {
  const reds = new Set()
  for (const theme of [...Object.keys(PRESETS).map(presetTheme), ...Array.from({ length: 300 }, (_, i) => getLucky(i + 1).theme)]) {
    const { '--brand-red': red, '--surface-1': bar, '--bg': page } = themeProperties(theme)
    assert.ok(contrast(red, bar) >= 4.5 && contrast(red, page) >= 4.5, `${red} on ${bar} / ${page}`)
    reds.add(red)
  }
  assert.ok(reds.size > 2, 'the red moves with the theme')
  // A theme whose text colour is edited to fail the guard shifts the red until it passes, rather than keeping a failing one.
  const dark = { ...presetTheme('midnight'), panel: '#2a0a0a', bg: '#1a0505' }
  assert.ok(contrast(deriveTokens(dark).brandRed, '#2a0a0a') >= 4.5)
})

test('Get lucky with a seed is reproducible, announces politely, and every seed passes contrast', () => {
  const a = session(); const b = session()
  a.editor.lucky(1234); b.editor.lucky(1234)
  assert.deepEqual(a.editor.view().theme, b.editor.view().theme, 'the same seed gives the same theme')
  assert.equal(a.editor.view().notice.kind, 'lucky')
  assert.deepEqual(a.editor.view().theme, getLucky(1234).theme)
  for (let seed = 1; seed <= 1000; seed += 1) { assert.equal(a.editor.lucky(seed), true, `seed ${seed} saves`); assert.equal(a.editor.view().check.ok, true) }
  const before = a.editor.view().theme
  a.editor.lucky(99999); assert.notDeepEqual(a.editor.view().theme, before)
  a.editor.undo(); assert.deepEqual(a.editor.view().theme, before, 'undo returns to the previous theme')
  for (const [language, text] of [['en-US', /random theme is applied and saved/], ['es-US', /tema aleatorio nuevo/]]) {
    a.editor.lucky(5)
    const page = toHtml(renderPreferencesPage({ preferences: { language, locale: language } }, a.editor.view()))
    assert.match(page, /role="status" aria-live="polite"/); assert.match(page, text)
  }
})

test('the page has presets, the four colours, radius, density, type scale, Get lucky, Undo and Reset, and no seed field', () => {
  const { editor } = session()
  const state = { preferences: { language: 'en-US', locale: 'en-US' } }
  const page = toHtml(renderPreferencesPage(state, editor.view()))
  for (const id of Object.keys(PRESETS)) assert.match(page, new RegExp(`data-action="theme-preset" data-id="${id}"`))
  for (const id of ['tok-accent', 'tok-bg', 'tok-panel', 'tok-text', 'tok-radius', 'tok-density', 'tok-scale']) assert.match(page, new RegExp(`id="${id}"`))
  for (const action of ['theme-lucky', 'theme-undo', 'theme-reset']) assert.match(page, new RegExp(`data-action="${action}"`))
  assert.doesNotMatch(page, /seed/i)
  assert.match(page, /<h1 id="prefs-h"/)
  assert.equal((page.match(/<h1/g) || []).length, 1)
  assert.match(page, /disabled/, 'Undo is disabled with nothing to undo')
  assert.match(toHtml(renderPreferencesLink(state, { open: true })), /aria-current="page"/)
})

test('the page and its copy are in en-US and es-US with the same keys, and the page uses no hex colours or fragments', () => {
  const keys = (language) => Object.keys(SHELL_MESSAGES[language]).filter((key) => key.startsWith('prefs.')).sort()
  assert.deepEqual(keys('es-US'), keys('en-US'))
  assert.ok(keys('en-US').length > 30)
  const { editor } = session()
  const es = toHtml(renderPreferencesPage({ preferences: { language: 'es-US', locale: 'es-US' } }, editor.view()))
  assert.match(es, /Probar suerte/); assert.match(es, /Radio de las esquinas/); assert.match(es, /Luz del día/)
  assert.doesNotMatch(es, /Get lucky|Corner radius/)
  const css = readFileSync(new URL('./style.css', import.meta.url), 'utf8')
  const block = css.slice(css.indexOf('The Preferences page and theme editor (8.2.18'))
  assert.ok(block.length > 500)
  assert.ok(!/#[0-9a-f]{3,8}\b/i.test(block), 'a hex colour in the theme editor styles')
  assert.ok(!/(margin|padding|inset|border)-(left|right)\b|\btext-align: (left|right)/.test(block), 'physical left/right in the theme editor styles')
})

test('storedTheme gives exactly the two preference fields and lower-cases the colours', () => {
  const stored = storedTheme({ ...presetTheme('daylight'), accent: '#ABCDEF' }, 'daylight')
  assert.deepEqual(Object.keys(stored), ['custom', 'look'])
  assert.equal(stored.custom.accent, '#abcdef')
})
