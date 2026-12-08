import test from 'node:test'
import assert from 'node:assert/strict'
import { readPreferences } from '@highered/shared-personalization'
import { toHtml } from './html.js'
import { PREFERENCES_CATALOGS, checkPreferences, preferencesFeedback, imageFileToDataUrl, preferencesFromForm, preferencesPanel } from './preferences-panel.js'

const base = (extra = {}) => readPreferences({ storage: null, browser: { language: 'en-US', timeZone: 'America/Chicago' }, institution: extra })
const render = (props = {}) => toHtml(preferencesPanel({ preferences: base(), ...props }))
const formData = (entries) => { const data = new FormData(); for (const [key, value] of entries) data.append(key, value); return data }
const valid = [['theme', 'daylight'], ['language', 'en-US'], ['locale', 'en-GB'], ['timeZone', 'America/Chicago'], ['textSize', '1.25'], ['density', 'compact']]
const PNG = 'data:image/png;base64,iVBORw0KGgo='

test('the form offers every preference with a visible label and a data-change hook for live preview', () => {
  const out = render()
  assert.match(out, /data-form="preferences"/); assert.match(out, /data-change="preferences-preview"/)
  for (const name of ['theme', 'customOn', 'accent', 'bg', 'panel', 'text', 'background', 'backgroundFile', 'backgroundImage', 'language', 'locale', 'timeZone', 'textSize', 'reducedMotion', 'density']) assert.match(out, new RegExp(`name="${name}"`), name)
  for (const id of ['pref-theme', 'pref-language', 'pref-locale', 'pref-zone', 'pref-text-size', 'pref-density', 'pref-file']) assert.match(out, new RegExp(`<label for="${id}">`), id)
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
  assert.match(out, /not a valid format code/); assert.match(out, /Fix the highlighted items before saving\./)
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
    issues: ['Text on Page background needs more contrast: 2.5 to 1, at least 4.5 to 1.', 'That is not a valid format code, for example en-GB.'],
  })
  assert.equal(preferencesFeedback({ preferences: base({ language: 'es-US' }), status: 'saved' }).status, 'Preferencias guardadas en este dispositivo.')
  assert.deepEqual(preferencesFeedback({ preferences: base() }), { status: '', issues: [] })
  for (const [language, catalog] of Object.entries(PREFERENCES_CATALOGS)) {
    for (const [id, text] of Object.entries(catalog)) assert.doesNotMatch(text, /[&<>"]/, `${language}.${id} has a character that escaping would change`)
  }
})
