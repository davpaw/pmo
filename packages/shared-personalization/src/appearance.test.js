import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BACKGROUND_IMAGE_MAX_LENGTH, appearanceProperties, contrastRatio, isBackgroundImage, readableOn,
  validBackground, validCustom, validateCustomColors,
} from './appearance.js'
import { PREFERENCES_STORAGE_KEY, applyPreferences, readPreferences, storePreferences } from './preferences.js'

const good = { accent: '#1d4ed8', bg: '#ffffff', panel: '#f1f5f9', text: '#111827' }
const memory = (initial = {}) => { const data = new Map(Object.entries(initial)); return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value)), removeItem: key => data.delete(key) } }
const rootStub = () => { const attributes = new Map(), properties = new Map(); return { attributes, properties, setAttribute: (k, v) => attributes.set(k, v), removeAttribute: k => attributes.delete(k), style: { setProperty: (k, v) => properties.set(k, v), removeProperty: k => properties.delete(k) } } }
const PNG = 'data:image/png;base64,iVBORw0KGgo='

test('contrast follows WCAG 2: black on white is 21 and a colour on itself is 1', () => {
  assert.equal(Math.round(contrastRatio('#000000', '#ffffff')), 21)
  assert.equal(contrastRatio('#336699', '#336699'), 1)
  assert.throws(() => contrastRatio('red', '#ffffff'), TypeError)
})

test('readable text on any accent reaches 4.5:1', () => {
  for (const hex of ['#777777', '#1d4ed8', '#fde047', '#7c3aed', '#ff0000', '#00ff00', '#808000']) {
    assert.ok(contrastRatio(hex, readableOn(hex)) >= 4.5, hex)
  }
})

test('custom colours that pass are accepted and stored lower-case; each failing pair is named', () => {
  assert.deepEqual(validCustom({ ...good, accent: '#1D4ED8' }), good)
  const result = validateCustomColors({ ...good, text: '#cccccc' })
  assert.equal(result.ok, false)
  assert.deepEqual(result.issues.map(issue => `${issue.foreground}/${issue.background}`), ['text/bg', 'text/panel'])
  assert.equal(validCustom({ ...good, accent: '#f8fafc' }), null, 'an accent that vanishes on the page is refused')
})

test('custom colours reject missing, extra and malformed fields', () => {
  assert.equal(validCustom({ accent: '#1d4ed8' }), null)
  assert.equal(validCustom({ ...good, extra: '#000000' }), null)
  assert.equal(validCustom({ ...good, bg: 'white' }), null)
  assert.equal(validCustom('#ffffff'), null)
  assert.equal(validCustom(false), false)
})

test('with an image behind the page, text is also checked against the overlay over black and white', () => {
  assert.equal(validateCustomColors(good, { withImage: true }).ok, true)
  const marginal = { accent: '#1d4ed8', bg: '#ffffff', panel: '#ffffff', text: '#767676' }
  assert.equal(validateCustomColors(marginal).ok, true)
  assert.equal(validateCustomColors(marginal, { withImage: true }).ok, false)
})

