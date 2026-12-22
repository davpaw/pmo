import { html } from './html.js'

const scalar = value => {
  if (value === null || value === undefined) return ''
  if (!['string', 'number', 'boolean'].includes(typeof value) || (typeof value === 'number' && !Number.isFinite(value)) || String(value).length > 10000) throw new TypeError('Expected a bounded display value')
  return String(value)
}
const finite = value => { if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError('Expected a finite number'); return value }
const settings = preferences => {
  let locale = 'en-US', timeZone = 'UTC'
  try { locale = Intl.getCanonicalLocales(preferences.locale ?? preferences.language ?? locale)[0] ?? locale } catch { /* Source format fallback. */ }
  try { timeZone = new Intl.DateTimeFormat(locale, { timeZone: preferences.timeZone ?? timeZone }).resolvedOptions().timeZone } catch { /* UTC fallback. */ }
  return { locale, timeZone }
}
const dateValue = value => {
  if (!(value instanceof Date) && typeof value !== 'number' && !(typeof value === 'string' && /^\d{4}-\d\d-\d\d(?:T.*)?$/.test(value))) throw new TypeError('Expected a date or ISO date')
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) throw new RangeError('Invalid date')
  return date
}

/** Intl-backed display fragments. Results are escaped html markers, not bare markup.
 * Person names honor displayName first; structured names use common locale ordering
 * (Intl.Locale), with an explicit order override for the person's own convention.
 */
export const createFormatters = (preferences = {}) => {
  const { locale, timeZone } = settings(preferences)
  const dateText = (value, options = { dateStyle: 'medium' }) => new Intl.DateTimeFormat(locale, { ...options, timeZone: typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) ? 'UTC' : timeZone }).format(dateValue(value))
  const dateTimeText = (value, options = { dateStyle: 'medium', timeStyle: 'short' }) => dateText(value, options)
  return Object.freeze({
    locale, timeZone, dateText, dateTimeText,
    date: (value, options) => html`${dateText(value, options)}`,
    time: (value, options = { timeStyle: 'short' }) => html`${dateText(value, options)}`,
    dateTime: (value, options) => html`${dateTimeText(value, options)}`,
    number: (value, options = {}) => html`${new Intl.NumberFormat(locale, options).format(finite(value))}`,
    currency: (value, currency = 'USD', options = {}) => {
      if (!/^[A-Z]{3}$/.test(currency)) throw new TypeError('Expected a currency code')
      return html`${new Intl.NumberFormat(locale, { ...options, style: 'currency', currency }).format(finite(value))}`
    },
    list: (values, options = { style: 'long', type: 'conjunction' }) => {
      if (!Array.isArray(values) || values.length > 1000) throw new TypeError('Expected a bounded list')
      return html`${new Intl.ListFormat(locale, options).format(values.map(scalar))}`
    },
    relativeTime: (value, unit = 'day', options = { numeric: 'auto' }) => html`${new Intl.RelativeTimeFormat(locale, options).format(finite(value), unit)}`,
    personName: (person, { order } = {}) => {
      if (!person || typeof person !== 'object' || Array.isArray(person)) return html`${scalar(person)}`
      if (person.displayName) return html`${scalar(person.displayName)}`
      if (order !== undefined && !['given-first', 'family-first'].includes(order)) throw new TypeError('Invalid name order')
      const language = new Intl.Locale(locale).language
      const familyFirst = order ? order === 'family-first' : ['zh', 'ja', 'ko', 'hu'].includes(language)
      const parts = [scalar(person.givenName), scalar(person.familyName)]
      if (familyFirst) parts.reverse()
      return html`${parts.filter(Boolean).join(familyFirst && ['zh', 'ja', 'ko'].includes(language) ? '' : ' ')}`
    },
  })
}

/** Bounded ICU-style subset: named values, cardinal/ordinal plurals, exact =n
 * branches, nested plurals and #. Apostrophes are literal. No eval, HTML,
 * arbitrary functions, rich-text slots or runtime catalog downloads.
 */
