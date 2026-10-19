import { REPORT_CATALOG, catalogForDesigner } from './catalog.js'
import { REPORT_SCHEMA, describeDefinition, normalizeDefinition, reportKind, validateDefinition } from './definition.js'

/**
 * The report designer. A person describes what they want in a sentence; a
 * model, reached through AIRouter, turns it into a draft definition from the
 * metric catalog; the designer checks the draft against the catalog, sends
 * problems back for repair, and returns a definition only when it validates.
 * The model never sees rows, and what it returns is data, not code, so the
 * saved result is exactly what an agent will run.
 *
 * The model call is injected (`propose`), because AIRouter is the only door
 * for outbound AI traffic and this package does not open its own. Without one,
 * a small rule reader drafts the definition so the designer still works
 * offline; the result says which source drafted it.
 */
export const MAX_ATTEMPTS = 3

/** The model tier to ask AIRouter for. A name of a preference, never a vendor model. */
export const MODEL_PREFERENCE = Object.freeze({ snapshot: 'fast', scheduled: 'balanced', watch: 'careful' })

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export const refusalsFor = (question, catalog = REPORT_CATALOG) => catalog.excluded
  .filter((item) => item.pattern.test(String(question).toLowerCase()))
  .map((item) => ({ id: item.id, reason: item.reason }))

/** A cheap read of the sentence to pick a model tier before any model is called. */
export const inferKind = (question) => {
  const lower = String(question).toLowerCase()
  if (/\b(alert|notify|warn|tell me|let me know|whenever|when|if)\b/.test(lower)) return 'watch'
  if (/\b(daily|weekly|monthly|hourly|every|each (day|week|month))\b/.test(lower)) return 'scheduled'
  return 'snapshot'
}

export const buildDesignerRequest = ({ question, catalog = REPORT_CATALOG, problems = [], attempt = 1 }) => ({
  task: 'report-design',
  preferredModel: MODEL_PREFERENCE[inferKind(question)],
  attempt,
  instructions: [
    `Return one JSON object in the ${REPORT_SCHEMA} shape and nothing else.`,
    'Use only metric ids and dimension ids from the catalog. Never invent one.',
    'Choose the narrowest report that answers the question.',
    'If the person asks to be alerted, add a watch with conditions on the report\'s own metric aliases and set delivery.when to condition_met.',
    'If the person asks for a recurring report, add a schedule with a cadence, a local time and a time zone.',
    'A report shows counts and rates only. Refuse anything about named people.',
  ],
  question,
  catalog: catalogForDesigner(catalog),
  problems,
})

