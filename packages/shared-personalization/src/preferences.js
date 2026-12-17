/** Public, local preference contract. This contains display choices, never identity or domain records. */
import { THEME_IDS, GLOBAL_THEME_STORAGE_KEY } from './index.js'
import { DENSITIES, APPEARANCE_PROPERTIES, appearanceProperties, validBackground, validCustom, validLook } from './appearance.js'

export const PREFERENCES_STORAGE_KEY = 'highered-preferences-v1'
export const PREFERENCES_VERSION = 1
export const TEXT_SIZES = Object.freeze([1, 1.25, 1.5, 2])
export const MESSAGE_LANGUAGES = Object.freeze(['en-US', 'es-US'])
const fields = ['language', 'locale', 'timeZone', 'dir', 'theme', 'textSize', 'reducedMotion', 'density', 'custom', 'background', 'look']
export const preferenceStorage = () => { try { return globalThis.localStorage } catch { return null } }
const tag = value => {
  if (typeof value !== 'string' || value.length > 100) return null
  try { return Intl.getCanonicalLocales(value)[0] ?? null } catch { return null }
}
const zone = value => {
  if (typeof value !== 'string' || value.length > 100) return null
  try { return new Intl.DateTimeFormat('en-US', { timeZone: value }).resolvedOptions().timeZone } catch { return null }
}
const direction = language => {
  try { const locale = new Intl.Locale(language); return (locale.getTextInfo?.() ?? locale.textInfo)?.direction === 'rtl' ? 'rtl' : 'ltr' } catch { return 'ltr' }
}
const valid = (key, value) => {
  if (key === 'language' || key === 'locale') return tag(value)
  if (key === 'timeZone') return zone(value)
  if (key === 'dir') return ['ltr', 'rtl'].includes(value) ? value : null
  if (key === 'theme') return THEME_IDS.includes(value) ? value : null
  if (key === 'textSize') return TEXT_SIZES.includes(value) ? value : null
  if (key === 'reducedMotion') return typeof value === 'boolean' ? value : null
  if (key === 'density') return DENSITIES.includes(value) ? value : null
  if (key === 'custom') return validCustom(value)
  if (key === 'background') return validBackground(value)
  if (key === 'look') return validLook(value)
  return null
}
const choices = input => Object.fromEntries(fields.flatMap(key => {
  if (!input || !Object.hasOwn(input, key)) return []
  const value = valid(key, input[key]); return value === null ? [] : [[key, value]]
}))
const envelope = storage => {
  try { const value = JSON.parse(storage?.getItem(PREFERENCES_STORAGE_KEY) ?? 'null'); return value?.version === PREFERENCES_VERSION ? value : {} } catch { return {} }
}
const saved = storage => choices(envelope(storage))
const legacyTheme = storage => { try { const value = storage?.getItem(GLOBAL_THEME_STORAGE_KEY); return THEME_IDS.includes(value) ? value : null } catch { return null } }
const browserDefaults = () => {
  let timeZone = 'UTC', reducedMotion = false
  try { timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone } catch { /* UTC is deterministic fallback. */ }
  try { reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false } catch { /* Unavailable media API. */ }
  const language = tag(globalThis.navigator?.language) ?? 'en-US'
  return { language, locale: language, timeZone, reducedMotion }
}

/** Valid saved fields win individually; then institution, browser, English/UTC defaults.
 * Direction follows the selected language unless explicitly chosen. Missing locale follows
 * the highest-priority language choice. Reading never writes or migrates storage.
 */
