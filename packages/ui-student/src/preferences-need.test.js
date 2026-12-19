import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { toHtml } from '@highered/shared-ui'
import { studentModule } from './index.js'
import { ACCEPTANCE_MESSAGES } from './acceptance-copy.js'
import { PREFERENCES_MESSAGES } from './preferences-copy.js'
import { NEED_MAX, needChanges, regionExample, zoneCity } from './preferences-need.js'
import { regionLines } from './preferences-view.js'

// Step 8.27.12: the need box proposes settings the form previews; the region helper shows examples. Neither saves anything.
const now = { theme: 'daylight', textSize: 1, reducedMotion: false, density: 'comfortable', language: 'en-US' }
const demo = (language = 'en-US') => { const store = createHost({ modules: [studentModule], clock: () => new Date('2026-12-08T14:00:00Z'), preferences: { language, locale: language, timeZone: 'America/New_York' } }); store.toggleHomeCard('prefs'); return store }

test('a need becomes settings: larger text and less color, motion, spacing, theme and language, in both languages', () => {
  assert.deepEqual(needChanges('I need larger text and less color', now), [{ field: 'textSize', value: 1.25 }, { field: 'theme', value: 'access' }])
  assert.deepEqual(needChanges('Necesito letra más grande y menos color', now), [{ field: 'textSize', value: 1.25 }, { field: 'theme', value: 'access' }])
  assert.deepEqual(needChanges('the text is much larger please, very hard to read', now), [{ field: 'textSize', value: 2 }])
  assert.deepEqual(needChanges('animations make me dizzy and it feels crowded', now), [{ field: 'reducedMotion', value: true }])
  assert.deepEqual(needChanges('it is too bright at night', now), [{ field: 'theme', value: 'midnight' }])
  assert.deepEqual(needChanges('en español por favor', now), [{ field: 'language', value: 'es-US' }])
  assert.deepEqual(needChanges('more on the screen, compact', { ...now, textSize: 1.5, density: 'comfortable' }), [{ field: 'textSize', value: 1.25 }, { field: 'density', value: 'compact' }])
})

test('a need that changes nothing, repeats a setting already in place or is empty proposes nothing', () => {
  assert.deepEqual(needChanges('hello', now), []); assert.deepEqual(needChanges('', now), []); assert.deepEqual(needChanges(undefined, now), [])
  assert.deepEqual(needChanges('larger text', { ...now, textSize: 2 }), [])
  assert.deepEqual(needChanges('reduce motion', { ...now, reducedMotion: true }), [])
  assert.deepEqual(needChanges('larger text', { ...now, textSize: 7 }), [{ field: 'textSize', value: 1.25 }], 'an unknown current size is treated as the smallest')
  assert.deepEqual(needChanges('x'.repeat(NEED_MAX * 3) + ' larger text', now), [], 'words past the limit are ignored')
})

test('the region example follows the locale and the zone, with the city and the zone name', () => {
  const us = regionExample({ locale: 'en-US', language: 'en-US', timeZone: 'America/New_York' }, '2026-12-08T14:00:00Z')
  assert.match(us.date, /Tuesday, December 8, 2026/); assert.equal(us.number, '1,234,567.89'); assert.equal(us.money, '$1,234.50'); assert.equal(us.city, 'New York'); assert.match(us.zoneName, /Eastern/)
  const de = regionExample({ locale: 'de-DE', language: 'en-US', timeZone: 'Europe/Berlin' }, '2026-12-08T14:00:00Z')
  assert.match(de.date, /Dienstag, 8\. Dezember 2026/); assert.equal(de.number, '1.234.567,89'); assert.match(de.money, /1\.234,50\s€|1\.234,50\s\$/); assert.equal(de.city, 'Berlin')
  assert.equal(zoneCity('America/Argentina/Buenos_Aires'), 'Buenos Aires'); assert.equal(zoneCity('UTC'), 'UTC')
  const bad = regionExample({ locale: 'not a locale', language: 'es-US', timeZone: 'Nowhere/Land' }, 'nope')
  assert.equal(bad.zone, 'UTC'); assert.ok(bad.date.length > 0)
})

test('the screen shows the need box and the region example, in English and Spanish, with no h1 of their own (the page has one)', () => {
  for (const [language, title, region] of [['en-US', 'Tell us what you need', /Time zone: New York, Eastern Time/], ['es-US', 'Cuéntenos qué necesita', /Zona horaria: New York, hora /]]) {
    const store = demo(language), out = toHtml(store.meta.views.student.preferencesSection(store.getState(), store.meta))
    assert.ok(out.includes(title), language); assert.match(out, /data-prefs-need/); assert.match(out, /data-form="preferences-need"/); assert.match(out, region)
    assert.match(out, /<label for="prefs-need-input">/); assert.match(out, /maxlength="300"/)
    assert.equal((out.match(/<h1/g) ?? []).length, 0)
  }
})

test('regionLines uses the chosen language and formats, not the saved ones', () => {
  const store = demo(), lines = regionLines(store.getState(), { language: 'es-US', locale: 'es-US', timeZone: 'Europe/Madrid' })
  assert.match(lines.date, /^Fecha: martes, 8 de diciembre de 2026/); assert.match(lines.zone, /^Zona horaria: Madrid,/)
})

test('the English and Spanish catalogs have the same keys and are in the shared catalog', () => {
  assert.deepEqual(Object.keys(PREFERENCES_MESSAGES['es-US']).sort(), Object.keys(PREFERENCES_MESSAGES['en-US']).sort())
  for (const language of ['en-US', 'es-US']) for (const key of Object.keys(PREFERENCES_MESSAGES[language])) assert.equal(ACCEPTANCE_MESSAGES[language][key], PREFERENCES_MESSAGES[language][key])
})