const parseMessage = source => {
  if (typeof source !== 'string' || source.length > 20000) throw new TypeError('Invalid message catalog')
  let index = 0, nodes = 0
  const name = () => { const m = /^[A-Za-z][A-Za-z0-9_]*/.exec(source.slice(index)); if (!m) throw new SyntaxError('Invalid message argument'); index += m[0].length; return m[0] }
  const space = () => { while (/\s/.test(source[index] ?? '') && index < source.length) index++ }
  const sequence = (depth = 0, nested = false) => {
    if (depth > 8) throw new RangeError('Message nesting limit')
    const out = []; let literal = ''
    const flush = () => { if (literal) { out.push(literal); literal = '' } }
    while (index < source.length && source[index] !== '}') {
      if (++nodes > 20000) throw new RangeError('Message size limit')
      if (source[index] !== '{') { literal += source[index++]; continue }
      flush(); index++; space(); const variable = name(); space()
      if (source[index] === '}') { index++; out.push({ variable }); continue }
      if (source[index++] !== ',') throw new SyntaxError('Invalid message argument')
      space(); const type = name(); space()
      if (!['plural', 'selectordinal'].includes(type) || source[index++] !== ',') throw new SyntaxError('Unsupported message format')
      const choices = Object.create(null)
      while (true) {
        space(); if (source[index] === '}') { index++; break }
        const match = /^(?:=-?\d+(?:\.\d+)?|zero|one|two|few|many|other)/.exec(source.slice(index))
        if (!match || Object.hasOwn(choices, match[0])) throw new SyntaxError('Invalid plural branch')
        index += match[0].length; space(); if (source[index++] !== '{') throw new SyntaxError('Missing plural branch')
        choices[match[0]] = sequence(depth + 1, true)
      }
      if (!Object.hasOwn(choices, 'other')) throw new SyntaxError('Plural requires other branch')
      out.push({ variable, type, choices })
    }
    flush()
    if (nested) { if (source[index++] !== '}') throw new SyntaxError('Unclosed message') }
    else if (index !== source.length) throw new SyntaxError('Unexpected closing brace')
    return out
  }
  return sequence()
}
/** Whole-message fallback, never fragment concatenation. Catalogs are code-owned.
 * Missing target messages use source-language plural rules but the user's number
 * formatting. All literal/interpolated content is escaped once through html.
 */
export const createMessages = (catalogs, preferences = {}, { sourceLanguage = 'en-US' } = {}) => {
  const compiled = new Map()
  for (const [language, entries] of Object.entries(catalogs)) {
    const canonical = Intl.getCanonicalLocales(language)[0]
    if (!entries || typeof entries !== 'object' || Array.isArray(entries) || Object.keys(entries).length > 2000) throw new TypeError('Invalid message catalog')
    compiled.set(canonical, new Map(Object.entries(entries).map(([id, source]) => [id, parseMessage(source)])))
  }
  sourceLanguage = Intl.getCanonicalLocales(sourceLanguage)[0]
  if (!compiled.has(sourceLanguage)) throw new TypeError('Missing source catalog')
  const { locale } = settings(preferences)
  let language
  try { language = Intl.getCanonicalLocales(preferences.language ?? sourceLanguage)[0] } catch { language = sourceLanguage }
  const selected = compiled.has(language) ? language : [...compiled.keys()].find(key => new Intl.Locale(key).language === new Intl.Locale(language).language) ?? sourceLanguage
  const messageText = (id, values = {}) => {
    const target = compiled.get(selected), source = compiled.get(sourceLanguage)
    const found = target.has(id) ? target.get(id) : source.get(id)
    if (!found) return scalar(id)
    const pluralLanguage = target.has(id) ? selected : sourceLanguage
    // Plural category follows the catalog language; number digits follow locale.
    let outputLength = 0
    const bounded = value => { outputLength += value.length; if (outputLength > 100000) throw new RangeError('Message output limit'); return value }
    const render = (nodes, pluralValue = null) => nodes.map(node => {
      if (typeof node === 'string') return bounded(pluralValue === null ? node : node.replaceAll('#', new Intl.NumberFormat(locale).format(pluralValue)))
      if (!Object.hasOwn(values, node.variable)) throw new TypeError(`Missing message value: ${node.variable}`)
      if (!node.type) return bounded(scalar(values[node.variable]))
      const value = finite(values[node.variable]), category = new Intl.PluralRules(pluralLanguage, { type: node.type === 'selectordinal' ? 'ordinal' : 'cardinal' }).select(value)
      return render(node.choices[`=${value}`] ?? node.choices[category] ?? node.choices.other, value)
    }).join('')
    return render(found)
  }
  return Object.freeze({
    language: selected, locale, messageText,
    message: (id, values) => html`${messageText(id, values)}`,
  })
}