export const readPreferences = ({ storage = preferenceStorage(), institution = {}, browser = browserDefaults() } = {}) => {
  const user = saved(storage), sharedTheme = readThemePreference(storage)
  if (sharedTheme) user.theme = sharedTheme
  const defaults = { language: 'en-US', locale: 'en-US', timeZone: 'UTC', theme: 'daylight', textSize: 1, reducedMotion: false, density: 'comfortable', custom: false, background: false, look: false }
  const layers = [choices(browser), choices(institution), user]
  const result = { ...defaults }
  let explicitDir
  for (const layer of layers) {
    if (layer.language && !layer.locale) result.locale = layer.language
    if (layer.language && !Object.hasOwn(layer, 'dir')) explicitDir = undefined
    Object.assign(result, layer)
    if (Object.hasOwn(layer, 'dir')) explicitDir = layer.dir
  }
  result.dir = explicitDir ?? direction(result.language)
  return Object.freeze(result)
}

const persist = (values, storage) => {
  try {
    if (!storage) return false
    if (Object.hasOwn(values, 'theme')) {
      if (values.theme === 'daylight') storage.removeItem(GLOBAL_THEME_STORAGE_KEY)
      else storage.setItem(GLOBAL_THEME_STORAGE_KEY, values.theme)
    }
    storage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ version: PREFERENCES_VERSION, ...values, ...(Object.hasOwn(values, 'theme') ? { legacyTheme: values.theme === 'daylight' ? null : values.theme } : {}) }))
    return true
  } catch { return false }
}

/** Patch saved choices without persisting browser/institution defaults as user overrides.
 * Invalid/unknown input is rejected atomically. Blocked storage still returns session choices.
 */
export const storePreferences = (patch, options = {}) => {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch) || Object.keys(patch).some(key => !fields.includes(key) || valid(key, patch[key]) === null)) return { ok: false }
  const storage = Object.hasOwn(options, 'storage') ? options.storage : preferenceStorage()
  const previous = saved(storage), sharedTheme = readThemePreference(storage)
  if (sharedTheme) previous.theme = sharedTheme
  const values = { ...previous, ...choices(patch) }
  const persisted = persist(values, storage)
  const memory = { getItem: key => key === PREFERENCES_STORAGE_KEY ? JSON.stringify({ version: 1, ...values }) : null }
  return { ok: true, persisted, preferences: readPreferences({ ...options, storage: memory }) }
}

/** Compatibility bridge for existing theme-only surfaces. */
export const readThemePreference = (storage = preferenceStorage()) => {
  const record = envelope(storage), theme = saved(storage).theme, legacy = legacyTheme(storage)
  // A mirror marker distinguishes a later direct legacy write/removal from a
  // preference object restored without its optional compatibility key.
  if (theme && Object.hasOwn(record, 'legacyTheme') && record.legacyTheme === (theme === 'daylight' ? null : theme)) return legacy === record.legacyTheme ? theme : legacy ?? 'daylight'
  return theme ?? legacy ?? ''
}
export const storeThemePreference = (theme, storage = preferenceStorage()) => storePreferences({ theme }, { storage }).ok

/** Apply only validated, bounded values. Tokens remain the source of colours and sizes. */
export const applyPreferences = (preferences = readPreferences(), documentRoot = globalThis.document?.documentElement) => {
  const values = readPreferences({ storage: null, browser: {}, institution: preferences })
  if (!documentRoot) return values
  for (const [key, value] of Object.entries({ lang: values.language, dir: values.dir, 'data-theme': values.theme, 'data-text-size': String(values.textSize), 'data-reduced-motion': String(values.reducedMotion), 'data-density': values.density })) documentRoot.setAttribute(key, value)
  documentRoot.style?.setProperty('--preference-text-scale', String(values.textSize))
  const overrides = appearanceProperties(values)
  for (const property of APPEARANCE_PROPERTIES) {
    if (Object.hasOwn(overrides, property)) documentRoot.style?.setProperty(property, overrides[property])
    else documentRoot.style?.removeProperty?.(property)
  }
  const background = values.background ? (values.background.kind === 'image' ? 'image' : values.background.id) : null
  if (background) documentRoot.setAttribute('data-background', background); else documentRoot.removeAttribute?.('data-background')
  if (values.custom) documentRoot.setAttribute('data-custom-theme', 'true'); else documentRoot.removeAttribute?.('data-custom-theme')
  return values
}
