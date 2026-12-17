import { shellPreferences } from './shell-copy.js'

/**
 * A route label that a module supplies as a translated message (step 8.27.39).
 *
 *   { id: 'decisions', icon: '...', label: routeLabel('route.decisions', { 'en-US': 'Decisions', 'es-US': 'Decisiones' }) }
 *
 * A plain string label still works and is shown as written in every language. Only the message key is enumerable, so the
 * committed Atlas registry (scripts/build-module-atlas.mjs writes route.label with JSON.stringify) records `{ messageKey }`
 * and renaming or retranslating the words never changes the registry.
 */
const SOURCE_LANGUAGE = 'en-US'
const canonical = (language) => { try { return Intl.getCanonicalLocales(language)[0] } catch { return null } }

export const routeLabel = (messageKey, messages) => {
  if (typeof messageKey !== 'string' || !messageKey.trim()) throw new TypeError('A route label message needs a key')
  if (!messages || typeof messages !== 'object' || Array.isArray(messages)) throw new TypeError(`Route label ${messageKey} needs its messages by language`)
  const catalog = new Map()
  for (const [language, text] of Object.entries(messages)) {
    if (typeof text !== 'string' || !text.trim()) throw new TypeError(`Route label ${messageKey} has no text for ${language}`)
    const tag = canonical(language)
    if (!tag) throw new TypeError(`Route label ${messageKey} names an unknown language: ${language}`)
    catalog.set(tag, text)
  }
  if (!catalog.has(SOURCE_LANGUAGE)) throw new TypeError(`Route label ${messageKey} needs ${SOURCE_LANGUAGE} text`)
  const label = { messageKey }
  Object.defineProperty(label, 'messages', { value: Object.freeze(Object.fromEntries(catalog)), enumerable: false })
  return Object.freeze(label)
}

export const isRouteMessage = (label) => Boolean(label) && typeof label === 'object' && typeof label.messageKey === 'string' && Boolean(label.messages)

/** True for the two forms a route label may take. */
export const isRouteLabel = (label) => (typeof label === 'string' && label !== '') || isRouteMessage(label)

/** The text of a route label for the person's language (a state, preferences or a language tag); a plain string is returned as is. */
export const routeLabelText = (label, state) => {
  if (!isRouteMessage(label)) return typeof label === 'string' ? label : ''
  const requested = canonical(typeof state === 'string' ? state : shellPreferences(state || {}).language) || SOURCE_LANGUAGE
  const base = new Intl.Locale(requested).language
  if (Object.hasOwn(label.messages, requested)) return label.messages[requested]
  const sameLanguage = Object.keys(label.messages).find((tag) => new Intl.Locale(tag).language === base)
  return label.messages[sameLanguage ?? SOURCE_LANGUAGE]
}

/** Words in a route label's text in every language it has (a plain string has one language). */
export const routeLabelTexts = (label) => (isRouteMessage(label) ? Object.values(label.messages) : typeof label === 'string' ? [label] : [])
