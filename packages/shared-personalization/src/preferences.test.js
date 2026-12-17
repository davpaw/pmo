import test from 'node:test'
import assert from 'node:assert/strict'
import { PREFERENCES_STORAGE_KEY as KEY, GLOBAL_THEME_STORAGE_KEY as OLD, readPreferences, storePreferences, applyPreferences, readGlobalTheme, storeGlobalTheme } from './index.js'
const storage = () => { const map = new Map(); return { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), removeItem: key => map.delete(key) } }
const read = options => readPreferences({ storage: null, browser: {}, ...options })

test('documented defaults, field precedence and canonical locale/time zone', () => {
  assert.deepEqual(read(), { language: 'en-US', locale: 'en-US', timeZone: 'UTC', dir: 'ltr', theme: 'daylight', textSize: 1, reducedMotion: false, density: 'comfortable', custom: false, background: false, look: false })
  const s = storage()
  const options = { storage: s, browser: { language: 'es-MX', locale: 'es-MX', timeZone: 'America/Chicago', reducedMotion: true }, institution: { language: 'en-US', locale: 'en-GB', theme: 'midnight' } }
  assert.equal(readPreferences(options).language, 'en-US')
  assert.equal(readPreferences(options).timeZone, 'America/Chicago')
  const result = storePreferences({ language: 'es-us', locale: 'fr-fr', textSize: 1.5 }, options)
  assert.equal(result.ok, true); assert.equal(result.persisted, true)
  assert.deepEqual(readPreferences(options), { language: 'es-US', locale: 'fr-FR', timeZone: 'America/Chicago', dir: 'ltr', theme: 'midnight', textSize: 1.5, reducedMotion: true, density: 'comfortable', custom: false, background: false, look: false })
  assert.deepEqual(JSON.parse(s.getItem(KEY)), { version: 1, language: 'es-US', locale: 'fr-FR', textSize: 1.5 }, 'defaults are not accidentally saved as user overrides')
  assert.equal(readPreferences({ ...options, institution: { ...options.institution, theme: 'access' } }).theme, 'access')
})

test('legacy themes migrate without read writes; old and new theme writers stay compatible', () => {
  const s = storage(); s.setItem(OLD, 'midnight')
  assert.equal(read({ storage: s }).theme, 'midnight'); assert.equal(s.getItem(KEY), null)
  assert.equal(storePreferences({ locale: 'es-US' }, { storage: s }).ok, true)
  assert.equal(readGlobalTheme(s), 'midnight')
  assert.equal(storeGlobalTheme('midnight', s), true); assert.equal(read({ storage: s }).theme, 'midnight')
  assert.equal(storePreferences({ theme: 'access' }, { storage: s }).ok, true); assert.equal(s.getItem(OLD), 'access')
  assert.equal(storeGlobalTheme('daylight', s), true); assert.equal(s.getItem(OLD), null); assert.equal(read({ storage: s }).theme, 'daylight'); assert.equal(readGlobalTheme(s), '')
  assert.equal(storeGlobalTheme('bad', s), false)
  storeGlobalTheme('midnight', s)
  s.setItem(OLD, 'access') // The opening portal still writes the legacy key directly.
  assert.equal(readGlobalTheme(s), 'access'); assert.equal(read({ storage: s }).theme, 'access')
  storePreferences({ textSize: 1.25 }, { storage: s })
  assert.equal(read({ storage: s }).theme, 'access')
  s.removeItem(OLD) // A legacy surface selected daylight.
  assert.equal(readGlobalTheme(s), ''); assert.equal(read({ storage: s }).theme, 'daylight')
  const restored = storage(); restored.setItem(KEY, JSON.stringify({ version: 1, theme: 'midnight' }))
  assert.equal(read({ storage: restored }).theme, 'midnight', 'an object restored without a legacy key remains valid')
})

test('invalid persisted fields fall back individually; invalid writes are atomic and blocked storage is usable', () => {
  const s = storage(); s.setItem(KEY, JSON.stringify({ version: 1, language: '<script>', locale: 'bad_locale', timeZone: 'Not/AZone', theme: 'unknown', textSize: 100, reducedMotion: 'false', dir: 'sideways' }))
  assert.deepEqual(read({ storage: s }), read())
  for (const patch of [{ textSize: 0 }, { token: 'CANARY' }, { reducedMotion: 'true' }, { locale: 'x-invalid' }, { timeZone: '../private' }]) {
    const before = s.getItem(KEY); assert.equal(storePreferences(patch, { storage: s }).ok, false); assert.equal(s.getItem(KEY), before)
  }
  s.setItem(KEY, 'broken JSON'); assert.deepEqual(read({ storage: s }), read())
  s.setItem(KEY, JSON.stringify({ version: 99, language: 'es-US' })); assert.equal(read({ storage: s }).language, 'en-US')
  const blocked = { getItem() { throw Error('blocked') }, setItem() { throw Error('blocked') } }
  const result = storePreferences({ language: 'es-US' }, { storage: blocked, browser: {} })
  assert.equal(result.ok, true); assert.equal(result.persisted, false); assert.equal(result.preferences.language, 'es-US')
})

test('RTL language and bounded display preferences apply without DOM markup', () => {
  const attrs = {}, style = {}, root = { setAttribute: (key, value) => { attrs[key] = value }, style: { setProperty: (key, value) => { style[key] = value } } }
  const p = read({ institution: { language: 'ar-SA', timeZone: 'Asia/Riyadh', theme: 'access', textSize: 2, reducedMotion: true } })
  assert.equal(p.dir, 'rtl'); assert.equal(p.locale, 'ar-SA')
  applyPreferences(p, root)
  assert.deepEqual(attrs, { lang: 'ar-SA', dir: 'rtl', 'data-theme': 'access', 'data-text-size': '2', 'data-reduced-motion': 'true', 'data-density': 'comfortable' })
  assert.equal(style['--preference-text-scale'], '2')
  assert.equal(read({ institution: { language: 'ar-SA', dir: 'ltr' } }).dir, 'ltr')
  assert.equal(applyPreferences({ language: '<img>', textSize: '999px' }, root).textSize, 1)
})
