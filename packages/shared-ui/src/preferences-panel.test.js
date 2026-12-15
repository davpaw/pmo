import test from 'node:test'
import assert from 'node:assert/strict'
import { readPreferences } from '@highered/shared-personalization'
import { toHtml } from './html.js'
import { PREFERENCES_CATALOGS, LOCALE_CHOICES, zoneForSearch, checkPreferences, preferencesFeedback, imageFileToDataUrl, preferencesFromForm, preferencesPanel } from './preferences-panel.js'

const base = (extra = {}) => readPreferences({ storage: null, browser: { language: 'en-US', timeZone: 'America/Chicago' }, institution: extra })
const render = (props = {}) => toHtml(preferencesPanel({ preferences: base(), ...props }))
const formData = (entries) => { const data = new FormData(); for (const [key, value] of entries) data.append(key, value); return data }
const valid = [['theme', 'daylight'], ['language', 'en-US'], ['locale', 'en-GB'], ['timeZone', 'America/Chicago'], ['textSize', '1.25'], ['density', 'compact']]
const PNG = 'data:image/png;base64,iVBORw0KGgo='

test('the form offers every preference with a visible label and a data-change hook for live preview', () => {
  const out = render()
  assert.match(out, /data-form="preferences"/); assert.match(out, /data-change="preferences-preview"/)
  for (const name of ['theme', 'customOn', 'accent', 'bg', 'panel', 'text', 'background', 'backgroundFile', 'backgroundImage', 'language', 'locale', 'timeZone', 'textSize', 'reducedMotion', 'density']) assert.match(out, new RegExp(`name="${name}"`), name)
  for (const id of ['pref-theme', 'pref-language', 'pref-locale', 'pref-zone-search', 'pref-zone', 'pref-text-size', 'pref-density', 'pref-file']) assert.match(out, new RegExp(`<label for="${id}">`), id)
  assert.match(out, /role="status" aria-live="polite"/); assert.match(out, /role="alert"/)
})

test('the current choices are selected', () => {
  const out = render({ preferences: base({ theme: 'midnight', textSize: 1.5, density: 'compact', reducedMotion: true, background: { kind: 'preset', id: 'slate' } }) })
  assert.match(out, /<option value="midnight" selected>/); assert.match(out, /<option value="1.5" selected>150%/)
  assert.match(out, /<option value="compact" selected>/); assert.match(out, /name="reducedMotion" value="1" checked/)
  assert.match(out, /name="background" value="slate" checked/)
})

test('the panel is translated whole and names the language in its own language', () => {
  const out = render({ preferences: base({ language: 'es-US' }) })
  assert.match(out, /Preferencias/); assert.match(out, /Guardar preferencias/); assert.match(out, /Reducir el movimiento/)
  assert.match(out, /español/)
  assert.deepEqual(Object.keys(PREFERENCES_CATALOGS['es-US']).sort(), Object.keys(PREFERENCES_CATALOGS['en-US']).sort(), 'every English message has a Spanish one')
})

test('markup in a stored value or a summary is shown as text', () => {
  const out = render({ preferences: base({ locale: 'en-US' }), pronouns: { summary: '<img src=x onerror=alert(1)>', route: 'profile' } })
  assert.doesNotMatch(out, /<img src=x/); assert.match(out, /&lt;img src=x/)
})

test('the pronouns section links to the profile instead of holding its own copy', () => {
  assert.doesNotMatch(render(), /data-route=/, 'no pronouns block without a profile to link to')
  const out = render({ pronouns: { summary: 'she/her', route: 'profile' } })
  assert.match(out, /she\/her/); assert.match(out, /data-action="navigate" data-route="profile"/)
  assert.doesNotMatch(out, /<input[^>]*pronoun/i)
})

