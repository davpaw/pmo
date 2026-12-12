import { DEFAULT_SCENARIO, FORECAST_BASE, INTERVENTIONS, SEGMENTS, forecast, normaliseScenario } from './data.js'

/**
 * Pure helpers for the Forecast screen: save and compare scenarios, and read a sentence as scenario settings. A sentence is only
 * ever turned into a suggestion; the executive confirms it (G-037). Nothing here opens a record: every figure is a count or a
 * modeled estimate already on the screen.
 */
export const SAVED_LIMIT = 2
export const FIELDS = Object.freeze(['aidPct', 'outreach', 'sections'])

export const sameScenario = (a, b) => FIELDS.every((field) => Number(a?.[field]) === Number(b?.[field]))
export const isCurrent = (scenario) => sameScenario(normaliseScenario(scenario), DEFAULT_SCENARIO)

/** The measures the comparison shows for one scenario. */
export const measuresOf = (scenario) => {
  const f = forecast(scenario)
  return { scenario: f.scenario, expected: f.expected, yieldPct: f.yieldPct, utilizationPct: f.utilizationPct, netRevenueM: f.netRevenueM }
}

const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, a: 1, an: 1, another: 1, un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, otra: 1, otro: 1 }
const LEVELS = [['none', 'ninguno', 'ninguna', 'sin'], ['standard', 'estandar', 'estándar', 'normal'], ['enhanced', 'mejorado', 'mejorada', 'reforzado'], ['maximum', 'max', 'maximo', 'máximo', 'maxima', 'máxima']]
const number = (token) => (/^\d+(?:[.,]\d+)?$/.test(token) ? Number(token.replace(',', '.')) : NUMBER_WORDS[token])

/**
 * Read a sentence as scenario settings, from the current ones. Returns { settings, changes, clamped } or null when it names none of
 * the three controls. "Open one more section" adds to the extra sections; "sections to 3" sets them. Values outside the limits are
 * brought to the limit and flagged.
 */
export const scenarioFromSentence = (text, current = DEFAULT_SCENARIO) => {
  const lower = String(text ?? '').toLowerCase().slice(0, 280)
  const start = normaliseScenario(current)
  const next = { ...start }
  let found = false
  const aid = /(?:aid|discount|ayuda|descuento)[^\d]{0,40}?(\d{1,2}(?:[.,]\d+)?)\s*(?:%|percent|por\s*ciento)/.exec(lower) || /(\d{1,2}(?:[.,]\d+)?)\s*(?:%|percent|por\s*ciento)\s*(?:aid|discount|ayuda|descuento)/.exec(lower)
  if (aid) { next.aidPct = Number(aid[1].replace(',', '.')); found = true }
  if (/outreach|alcance|divulg/.test(lower)) {
    const words = lower.split(/[^a-záéíóúñ0-9]+/)
    const level = LEVELS.findIndex((names) => names.some((name) => words.includes(name)))
    if (level >= 0) { next.outreach = level; found = true }
  }
  const absolute = /(?:sections?|secciones|secci[oó]n)\s+(?:to|a)\s+(\d+)/.exec(lower)
  if (absolute) { next.sections = Number(absolute[1]); found = true }
  else {
    const more = '(?:more\\s+|additional\\s+|extra\\s+|m[aá]s\\s+|adicionales?\\s+)?', noun = '(?:sections?|secciones|secci[oó]n)\\b'
    // "two more sections", then "one more BIO section" (a course code between the amount and the noun).
    const plain = new RegExp(`(\\d+|[a-záéíóú]+)\\s+${more}${noun}`).exec(lower), coded = new RegExp(`(\\d+|[a-záéíóú]+)\\s+${more}[a-z]{2,4}\\s*\\d{0,3}\\s+${noun}`).exec(lower)
    const amount = [plain, coded].map((match) => (match ? number(match[1]) : undefined)).find((value) => value !== undefined)
    if (amount !== undefined) { next.sections = start.sections + amount; found = true }
  }
  if (!found) return null
  const settings = normaliseScenario(next)
  const clamped = FIELDS.filter((field) => Number.isFinite(next[field]) && next[field] !== settings[field])
  return { settings, changes: FIELDS.filter((field) => settings[field] !== start[field]), clamped }
}

/** Which segments a sentence asks about; every segment when it names none. */
export const segmentsFromSentence = (text) => {
  const lower = String(text ?? '').toLowerCase()
  const picks = [['seg-aid', /first.?gen|primera generaci|aid gap|ayuda/], ['seg-seat', /bio|seat|cupo|secci/], ['seg-late', /late|deposit|tard|dep[oó]sito/]]
  const named = picks.filter(([, pattern]) => pattern.test(lower)).map(([id]) => id)
  return SEGMENTS.filter((segment) => !named.length || named.includes(segment.id))
}

export const interventionOf = (id) => INTERVENTIONS.find((item) => item.id === id)
export { FORECAST_BASE }