const parseTime = (lower) => {
  const match = lower.match(/\bat (\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/)
  if (!match) return /\bevening\b/.test(lower) ? '17:00' : /\bafternoon\b/.test(lower) ? '14:00' : '08:00'
  let hour = Number(match[1])
  if (match[3] === 'pm' && hour < 12) hour += 12
  if (match[3] === 'am' && hour === 12) hour = 0
  return `${String(Math.min(hour, 23)).padStart(2, '0')}:${match[2] || '00'}`
}

const parseSchedule = (lower, timezone) => {
  const named = WEEKDAYS.find((day) => new RegExp(`\\b(every|on|each) ${day}s?\\b`).test(lower) || new RegExp(`\\b${day}s\\b`).test(lower))
  if (/\bhourly\b|\bevery hour\b/.test(lower)) return { cadence: 'hourly', at: '00:00', timezone }
  if (named !== undefined || /\bweekly\b|\bevery week\b|\beach week\b/.test(lower)) return { cadence: 'weekly', weekday: named ? WEEKDAYS.indexOf(named) : 1, at: parseTime(lower), timezone }
  if (/\bdaily\b|\bevery day\b|\beach day\b|\bevery (morning|evening)\b/.test(lower)) return { cadence: 'daily', at: parseTime(lower), timezone }
  if (/\bmonthly\b|\bevery month\b|\beach month\b/.test(lower)) return { cadence: 'monthly', dayOfMonth: 1, at: parseTime(lower), timezone }
  return null
}

const parseCondition = (lower, alias) => {
  const threshold = lower.match(/\b(above|over|exceeds?|greater than|more than|at least|below|under|less than|fewer than|at most)\s+(\d+(?:\.\d+)?)\s*%?/)
  if (threshold) {
    const word = threshold[1]
    const op = /at least/.test(word) ? 'gte' : /at most/.test(word) ? 'lte' : /above|over|exceed|greater|more/.test(word) ? 'gt' : 'lt'
    return { id: 'threshold', metric: alias, test: 'value', op, threshold: Number(threshold[2]), scope: 'any' }
  }
  if (/\b(changes?|moves?|shifts?)\b/.test(lower)) return { id: 'any_change', metric: alias, test: 'change', op: 'ne', threshold: 0, scope: 'any' }
  if (/\b(rises?|increases?|goes up|grows?)\b/.test(lower)) return { id: 'rises', metric: alias, test: 'change', op: 'gt', threshold: 0, scope: 'any' }
  if (/\b(falls?|drops?|decreases?|goes down|declines?)\b/.test(lower)) return { id: 'falls', metric: alias, test: 'change', op: 'lt', threshold: 0, scope: 'any' }
  return null
}

/** The offline drafter. It reads the sentence against the catalog's own words. */
export const rulesPropose = ({ question, catalog = REPORT_CATALOG, timezone = 'America/New_York' }) => {
  let work = ` ${String(question).toLowerCase()} `
  const notes = []
  const wanted = []
  const byPhrase = [...work.matchAll(/\bby ([a-z ]+?)(?= and | with | when | if | every | weekly | daily | monthly |,|\.|\?| at | for | only | in |$)/g)].map((match) => match[1].trim())
  const dimensions = []
  for (const phrase of byPhrase.flatMap((item) => item.split(/ and |,/).map((part) => part.trim()))) {
    const found = Object.entries(catalog.dimensions).find(([, item]) => item.synonyms.includes(phrase))
    if (found && !dimensions.includes(found[0])) dimensions.push(found[0])
    if (found) work = work.replace(new RegExp(`\\b${escape(phrase)}\\b`), ' ')
  }
  const pairs = catalog.metrics.flatMap((item) => item.synonyms.map((phrase) => ({ phrase, id: item.id }))).sort((a, b) => b.phrase.length - a.phrase.length)
  for (const { phrase, id } of pairs) {
    const pattern = new RegExp(`\\b${escape(phrase)}\\b`)
    if (pattern.test(work)) {
      if (!wanted.includes(id)) wanted.push(id)
      work = work.replace(pattern, ' ')
    }
  }
  const metrics = wanted.map((id) => catalog.metrics.find((item) => item.id === id)).slice(0, 4)
  const lower = ` ${String(question).toLowerCase()} `
  if (/\b(trend|over time|term over term|by term)\b/.test(lower) && !dimensions.includes('term')) dimensions.unshift('term')
  const usable = dimensions.filter((id) => metrics.every((item) => item.dimensions.includes(id))).slice(0, 2)
  for (const id of dimensions) if (!usable.includes(id)) notes.push(`Not every chosen metric can be split by ${catalog.dimensions[id].label.toLowerCase()}, so it was left out.`)
  const first = metrics[0]
  const alias = first ? first.id.split('.').pop() : ''
  const schedule = parseSchedule(lower, timezone)
  const watching = /\b(alert|notify|warn|tell|let me know|whenever|when|if)\b/.test(lower)
  const condition = watching && first ? parseCondition(lower, alias) : null
  if (watching && first && !condition) notes.push('No condition was found in the sentence, so no alert was added.')
  const title = String(question).trim().replace(/[?.!]+$/, '')
  return {
    title: title ? title[0].toUpperCase() + title.slice(1, 119) : '',
    question: String(question).trim(),
    metrics: metrics.map((item) => ({ id: item.id })),
    dimensions: usable,
    visual: !usable.length && metrics.length === 1 ? 'number' : usable[0] === 'term' && usable.length === 1 ? 'line' : 'table',
    compare: /\b(change since|since last|compared? (to|with) (the )?last|versus last)\b/.test(lower) ? 'previous_run' : 'none',
    schedule,
    watch: condition ? { everyMinutes: 1440, cooldownMinutes: 1440, conditions: [condition] } : null,
    delivery: { channel: /\bemail\b/.test(lower) ? 'email' : 'inbox', audience: 'owner', when: condition ? 'condition_met' : 'always' },
    notes,
  }
}

const SECTION = /\{[\s\S]*\}/
const parseDraft = (raw) => {
  if (raw && typeof raw === 'object') return raw
  const match = String(raw ?? '').match(SECTION)
  if (!match) throw new Error('the designer returned no JSON')
  return JSON.parse(match[0])
}

const KNOWN_KEYS = new Set(['schema', 'title', 'question', 'catalogVersion', 'metrics', 'dimensions', 'filters', 'sort', 'limit', 'compare', 'visual', 'schedule', 'watch', 'delivery', 'freshness', 'notes'])

/** Advice that does not block saving but that an author or approver should see. */
export const lintDefinition = (definition, catalog = REPORT_CATALOG) => {
  const warnings = []
  if (definition.watch && definition.watch.everyMinutes < 1440) warnings.push('The data refreshes about once a day, so checking more often than daily will mostly repeat the same answer.')
  const hasChange = definition.watch?.conditions.some((item) => item.test === 'change')
  if (hasChange) warnings.push('A change condition needs an earlier check to compare with, so it cannot fire on its first check.')
  for (const condition of definition.watch?.conditions || []) {
    const spec = catalog.metrics.find((item) => item.id === definition.metrics.find((entry) => entry.as === condition.metric)?.id)
    if (spec?.unit === 'percent' && condition.test === 'value' && (condition.threshold < 0 || condition.threshold > 100)) warnings.push(`Condition ${condition.id} compares a percent with ${condition.threshold}, which it can never reach.`)
  }
  if (definition.delivery.audience !== 'owner') warnings.push(`This report goes to ${definition.delivery.audience}; they will see the same counts the author sees.`)
  if (definition.metrics.some((item) => catalog.metrics.find((spec) => spec.id === item.id)?.basis !== 'observed')) warnings.push('Some figures are modeled, not observed; the report labels them.')
  return warnings
}

const assess = ({ draft, asked, catalog, timezone, source, attempts }) => {
  const definition = normalizeDefinition({ ...draft, question: asked }, { catalog, timezone })
  const errors = validateDefinition(definition, { catalog })
  if (errors.length) return { errors, definition }
  const ignored = Object.keys(draft).filter((key) => !KNOWN_KEYS.has(key))
  const advice = [...(draft.notes || []), ...lintDefinition(definition, catalog)]
  if (ignored.length) advice.push(`Ignored fields that are not part of a report: ${ignored.join(', ')}.`)
  return {
    errors: [],
    result: {
      status: 'ok', source, attempts, kind: reportKind(definition), askedKind: inferKind(asked),
      preferredModel: MODEL_PREFERENCE[reportKind(definition)],
      definition, explanation: describeDefinition(definition, catalog), warnings: advice,
    },
  }
}

const precheck = (question, catalog) => {
  const asked = String(question ?? '').trim()
  if (asked.length < 8) return { asked, early: { status: 'needs_review', problems: ['Describe the report in a sentence.'], attempts: 0 } }
  const refusals = refusalsFor(asked, catalog)
  if (refusals.length) return { asked, early: { status: 'refused', refusals, attempts: 0 } }
  return { asked, early: null }
}

/**
 * The same design without a model: the built-in reader drafts, the designer
 * validates. It is synchronous, so a screen can use it with no network.
 */
export const designReportOffline = ({ question, catalog = REPORT_CATALOG, timezone = 'America/New_York' }) => {
  const { asked, early } = precheck(question, catalog)
  if (early) return early
  const draft = rulesPropose({ question: asked, catalog, timezone })
  const checked = assess({ draft, asked, catalog, timezone, source: 'rules', attempts: 1 })
  return checked.result || { status: 'needs_review', source: 'rules', attempts: 1, problems: checked.errors, draft: checked.definition }
}

/**
 * Turn a sentence into a validated definition. `propose` is the AIRouter call:
 * it takes the request and returns a draft (object or JSON text). If a draft
 * does not validate, its problems are sent back and it is asked to repair, up
 * to `maxAttempts`. The result is `ok`, `refused` or `needs_review`.
 */
export const designReport = async ({ question, propose = null, catalog = REPORT_CATALOG, maxAttempts = MAX_ATTEMPTS, timezone = 'America/New_York' }) => {
  if (!propose) return designReportOffline({ question, catalog, timezone })
  const { asked, early } = precheck(question, catalog)
  if (early) return early
  let problems = []
  let last = null
  let attempts = 0
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    attempts = attempt
    let draft
    try {
      draft = parseDraft(await propose(buildDesignerRequest({ question: asked, catalog, problems, attempt })))
    } catch (error) {
      problems = [`The designer could not be reached or returned something unreadable: ${error.message}`]
      continue
    }
    const checked = assess({ draft, asked, catalog, timezone, source: 'model', attempts: attempt })
    if (checked.result) return checked.result
    problems = checked.errors
    last = checked.definition
  }
  return { status: 'needs_review', source: 'model', attempts, problems, draft: last }
}
