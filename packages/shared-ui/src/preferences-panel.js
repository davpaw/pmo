import { html, raw, toHtml } from './html.js'
import { createMessages } from './locale.js'
import {
  BACKGROUND_IMAGE_MAX_LENGTH, BACKGROUND_PRESETS, DENSITIES, MESSAGE_LANGUAGES, TEXT_SIZES,
  CUSTOM_COLOR_KEYS, THEME_OPTIONS, isBackgroundImage, isColor, validateCustomColors,
} from '@highered/shared-personalization'

export const PREFERENCES_FORM_ID = 'preferences-form'
export const PREFERENCES_STATUS_ID = 'preferences-status'
/** What the colour pickers show before a person has chosen any. They are starting points, not a theme. */
export const DEFAULT_CUSTOM_COLORS = Object.freeze({ accent: '#1d4ed8', bg: '#ffffff', panel: '#f1f5f9', text: '#111827' })

// Whole messages only; no fragment is assembled from parts. Values the person chose are never sent anywhere.
const en = {
  title: 'Preferences', intro: 'Choose how HigherEd looks and reads for you. Changes preview straight away and are kept on this device when you save.',
  appearance: 'Appearance', theme: 'Theme', colors: 'Custom colours', colorsOn: 'Use my own colours',
  colorsHelp: 'Your colours replace the theme’s page, panel, text and accent colours. They are checked for contrast before they can be saved.',
  accent: 'Accent', bg: 'Page background', panel: 'Panel', text: 'Text', image: 'Background image', resetColors: 'Reset colours',
  background: 'Background', bgNone: 'None', dawn: 'Dawn', slate: 'Slate', meadow: 'Meadow', bgImage: 'My own image',
  file: 'Choose an image from this device', fileHelp: 'PNG, JPEG or WebP. It is shrunk to fit, stays on this device and is never uploaded.',
  removeImage: 'Remove the image', imageKept: 'Your image is in use.',
  region: 'Language and region', language: 'Language', locale: 'Formats for dates and numbers', timeZone: 'Time zone',
  reading: 'Reading and motion', textSize: 'Text size', reducedMotion: 'Reduce motion', density: 'Density', comfortable: 'Comfortable', compact: 'Compact',
  pronouns: 'Pronouns and name', pronounsNow: 'Shown today', pronounsNone: 'Not shared', pronounsEdit: 'Edit pronouns, name and who can see them',
  pronounsHelp: 'These are kept in your profile with their own visibility settings, so they are edited there.',
  save: 'Save preferences', resetAll: 'Reset all preferences', saved: 'Preferences saved on this device.', previewing: 'Previewing. Nothing is saved until you choose Save.',
  reset: 'Preferences reset to the defaults.', blocked: 'Fix the highlighted items before saving.',
  contrast: '{foreground} on {background} needs more contrast: {ratio} to 1, at least {min} to 1.',
  badColor: 'Choose a valid colour for {foreground}.', badImageType: 'Use a PNG, JPEG or WebP image.',
  badImageSize: 'That image is too large even after shrinking. Choose a smaller one.', badImage: 'That image could not be used.',
  badLocale: 'That is not a valid format code, for example en-GB.', badZone: 'Choose a time zone from the list.',
  storage: 'This browser could not keep the preferences, so they last only until you close the page.',
}
const es = {
  title: 'Preferencias', intro: 'Elige cómo se ve y se lee HigherEd para ti. Los cambios se ven al instante y se guardan en este dispositivo al pulsar Guardar.',
  appearance: 'Apariencia', theme: 'Tema', colors: 'Colores propios', colorsOn: 'Usar mis colores',
  colorsHelp: 'Tus colores reemplazan los de página, panel, texto y acento del tema. Se comprueba su contraste antes de poder guardarlos.',
  accent: 'Acento', bg: 'Fondo de página', panel: 'Panel', text: 'Texto', image: 'Imagen de fondo', resetColors: 'Restablecer colores',
  background: 'Fondo', bgNone: 'Ninguno', dawn: 'Alba', slate: 'Pizarra', meadow: 'Prado', bgImage: 'Mi propia imagen',
  file: 'Elige una imagen de este dispositivo', fileHelp: 'PNG, JPEG o WebP. Se reduce para que quepa, se queda en este dispositivo y nunca se sube.',
  removeImage: 'Quitar la imagen', imageKept: 'Tu imagen está en uso.',
  region: 'Idioma y región', language: 'Idioma', locale: 'Formato de fechas y números', timeZone: 'Zona horaria',
  reading: 'Lectura y movimiento', textSize: 'Tamaño del texto', reducedMotion: 'Reducir el movimiento', density: 'Densidad', comfortable: 'Cómoda', compact: 'Compacta',
  pronouns: 'Pronombres y nombre', pronounsNow: 'Se muestra hoy', pronounsNone: 'No se comparten', pronounsEdit: 'Editar pronombres, nombre y quién puede verlos',
  pronounsHelp: 'Se guardan en tu perfil con su propia configuración de visibilidad, por eso se editan allí.',
  save: 'Guardar preferencias', resetAll: 'Restablecer todas las preferencias', saved: 'Preferencias guardadas en este dispositivo.', previewing: 'Vista previa. No se guarda nada hasta que pulses Guardar.',
  reset: 'Preferencias restablecidas a los valores predeterminados.', blocked: 'Corrige los elementos marcados antes de guardar.',
  contrast: '{foreground} sobre {background} necesita más contraste: {ratio} a 1, mínimo {min} a 1.',
  badColor: 'Elige un color válido para {foreground}.', badImageType: 'Usa una imagen PNG, JPEG o WebP.',
  badImageSize: 'La imagen es demasiado grande incluso reducida. Elige una más pequeña.', badImage: 'No se pudo usar esa imagen.',
  badLocale: 'Ese no es un código de formato válido, por ejemplo es-MX.', badZone: 'Elige una zona horaria de la lista.',
  storage: 'Este navegador no pudo conservar las preferencias; durarán solo hasta que cierres la página.',
}
export const PREFERENCES_CATALOGS = Object.freeze({ 'en-US': Object.freeze(en), 'es-US': Object.freeze(es) })