test('issues are listed as whole messages naming the colours involved', () => {
  const out = render({ issues: [{ code: 'contrast', foreground: 'text', background: 'bg', ratio: 2.5, min: 4.5 }, { code: 'badLocale' }], status: 'blocked' })
  assert.match(out, /Text on Page background needs more contrast: 2\.5 to 1, at least 4\.5 to 1\./)
  assert.match(out, /That format is not valid/); assert.match(out, /Fix the highlighted items before saving\./)
  const issue = [{ code: 'contrast', foreground: 'text', background: 'bg', ratio: 2.5, min: 4.5 }]
  assert.match(render({ preferences: base({ language: 'es-US' }), issues: issue }), /Texto sobre Fondo de página necesita más contraste: 2\.5 a 1/)
  assert.match(render({ preferences: base({ language: 'es-US', locale: 'es-ES' }), issues: issue }), /: 2,5 a 1, mínimo 4,5 a 1\./, 'numbers follow the chosen locale, not the language')
})

test('reading the form gives a patch: no custom colours unless asked, canonical locale', () => {
  const { patch, issues } = preferencesFromForm(formData([...valid, ['background', 'none']]))
  assert.deepEqual(issues, [])
  assert.deepEqual(patch, { theme: 'daylight', language: 'en-US', timeZone: 'America/Chicago', textSize: 1.25, reducedMotion: false, density: 'compact', locale: 'en-GB', custom: false, background: false })
  assert.equal(preferencesFromForm(formData([...valid.filter(([k]) => k !== 'locale'), ['locale', 'en-gb'], ['reducedMotion', '1'], ['background', 'meadow']])).patch.locale, 'en-GB')
})

test('bad locale, time zone, colour and image are reported, not repaired', () => {
  const bad = preferencesFromForm(formData([...valid.filter(([k]) => !['locale', 'timeZone'].includes(k)), ['locale', 'not a locale'], ['timeZone', 'Mars/Base'], ['customOn', '1'], ['accent', 'blue'], ['bg', '#ffffff'], ['panel', '#ffffff'], ['text', '#000000'], ['background', 'image'], ['backgroundImage', 'https://example.com/a.png']]))
  assert.deepEqual(bad.issues.map(issue => issue.code), ['badLocale', 'badZone', 'color', 'badImageType'])
})

test('custom colours are checked for contrast and the list says which pair fails', () => {
  const read = (colors, background = 'none') => preferencesFromForm(formData([...valid, ['customOn', '1'], ...Object.entries(colors), ['background', background]]))
  const ok = read({ accent: '#1d4ed8', bg: '#ffffff', panel: '#f1f5f9', text: '#111827' })
  assert.deepEqual(checkPreferences(ok), [])
  const low = checkPreferences(read({ accent: '#1D4ED8', bg: '#ffffff', panel: '#f1f5f9', text: '#cccccc' }))
  assert.deepEqual(low.map(issue => `${issue.foreground}/${issue.background}`), ['text/bg', 'text/panel'])
  assert.equal(read({ accent: '#1d4ed8', bg: '#ffffff', panel: '#f1f5f9', text: '#111827' }).patch.custom.text, '#111827')
})

test('an image already in use is kept when the form carries no new one', () => {
  const kept = preferencesFromForm(formData([...valid, ['background', 'image']]), { currentImage: PNG })
  assert.deepEqual(kept.patch.background, { kind: 'image', dataUrl: PNG }); assert.deepEqual(kept.issues, [])
  assert.deepEqual(preferencesFromForm(formData([...valid, ['background', 'image']])).issues.map(issue => issue.code), ['badImage'])
})

const fakeCanvas = (lengths) => (w, h) => ({ width: w, height: h, getContext: () => ({ drawImage() {} }), toDataURL: () => `data:image/jpeg;base64,${'A'.repeat(lengths.shift())}` })
test('image files are shrunk until they fit, and only images are accepted', async () => {
  const file = { type: 'image/png' }, bitmap = { width: 4000, height: 3000, close() { this.closed = true } }
  const fits = await imageFileToDataUrl(file, { createImageBitmap: async () => bitmap, createCanvas: fakeCanvas([300000, 200000]) })
  assert.equal(fits.ok, true); assert.match(fits.dataUrl, /^data:image\/jpeg;base64,/); assert.equal(bitmap.closed, true)
  const never = await imageFileToDataUrl(file, { createImageBitmap: async () => bitmap, createCanvas: fakeCanvas(Array(6).fill(300000)) })
  assert.deepEqual(never, { ok: false, code: 'badImageSize' })
  assert.deepEqual(await imageFileToDataUrl({ type: 'image/svg+xml' }), { ok: false, code: 'badImageType' })
  assert.deepEqual(await imageFileToDataUrl({ type: 'text/html' }), { ok: false, code: 'badImageType' })
  assert.deepEqual(await imageFileToDataUrl(file, { createImageBitmap: async () => { throw new Error('decode') } }), { ok: false, code: 'badImage' })
})

