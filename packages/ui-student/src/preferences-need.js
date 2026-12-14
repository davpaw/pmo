import { TEXT_SIZES } from '@highered/shared-personalization'

// A student's own words about how they want the screen, turned into settings the form previews. It only proposes: the form
// shows the result straight away and nothing is kept until the student chooses Save. The word lists cover the languages the
// product ships in; a list is a hint to a proposal, never a decision (8.27.12).
export const NEED_MAX = 300
const has = (text, words) => words.some((word) => text.includes(word))
const LARGER = ['larger', 'bigger', 'big text', 'large text', 'hard to read', "can't read", 'cannot read', 'squint', 'zoom', 'más grande', 'mas grande', 'letra grande', 'agrand', 'difícil de leer', 'dificil de leer', 'no puedo leer']
const SMALLER = ['smaller text', 'smaller font', 'more on the screen', 'more on screen', 'más pequeña', 'mas pequena', 'letra pequeña', 'letra pequena', 'reducir el texto']
const HIGH_CONTRAST = ['high contrast', 'contrast', 'less colour', 'less color', 'fewer colours', 'fewer colors', 'plain', 'muted', 'alto contraste', 'contraste', 'menos color']
const DARK = ['dark', 'night', 'midnight', 'bright', 'glare', 'oscuro', 'noche', 'brillo']
const LIGHT = ['light mode', 'daylight', 'light theme', 'claro', 'modo claro']
const MOTION = ['motion', 'animation', 'animate', 'dizzy', 'movement', 'moving', 'movimiento', 'animaci', 'mareo']
const ROOMY = ['spacing', 'spaced', 'crowded', 'cramped', 'roomy', 'more space', 'espaciado', 'apretado', 'más espacio', 'mas espacio']
const COMPACT = ['compact', 'denser', 'tighter', 'compacto']
const SPANISH = ['spanish', 'español', 'espanol', 'en español']
const ENGLISH = ['english', 'inglés', 'ingles']

/** The settings a need asks for, as { field, value } pairs against the current ones, without repeating a setting already in place. */
export const needChanges = (words, current) => {
  const text = String(words ?? '').toLowerCase().slice(0, NEED_MAX), changes = []
  const at = TEXT_SIZES.indexOf(Number(current.textSize))
  const index = at < 0 ? 0 : at
  if (has(text, SMALLER)) { if (index > 0) changes.push({ field: 'textSize', value: TEXT_SIZES[index - 1] }) }
  else if (has(text, LARGER)) { const next = has(text, ['much', 'very', 'huge', 'muy', 'mucho']) ? TEXT_SIZES[TEXT_SIZES.length - 1] : TEXT_SIZES[Math.min(index + 1, TEXT_SIZES.length - 1)]; if (next !== Number(current.textSize)) changes.push({ field: 'textSize', value: next }) }
  const theme = has(text, HIGH_CONTRAST) ? 'access' : has(text, LIGHT) ? 'daylight' : has(text, DARK) ? 'midnight' : null
  if (theme && theme !== current.theme) changes.push({ field: 'theme', value: theme })
  if (has(text, MOTION) && current.reducedMotion !== true) changes.push({ field: 'reducedMotion', value: true })
  const density = has(text, COMPACT) ? 'compact' : has(text, ROOMY) ? 'comfortable' : null
  if (density && density !== current.density) changes.push({ field: 'density', value: density })
  const language = has(text, SPANISH) ? 'es-US' : has(text, ENGLISH) ? 'en-US' : null
  if (language && language !== current.language) changes.push({ field: 'language', value: language })
  return changes
}

/** The city in a time-zone id, as words: America/New_York is New York. A zone with no city (UTC) is itself. */
export const zoneCity = (zone) => String(zone ?? '').split('/').pop().replaceAll('_', ' ')

/** An example of how a locale and zone format a date, a number and money, and the zone's name in that locale. */
export const regionExample = ({ locale, language, timeZone }, nowIso) => {
  const tag = (() => { try { return Intl.getCanonicalLocales(locale)[0] } catch { return language || 'en-US' } })()
  const zone = (() => { try { return new Intl.DateTimeFormat('en-US', { timeZone }).resolvedOptions().timeZone } catch { return 'UTC' } })()
  const when = new Date(Number.isFinite(Date.parse(nowIso)) ? nowIso : '2026-12-08T14:00:00Z')
  const zoneName = new Intl.DateTimeFormat(tag, { timeZone: zone, timeZoneName: 'longGeneric' }).formatToParts(when).find((part) => part.type === 'timeZoneName')?.value ?? zone
  return { date: new Intl.DateTimeFormat(tag, { dateStyle: 'full', timeZone: zone }).format(when), time: new Intl.DateTimeFormat(tag, { timeStyle: 'short', timeZone: zone }).format(when), number: new Intl.NumberFormat(tag).format(1234567.89), money: new Intl.NumberFormat(tag, { style: 'currency', currency: 'USD' }).format(1234.5), city: zoneCity(zone), zoneName, tag, zone }
}

/** What this device reports, or null when the runtime does not say. */
export const deviceRegion = () => { try { const { locale, timeZone } = Intl.DateTimeFormat().resolvedOptions(); return locale && timeZone ? { locale, timeZone } : null } catch { return null } }