const messagesFor = preferences => createMessages(PREFERENCES_CATALOGS, preferences)
// Names of colours are plain code-owned words, so their rendered text can be passed on as a value.
const plain = value => toHtml(value)

const languageName = (tag, shownIn) => {
  try { return new Intl.DisplayNames([shownIn], { type: 'language' }).of(tag) ?? tag } catch { return tag }
}
const timeZones = current => {
  let zones = []
  try { zones = Intl.supportedValuesOf('timeZone') } catch { /* Older runtime: offer the current zone only. */ }
  return zones.includes(current) ? zones : [current, ...zones]
}

const issueMessage = (t, issue) => {
  const name = key => plain(t.message(key))
  if (issue.code === 'contrast') return t.message('contrast', { foreground: name(issue.foreground), background: name(issue.background), ratio: new Intl.NumberFormat(t.locale, { maximumFractionDigits: 1 }).format(issue.ratio), min: new Intl.NumberFormat(t.locale).format(issue.min) })
  if (issue.code === 'color') return t.message('badColor', { foreground: name(issue.key) })
  return t.message(issue.code)
}
const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" }
const unescape = text => text.replace(/&(amp|lt|gt|quot|#39);/g, match => ENTITIES[match])

/**
 * The status line and issue list as plain text, for a host that updates the page
 * in place while a person is editing. Re-rendering the form would reset their draft.
 */
export const preferencesFeedback = ({ preferences, issues = [], status = '' }) => {
  const t = messagesFor(preferences)
  return { status: status ? unescape(toHtml(t.message(status))) : '', issues: issues.map(issue => unescape(toHtml(issueMessage(t, issue)))) }
}

const option = (value, label, current) => html`<option value="${value}" ${String(current) === String(value) ? raw('selected') : ''}>${label}</option>`
const field = (id, label, control, help) => html`<div class="prefs__field"><label for="${id}">${label}</label>${control}${help ? html`<p class="prefs__help" id="${id}-help">${help}</p>` : ''}</div>`

/**
 * The preferences form. It renders the current choices and nothing else: reading,
 * checking and saving are `preferencesFromForm`, `checkPreferences` and the host's
 * store, so this stays a pure function of its inputs. `issues` come from
 * `checkPreferences`; `status` is one of 'previewing', 'saved', 'reset', 'blocked' or ''.
 */
export const preferencesPanel = ({ preferences, issues = [], status = '', pronouns = null, themeOptions = THEME_OPTIONS, stored = true } = {}) => {
  const t = messagesFor(preferences)
  const message = (id, values) => t.message(id, values)
  const colors = preferences.custom || DEFAULT_CUSTOM_COLORS
  const background = preferences.background ? (preferences.background.kind === 'image' ? 'image' : preferences.background.id) : 'none'
  const zones = timeZones(preferences.timeZone)
  const percent = new Intl.NumberFormat(t.locale, { style: 'percent' })
  const issueText = issue => issueMessage(t, issue)
  const statusId = status && message(status)
  return html`<form class="prefs" id="${PREFERENCES_FORM_ID}" data-form="preferences" data-change="preferences-preview" novalidate aria-labelledby="${PREFERENCES_FORM_ID}-title">
  <h1 id="${PREFERENCES_FORM_ID}-title">${message('title')}</h1>
  <p class="prefs__intro">${message('intro')}</p>
  <fieldset class="prefs__group"><legend>${message('appearance')}</legend>
    ${field('pref-theme', message('theme'), html`<select id="pref-theme" name="theme">${themeOptions.map(item => option(item.id, item.label, preferences.theme))}</select>`)}
    <div class="prefs__field"><label><input type="checkbox" name="customOn" value="1" ${preferences.custom ? raw('checked') : ''} aria-describedby="pref-colors-help"> ${message('colorsOn')}</label><p class="prefs__help" id="pref-colors-help">${message('colorsHelp')}</p></div>
    <div class="prefs__colors">${CUSTOM_COLOR_KEYS.map(key => html`<div class="prefs__field prefs__field--color"><label for="pref-color-${key}">${message(key)}</label><input id="pref-color-${key}" type="color" name="${key}" value="${colors[key]}"></div>`)}</div>
    <button type="button" class="btn" data-action="preferences-reset-colors">${message('resetColors')}</button>
  </fieldset>
  <fieldset class="prefs__group"><legend>${message('background')}</legend>
    <div class="prefs__choices" role="radiogroup" aria-label="${message('background')}">${['none', ...BACKGROUND_PRESETS, 'image'].map(id => html`<label class="prefs__choice"><input type="radio" name="background" value="${id}" ${background === id ? raw('checked') : ''}> ${message(id === 'none' ? 'bgNone' : id === 'image' ? 'bgImage' : id)}</label>`)}</div>
    ${field('pref-file', message('file'), html`<input id="pref-file" type="file" name="backgroundFile" accept="image/png,image/jpeg,image/webp" aria-describedby="pref-file-help">`, message('fileHelp'))}
    <input type="hidden" name="backgroundImage" value="${preferences.background?.kind === 'image' ? preferences.background.dataUrl : ''}">
    ${preferences.background?.kind === 'image' ? html`<p class="prefs__help">${message('imageKept')}</p><button type="button" class="btn" data-action="preferences-remove-image">${message('removeImage')}</button>` : ''}
  </fieldset>
  <fieldset class="prefs__group"><legend>${message('region')}</legend>
    ${field('pref-language', message('language'), html`<select id="pref-language" name="language">${MESSAGE_LANGUAGES.map(tag => option(tag, languageName(tag, preferences.language), preferences.language))}</select>`)}
    ${field('pref-locale', message('locale'), html`<input id="pref-locale" name="locale" value="${preferences.locale}" list="pref-locale-list" autocomplete="off" spellcheck="false" lang="en"><datalist id="pref-locale-list">${['en-US', 'en-GB', 'en-CA', 'es-US', 'es-MX', 'es-ES', 'fr-CA', 'ar-SA'].map(tag => html`<option value="${tag}"></option>`)}</datalist>`)}
    ${field('pref-zone', message('timeZone'), html`<select id="pref-zone" name="timeZone">${zones.map(zone => option(zone, zone, preferences.timeZone))}</select>`)}
  </fieldset>
  <fieldset class="prefs__group"><legend>${message('reading')}</legend>
    ${field('pref-text-size', message('textSize'), html`<select id="pref-text-size" name="textSize">${TEXT_SIZES.map(size => option(size, percent.format(size), preferences.textSize))}</select>`)}
    <div class="prefs__field"><label><input type="checkbox" name="reducedMotion" value="1" ${preferences.reducedMotion ? raw('checked') : ''}> ${message('reducedMotion')}</label></div>
    ${field('pref-density', message('density'), html`<select id="pref-density" name="density">${DENSITIES.map(id => option(id, message(id), preferences.density))}</select>`)}
  </fieldset>
  ${pronouns ? html`<fieldset class="prefs__group"><legend>${message('pronouns')}</legend>
    <p><strong>${message('pronounsNow')}:</strong> ${pronouns.summary || message('pronounsNone')}</p>
    <p class="prefs__help">${message('pronounsHelp')}</p>
    <button type="button" class="btn" data-action="navigate" data-route="${pronouns.route}">${message('pronounsEdit')}</button>
  </fieldset>` : ''}
  <div class="prefs__actions"><button type="submit" class="btn btn--primary">${message('save')}</button><button type="button" class="btn" data-action="preferences-reset">${message('resetAll')}</button></div>
  <p id="${PREFERENCES_STATUS_ID}" class="prefs__status" role="status" aria-live="polite" tabindex="-1">${statusId || ''}${stored ? '' : html` ${message('storage')}`}</p>
  <ul class="prefs__issues" id="preferences-issues" role="alert">${issues.map(issue => html`<li>${issueText(issue)}</li>`)}</ul>
</form>`
}

const text = (data, name) => { const value = data.get(name); return typeof value === 'string' ? value : '' }

/**
 * Reads a submitted or changed form into a patch for `storePreferences`.
 * Anything it cannot read becomes an issue rather than a silent default.
 */
export const preferencesFromForm = (data, { currentImage = '' } = {}) => {
  const issues = []
  const patch = {
    theme: text(data, 'theme'), language: text(data, 'language'), timeZone: text(data, 'timeZone'),
    textSize: Number(text(data, 'textSize')), reducedMotion: data.has('reducedMotion'), density: text(data, 'density'),
  }
  const locale = text(data, 'locale').trim()
  try { patch.locale = Intl.getCanonicalLocales(locale)[0]; if (!patch.locale) throw new RangeError('empty') } catch { issues.push({ code: 'badLocale' }); delete patch.locale }
  try { new Intl.DateTimeFormat('en-US', { timeZone: patch.timeZone }) } catch { issues.push({ code: 'badZone' }) }
  if (data.has('customOn')) {
    const custom = Object.fromEntries(CUSTOM_COLOR_KEYS.map(key => [key, text(data, key).toLowerCase()]))
    for (const key of CUSTOM_COLOR_KEYS) if (!isColor(custom[key])) issues.push({ code: 'color', key })
    patch.custom = custom
  } else patch.custom = false
  const choice = text(data, 'background')
  if (choice === 'image') {
    const dataUrl = text(data, 'backgroundImage') || currentImage
    if (isBackgroundImage(dataUrl)) patch.background = { kind: 'image', dataUrl }
    else issues.push({ code: dataUrl.length > BACKGROUND_IMAGE_MAX_LENGTH ? 'badImageSize' : dataUrl ? 'badImageType' : 'badImage' })
  } else if (BACKGROUND_PRESETS.includes(choice)) patch.background = { kind: 'preset', id: choice }
  else patch.background = false
  return { patch, issues }
}

/** The form's own issues plus the contrast rules, so one list explains why Save is blocked. */
export const checkPreferences = ({ patch, issues }) => {
  const all = [...issues]
  if (patch.custom && !all.some(issue => issue.code === 'color')) {
    all.push(...validateCustomColors(patch.custom, { withImage: patch.background?.kind === 'image' }).issues)
  }
  return all
}

/**
 * Shrinks an image file from the device until its data URL fits the stored limit.
 * Runs in a browser; it never reads a URL and never sends the file anywhere.
 */
export const imageFileToDataUrl = async (file, { maxLength = BACKGROUND_IMAGE_MAX_LENGTH, createImageBitmap = globalThis.createImageBitmap, createCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }) } = {}) => {
  if (!file || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return { ok: false, code: 'badImageType' }
  let bitmap
  try { bitmap = await createImageBitmap(file) } catch { return { ok: false, code: 'badImage' } }
  for (const [scale, quality] of [[1, 0.85], [0.75, 0.8], [0.5, 0.75], [0.35, 0.7], [0.25, 0.6], [0.15, 0.5]]) {
    const width = Math.max(1, Math.round(Math.min(bitmap.width, 1600) * scale)), height = Math.max(1, Math.round(bitmap.height * (width / bitmap.width)))
    const canvas = createCanvas(width, height)
    canvas.getContext('2d').drawImage(bitmap, 0, 0, width, height)
    const dataUrl = canvas.toDataURL('image/jpeg', quality)
    if (isBackgroundImage(dataUrl)) { bitmap.close?.(); return { ok: true, dataUrl } }
  }
  bitmap.close?.()
  return { ok: false, code: 'badImageSize' }
}