test('feedback is plain text in the person\'s language, ready to set on the page without re-rendering the form', () => {
  const issue = [{ code: 'contrast', foreground: 'text', background: 'bg', ratio: 2.5, min: 4.5 }, { code: 'badLocale' }]
  assert.deepEqual(preferencesFeedback({ preferences: base(), issues: issue, status: 'blocked' }), {
    status: 'Fix the highlighted items before saving.',
    issues: ['Text on Page background needs more contrast: 2.5 to 1, at least 4.5 to 1.', 'That format is not valid. Choose one from the list.'],
  })
  assert.equal(preferencesFeedback({ preferences: base({ language: 'es-US' }), status: 'saved' }).status, 'Preferencias guardadas en este dispositivo.')
  assert.deepEqual(preferencesFeedback({ preferences: base() }), { status: '', issues: [] })
  for (const [language, catalog] of Object.entries(PREFERENCES_CATALOGS)) {
    for (const [id, text] of Object.entries(catalog)) assert.doesNotMatch(text, /[&<>"]/, `${language}.${id} has a character that escaping would change`)
  }
})

test('wording is American English with Spanish to match: no British spellings, and every message is whole', () => {
  for (const [language, catalog] of Object.entries(PREFERENCES_CATALOGS)) {
    for (const [id, text] of Object.entries(catalog)) assert.doesNotMatch(text, /colour|customis|organis|behaviour|centre/i, `${language}.${id}`)
  }
  assert.match(render(), /Use my own colors/); assert.match(render({ preferences: base({ language: 'es-US' }) }), /Usar mis colores/)
  const stored = render({ stored: false })
  assert.match(stored, /id="preferences-storage"[^>]*>This browser could not keep the preferences/)
  assert.match(render({ pronouns: { summary: 'she/her', route: 'profile' } }), /Shown today: she\/her/)
  assert.match(render({ pronouns: { summary: '', route: 'profile' } }), /Shown today: not shared/)
  assert.doesNotMatch(render({ preferences: base({ language: 'es-US' }) }), /\b(tu|tus|Elige)\b/, 'one Spanish register (usted) across the screen')
})

test('locale is a labelled choice that shows a sample date and number in each format, not free text', () => {
  const out = render()
  assert.match(out, /<select id="pref-locale" name="locale"/); assert.doesNotMatch(out, /<input[^>]*name="locale"/)
  assert.match(out, /<option value="en-US" selected>English \(United States\): 12\/31\/26, 1,234,567\.89<\/option>/)
  assert.match(out, /<option value="en-GB" >English \(United Kingdom\): 31\/12\/2026, 1,234,567\.89<\/option>/)
  assert.match(out, /<option value="es-ES" >[^<]*31\/12\/26, 1\.234\.567,89<\/option>/, 'numbers follow that format')
  assert.equal(LOCALE_CHOICES.length, [...out.match(/<select id="pref-locale".*?<\/select>/s)[0].matchAll(/<option /g)].length)
  assert.match(render({ preferences: base({ language: 'es-US', locale: 'es-MX' }) }), /<option value="es-MX" selected>español \(México\): 31\/12\/26, 1,234,567\.89<\/option>|<option value="es-MX" selected>[^<]*México/i)
  const odd = render({ preferences: base({ locale: 'de-DE' }) })
  assert.match(odd, /<option value="de-DE" selected>/, 'a locale already chosen is still offered')
})

test('time zones show city names with search, not raw zone ids', () => {
  const out = render({ preferences: base({ timeZone: 'America/Chicago' }), now: new Date('2026-12-15T12:00:00Z') })
  assert.match(out, /<option value="America\/Chicago" selected>Chicago \(GMT-6\)<\/option>/)
  assert.match(out, /<option value="America\/New_York" >New York \(GMT-5\)<\/option>/)
  assert.doesNotMatch(out, />America\/Chicago</, 'the zone id is the value, not the label')
  assert.match(out, /<input id="pref-zone-search" type="search" name="timeZoneSearch" list="pref-zone-list" data-change="preferences-zone-search"/)
  assert.match(out, /<datalist id="pref-zone-list"><option value="Abidjan"/)
  assert.ok(out.indexOf('>Abidjan (') < out.indexOf('>Chicago ('), 'sorted by city')
  assert.match(out, /<label for="pref-zone-search">Find a time zone by city/)
  const zones = ['America/Chicago', 'America/New_York', 'America/Argentina/Buenos_Aires', 'Asia/Kolkata', 'Europe/Paris', 'Europe/Madrid']
  assert.equal(zoneForSearch('chicago', zones), 'America/Chicago'); assert.equal(zoneForSearch('  Buenos Aires ', zones), 'America/Argentina/Buenos_Aires')
  assert.equal(zoneForSearch('new york', zones), 'America/New_York'); assert.equal(zoneForSearch('madr', zones), 'Europe/Madrid')
  assert.equal(zoneForSearch('a', zones), null, 'several fit, so no guess'); assert.equal(zoneForSearch('Atlantis', zones), null); assert.equal(zoneForSearch('', zones), null)
  assert.equal(zoneForSearch('America/Chicago', zones), 'America/Chicago')
})

test('notification choices sit beside the text opt-in, which stays the only way to turn texts on', () => {
  const out = render()
  for (const name of ['notifyEmail', 'notifyText', 'notifyInApp']) assert.match(out, new RegExp(`name="${name}"`), name)
  assert.match(out, /name="notifyInApp" value="1" checked/); assert.doesNotMatch(out, /name="notifyEmail" value="1" checked/, 'email is off until chosen')
  assert.match(render({ notifications: { email: true, text: false, inApp: false } }), /name="notifyEmail" value="1" checked/)
  assert.doesNotMatch(out, /data-text-optin/, 'no text opt-in line when the host does not know it')
  assert.match(render({ textOptIn: 'on' }), /data-text-optin="on">Text reminders are on, from your opt-in on Home\./)
  assert.match(render({ textOptIn: 'off' }), /data-text-optin="off">Text reminders stay off until you opt in on Home[^<]*does not turn them on\./)
  assert.match(render({ textOptIn: 'off', preferences: base({ language: 'es-US' }) }), /siguen desactivados hasta que los aceptes|siguen desactivados hasta que los acepte/)
})

test('keeping preferences on the account is a separate consent, off by default, disabled where the host cannot do it', () => {
  const none = render()
  assert.match(none, /name="keepOnAccount" value="1"\s+disabled/); assert.match(none, /not available here yet/)
  const able = render({ accountAvailable: true })
  assert.match(able, /name="keepOnAccount" value="1"\s+aria-describedby/); assert.doesNotMatch(able, /name="keepOnAccount"[^>]*checked/)
  assert.match(render({ accountAvailable: true, onAccount: true }), /name="keepOnAccount" value="1" checked/)
  assert.match(render({ accountAvailable: true }), /Nothing from your records is included/)
})

test('the form reports notification choices and consent beside the display patch, never inside it', () => {
  const none = preferencesFromForm(formData([...valid, ['background', 'none']]))
  assert.deepEqual(none.notifications, { email: false, text: false, inApp: false }); assert.equal(none.keepOnAccount, false)
  const read = preferencesFromForm(formData([...valid, ['background', 'none'], ['notifyEmail', '1'], ['notifyText', '1'], ['keepOnAccount', '1']]))
  assert.deepEqual(read.notifications, { email: true, text: true, inApp: false }); assert.equal(read.keepOnAccount, true)
  assert.deepEqual(Object.keys(read.patch).filter(key => /notif|account/i.test(key)), [])
})

test('the new messages have a Spanish version with the same names and placeholders', () => {
  const holes = text => [...text.matchAll(/\{(\w+)/g)].map(match => match[1]).sort().join()
  for (const [id, text] of Object.entries(PREFERENCES_CATALOGS['en-US'])) assert.equal(holes(PREFERENCES_CATALOGS['es-US'][id]), holes(text), id)
})