test('a background is a bundled preset or an image data URL from the device, never a URL', () => {
  assert.equal(validBackground(false), false)
  assert.deepEqual(validBackground({ kind: 'preset', id: 'dawn' }), { kind: 'preset', id: 'dawn' })
  assert.equal(validBackground({ kind: 'preset', id: 'unknown' }), null)
  assert.deepEqual(validBackground({ kind: 'image', dataUrl: PNG }), { kind: 'image', dataUrl: PNG })
  for (const dataUrl of ['https://example.com/a.png', 'http://x/y.jpg', '//x/y.png', 'file:///a.png', 'javascript:alert(1)', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:text/html;base64,PGI+', 'data:image/png;base64,AAA")', PNG + ' x']) {
    assert.equal(validBackground({ kind: 'image', dataUrl }), null, dataUrl)
  }
  assert.equal(isBackgroundImage(`data:image/jpeg;base64,${'A'.repeat(BACKGROUND_IMAGE_MAX_LENGTH)}`), false, 'over the size limit')
  assert.equal(validBackground({ kind: 'image', dataUrl: PNG, extra: 1 }), null)
})

test('overrides are derived from the validated choice only', () => {
  const properties = appearanceProperties({ custom: good, background: { kind: 'image', dataUrl: PNG } })
  assert.equal(properties['--accent'], good.accent)
  assert.equal(properties['--bg-elev'], good.panel)
  assert.equal(properties['--on-accent'], readableOn(good.accent))
  assert.match(properties['--scrim'], /color-mix\(in srgb, #ffffff 90%, transparent\)/)
  assert.equal(properties['--preference-background-image'], `url("${PNG}")`)
  assert.deepEqual(appearanceProperties({ custom: false, background: { kind: 'preset', id: 'dawn' } }), {})
})

test('preferences store and read the new choices, with defaults when nothing is saved', () => {
  const storage = memory()
  assert.deepEqual([readPreferences({ storage }).density, readPreferences({ storage }).custom, readPreferences({ storage }).background], ['comfortable', false, false])
  const result = storePreferences({ density: 'compact', custom: good, background: { kind: 'preset', id: 'slate' } }, { storage })
  assert.equal(result.ok, true)
  const read = readPreferences({ storage })
  assert.equal(read.density, 'compact'); assert.deepEqual(read.custom, good); assert.deepEqual(read.background, { kind: 'preset', id: 'slate' })
})

test('an invalid patch changes nothing, and a stored invalid value falls back to the default, never to an unreadable page', () => {
  const storage = memory()
  assert.equal(storePreferences({ custom: { ...good, text: '#dddddd' } }, { storage }).ok, false)
  assert.equal(storePreferences({ background: { kind: 'image', dataUrl: 'https://x/y.png' } }, { storage }).ok, false)
  assert.equal(storePreferences({ density: 'huge' }, { storage }).ok, false)
  assert.equal(storage.getItem(PREFERENCES_STORAGE_KEY), null)
  storage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ version: 1, custom: { ...good, text: '#eeeeee' }, background: { kind: 'image', dataUrl: 'https://x/y.png' }, density: 'huge', textSize: 1.5 }))
  const read = readPreferences({ storage })
  assert.deepEqual([read.custom, read.background, read.density, read.textSize], [false, false, 'comfortable', 1.5])
})

test('reset clears each override', () => {
  const storage = memory()
  storePreferences({ custom: good, background: { kind: 'image', dataUrl: PNG } }, { storage })
  const reset = storePreferences({ custom: false, background: false, look: false }, { storage })
  assert.equal(reset.ok, true)
  assert.deepEqual([readPreferences({ storage }).custom, readPreferences({ storage }).background], [false, false])
})

test('applying preferences sets and removes the root properties and attributes', () => {
  const root = rootStub()
  applyPreferences({ custom: good, background: { kind: 'image', dataUrl: PNG }, density: 'compact' }, root)
  assert.equal(root.properties.get('--accent'), good.accent)
  assert.equal(root.attributes.get('data-background'), 'image')
  assert.equal(root.attributes.get('data-custom-theme'), 'true')
  assert.equal(root.attributes.get('data-density'), 'compact')
  applyPreferences({}, root)
  assert.equal(root.properties.has('--accent'), false); assert.equal(root.properties.has('--preference-background-image'), false)
  assert.equal(root.attributes.has('data-background'), false); assert.equal(root.attributes.has('data-custom-theme'), false)
  assert.equal(root.attributes.get('data-density'), 'comfortable')
})

test('applying refuses an unreadable custom choice instead of painting it', () => {
  const root = rootStub()
  applyPreferences({ custom: { ...good, text: '#eeeeee' } }, root)
  assert.equal(root.properties.has('--text'), false)
  assert.equal(root.attributes.has('data-custom-theme'), false)
})

test('the look field (8.2.18) keeps preset, radius, density and type scale, and refuses anything else', () => {
  const look = { preset: 'plum', radius: 24, density: 'spacious', scale: 1.1 }
  const stored = storePreferences({ look }, { storage: null, browser: {} })
  assert.equal(stored.ok, true)
  assert.deepEqual(stored.preferences.look, look)
  assert.equal(storePreferences({ look: false }, { storage: null, browser: {} }).preferences.look, false)
  assert.deepEqual(storePreferences({ look: { ...look, preset: null } }, { storage: null, browser: {} }).preferences.look.preset, null)
  for (const bad of [{ ...look, radius: 7 }, { ...look, density: 'huge' }, { ...look, scale: 2 }, { ...look, scale: 0.5 }, { ...look, scale: Number.NaN }, { ...look, preset: 'Not A Preset' }, { ...look, extra: 1 }, { radius: 8 }, 'plum', []]) {
    assert.equal(storePreferences({ look: bad }, { storage: null, browser: {} }).ok, false, JSON.stringify(bad))
  }
})

test('with nothing saved the look and the colours are off, so nothing changes until a theme is edited', () => {
  const preferences = readPreferences({ storage: null, browser: {} })
  assert.equal(preferences.look, false)
  assert.equal(preferences.custom, false)
})
