import { REPORT_CATALOG, getMetric } from './catalog.js'
import { DEFAULT_TIMEZONE, describeSchedule, validateSchedule } from './schedule.js'
import { hmacSha256Hex, safeEqual, sha256Hex } from './seal.js'

/**
 * The report definition: the final, declarative metadata an agent re-executes.
 * It names governed metrics, splits, filters, a schedule and conditions, and
 * nothing else. It holds no rows, no code and no model output, so any run of
 * it, by anyone or any agent, on any day, asks the same question of fresh data.
 */
export const REPORT_SCHEMA = 'highered.report-definition.v1'
export const VISUALS = Object.freeze(['table', 'bar', 'line', 'number'])
export const COMPARES = Object.freeze(['none', 'previous_run'])
export const OPERATORS = Object.freeze(['gt', 'gte', 'lt', 'lte', 'eq', 'ne'])
/** What a change condition compares with: the last run (the default), a result a steward pinned by name, or the same season a year earlier. */
export const BASELINES = Object.freeze(['previous_run', 'named', 'season'])
export const OPERATOR_LABEL = Object.freeze({ gt: 'is above', gte: 'is at least', lt: 'is below', lte: 'is at most', eq: 'equals', ne: 'changes from' })
export const FILTER_OPS = Object.freeze(['eq', 'in', 'not_in'])
export const CHANNELS = Object.freeze(['inbox', 'email'])
export const DELIVER_WHEN = Object.freeze(['always', 'condition_met'])

export const DEFAULT_WATCH = Object.freeze({ everyMinutes: 60, cooldownMinutes: 1440 })
export const DEFAULT_FRESHNESS = Object.freeze({ maxAgeHours: 48 })

const slug = /^[a-z][a-z0-9_]*$/
const text = (value, max = 200) => String(value ?? '').trim().slice(0, max)
const number = (value, fallback) => (Number.isFinite(Number(value)) && value !== null && value !== '' ? Number(value) : fallback)

const aliasFor = (id, taken) => {
  const base = id.split('.').pop().replace(/[^a-z0-9_]/g, '_')
  let alias = base
  for (let n = 2; taken.has(alias); n += 1) alias = `${base}_${n}`
  return alias
}

/** Keep only the fields the schema names, in a fixed shape, so a saved definition is canonical. */
export const normalizeDefinition = (input = {}, { catalog = REPORT_CATALOG, timezone = DEFAULT_TIMEZONE } = {}) => {
  const taken = new Set()
  const metrics = (Array.isArray(input.metrics) ? input.metrics : []).map((item) => {
    const id = text(typeof item === 'string' ? item : item?.id, 80)
    const alias = text(typeof item === 'object' ? item?.as : '', 40) && slug.test(item.as) && !taken.has(item.as) ? item.as : aliasFor(id, taken)
    taken.add(alias)
    return { id, as: alias }
  })
  const schedule = input.schedule ? {
    cadence: text(input.schedule.cadence, 20),
    at: text(input.schedule.at, 5),
    ...(input.schedule.cadence === 'weekly' ? { weekday: number(input.schedule.weekday, -1) } : {}),
    ...(input.schedule.cadence === 'monthly' ? { dayOfMonth: number(input.schedule.dayOfMonth, -1) } : {}),
    timezone: text(input.schedule.timezone || timezone, 60),
  } : null
  const watch = input.watch ? {
    everyMinutes: number(input.watch.everyMinutes, DEFAULT_WATCH.everyMinutes),
    cooldownMinutes: number(input.watch.cooldownMinutes, DEFAULT_WATCH.cooldownMinutes),
    conditions: (Array.isArray(input.watch.conditions) ? input.watch.conditions : []).map((item, index) => ({
      id: text(item?.id, 40) || `c${index + 1}`,
      metric: text(item?.metric, 40),
      test: text(item?.test, 10) || 'value',
      op: text(item?.op, 5),
      threshold: number(item?.threshold, Number.NaN),
      scope: text(item?.scope, 5) || 'any',
      // Only a non-default baseline is written, so a definition saved before baselines existed keeps its seal.
      ...(text(item?.baseline, 20) && text(item?.baseline, 20) !== 'previous_run' ? { baseline: text(item.baseline, 20), ...(item.baseline === 'named' ? { baselineName: text(item.baselineName, 40) } : {}) } : {}),
    })),
  } : null
  return {
    schema: REPORT_SCHEMA,
    title: text(input.title, 120),
    question: text(input.question, 500),
    catalogVersion: text(input.catalogVersion || catalog.version, 40),
    metrics,
    dimensions: (Array.isArray(input.dimensions) ? input.dimensions : []).map((item) => text(item, 40)),
    filters: (Array.isArray(input.filters) ? input.filters : []).map((item) => ({
      dimension: text(item?.dimension, 40), op: text(item?.op, 10) || 'eq',
      values: (Array.isArray(item?.values) ? item.values : [item?.value]).filter((value) => value !== undefined && value !== null).map((value) => text(value, 60)),
    })),
    sort: input.sort?.by ? { by: text(input.sort.by, 40), direction: input.sort.direction === 'asc' ? 'asc' : 'desc' } : null,
    limit: input.limit ? number(input.limit, null) : null,
    compare: COMPARES.includes(input.compare) ? input.compare : 'none',
    visual: VISUALS.includes(input.visual) ? input.visual : 'table',
    schedule,
    watch,
    delivery: {
      channel: text(input.delivery?.channel, 10) || 'inbox',
      audience: text(input.delivery?.audience, 40) || 'owner',
      when: text(input.delivery?.when, 20) || 'always',
    },
    freshness: { maxAgeHours: number(input.freshness?.maxAgeHours, DEFAULT_FRESHNESS.maxAgeHours) },
  }
}

/** Every problem with a definition against a catalog; an empty list means an agent may run it. */
export const validateDefinition = (definition, { catalog = REPORT_CATALOG } = {}) => {
  const errors = []
  if (!definition || typeof definition !== 'object') return ['definition is missing']
  if (definition.schema !== REPORT_SCHEMA) errors.push(`schema must be ${REPORT_SCHEMA}`)
  if (!definition.title) errors.push('give the report a title')
  const metrics = (definition.metrics || []).map((item) => ({ ...item, spec: getMetric(item.id, catalog) }))
  if (metrics.length < 1 || metrics.length > 4) errors.push('a report needs one to four metrics')
  const aliases = new Set()
  for (const item of metrics) {
    if (!item.spec) errors.push(`unknown metric ${item.id || '(blank)'}; use one from the catalog`)
    if (!slug.test(item.as || '')) errors.push(`metric alias ${item.as || '(blank)'} must be lower_snake`)
    if (aliases.has(item.as)) errors.push(`metric alias ${item.as} is used twice`)
    aliases.add(item.as)
  }
  const known = metrics.filter((item) => item.spec)
  const splits = (dimension) => known.every((item) => item.spec.dimensions.includes(dimension))
  const dimensions = definition.dimensions || []
  if (dimensions.length > 2) errors.push('split by at most two dimensions')
  if (new Set(dimensions).size !== dimensions.length) errors.push('a dimension is listed twice')
  for (const dimension of dimensions) {
    if (!catalog.dimensions[dimension]) errors.push(`unknown dimension ${dimension}`)
    else if (!splits(dimension)) errors.push(`not every metric can be split by ${dimension}`)
  }
  for (const filter of definition.filters || []) {
    if (!catalog.dimensions[filter.dimension]) errors.push(`filter on unknown dimension ${filter.dimension}`)
    else if (!splits(filter.dimension)) errors.push(`not every metric can be filtered by ${filter.dimension}`)
    if (!FILTER_OPS.includes(filter.op)) errors.push(`filter operator ${filter.op} is not allowed`)
    if (!filter.values?.length) errors.push(`filter on ${filter.dimension} needs a value`)
  }
  if (definition.sort && !aliases.has(definition.sort.by) && !dimensions.includes(definition.sort.by)) errors.push(`sort by ${definition.sort.by} is not a metric or a split`)
  if (definition.limit !== null && !(Number.isInteger(definition.limit) && definition.limit >= 1 && definition.limit <= 200)) errors.push('limit must be a whole number from 1 to 200')
  if (!VISUALS.includes(definition.visual)) errors.push(`visual must be one of ${VISUALS.join(', ')}`)
  if (definition.visual === 'number' && (dimensions.length > 0 || metrics.length > 1)) errors.push('a single number has one metric and no split')
  if (definition.visual === 'line' && dimensions[0] !== 'term') errors.push('a line chart runs over terms')
  errors.push(...validateSchedule(definition.schedule))
  if (definition.watch) {
    const watch = definition.watch
    if (!(Number.isInteger(watch.everyMinutes) && watch.everyMinutes >= 15 && watch.everyMinutes <= 1440)) errors.push('a watch checks every 15 to 1440 minutes')
    if (!(Number.isInteger(watch.cooldownMinutes) && watch.cooldownMinutes >= 0 && watch.cooldownMinutes <= 10080)) errors.push('a watch repeats no more often than every 0 to 10080 minutes')
    if (!watch.conditions.length || watch.conditions.length > 5) errors.push('a watch needs one to five conditions')
    const ids = new Set()
    for (const condition of watch.conditions) {
      if (!slug.test(condition.id)) errors.push(`condition id ${condition.id} must be lower_snake`)
      if (ids.has(condition.id)) errors.push(`condition id ${condition.id} is used twice`)
      ids.add(condition.id)
      if (!aliases.has(condition.metric)) errors.push(`condition ${condition.id} names ${condition.metric}, which is not one of the report's metrics`)
      if (!['value', 'change'].includes(condition.test)) errors.push(`condition ${condition.id} tests value or change`)
      if (!OPERATORS.includes(condition.op)) errors.push(`condition ${condition.id} operator ${condition.op} is not allowed`)
      if (!Number.isFinite(condition.threshold)) errors.push(`condition ${condition.id} needs a numeric threshold`)
      if (!['any', 'all'].includes(condition.scope)) errors.push(`condition ${condition.id} scope is any or all`)
      if (condition.op === 'ne' && condition.test !== 'change') errors.push(`condition ${condition.id}: "changes from" applies to a change test`)
      if (condition.baseline !== undefined) {
        if (!BASELINES.includes(condition.baseline)) errors.push(`condition ${condition.id} baseline must be one of ${BASELINES.join(', ')}`)
        else if (condition.test !== 'change') errors.push(`condition ${condition.id}: a baseline applies to a change test`)
        if (condition.baseline === 'named' && !slug.test(condition.baselineName || '')) errors.push(`condition ${condition.id} names a baseline that must be lower_snake`)
        if (condition.baseline === 'season' && !dimensions.includes('term')) errors.push(`condition ${condition.id}: a season baseline needs the report split by term`)
      }
    }
  }
  if (!CHANNELS.includes(definition.delivery?.channel)) errors.push(`delivery channel must be one of ${CHANNELS.join(', ')}`)
  if (!/^(owner|[a-z][a-z-]*)$/.test(definition.delivery?.audience || '')) errors.push('delivery audience is the owner or a role')
  if (!DELIVER_WHEN.includes(definition.delivery?.when)) errors.push('delivery happens always or when a condition is met')
  if (definition.delivery?.when === 'condition_met' && !definition.watch) errors.push('delivery on a condition needs a watch')
  if (!definition.schedule && !definition.watch && definition.delivery?.when === 'always' && definition.delivery?.channel === 'email') errors.push('an email report needs a schedule or a watch; a one-off report is shown, not mailed')
  if (!(Number.isInteger(definition.freshness?.maxAgeHours) && definition.freshness.maxAgeHours >= 1 && definition.freshness.maxAgeHours <= 720)) errors.push('freshness limit is 1 to 720 hours')
  return errors
}

/** What kind of report this is: it decides which model tier the designer asks for. */
export const reportKind = (definition) => (definition.watch?.conditions?.length ? 'watch' : definition.schedule ? 'scheduled' : 'snapshot')

const canonical = (value) => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`
  return JSON.stringify(value === undefined ? null : value)
}

/**
 * The identity of a definition: SHA-256 over its canonical form, so two
 * different definitions cannot be made to share one. It is a digest, not a
 * signature; a host that holds a key adds a seal (`sealDefinition`) that nobody
 * without the key can recompute.
 */
export const fingerprint = (definition) => `fp2-${sha256Hex(canonical(definition))}`

/** The fast hash earlier versions stored. Kept only to read a definition saved before the SHA-256 fingerprint. */
const legacyFingerprint = (definition) => {
  let hash = 0xcbf29ce484222325n
  for (const byte of new TextEncoder().encode(canonical(definition))) {
    hash ^= BigInt(byte)
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn
  }
  return `fp1-${hash.toString(16).padStart(16, '0')}`
}

/** Does the stored fingerprint still describe this definition? A stored legacy value is accepted once and replaced on the next save. */
export const fingerprintMatches = (definition, stored) => (String(stored).startsWith('fp1-') ? safeEqual(legacyFingerprint(definition), stored) : safeEqual(fingerprint(definition), stored))

/** A keyed seal over a definition: HMAC-SHA-256 of its fingerprint. Without the key it cannot be recomputed after an edit. */
export const sealDefinition = (definition, key) => {
  if (!key) throw new Error('a seal key is required')
  return `seal1-${hmacSha256Hex(key, fingerprint(definition))}`
}

export const verifySeal = (definition, seal, key) => Boolean(key && seal) && safeEqual(sealDefinition(definition, key), seal)

const conditionText = (condition) => {
  const alias = condition.metric
  const since = condition.baseline === 'named' ? `the baseline ${condition.baselineName}` : condition.baseline === 'season' ? 'the same season a year earlier' : 'the last check'
  if (condition.test === 'change') return condition.op === 'ne' ? `${alias} changes since ${since}` : `the change in ${alias} since ${since} ${OPERATOR_LABEL[condition.op]} ${condition.threshold}`
  return `${alias} ${OPERATOR_LABEL[condition.op]} ${condition.threshold}${condition.scope === 'all' ? ' in every row' : ' in any row'}`
}

/** The definition in plain language, for the designer to show and an approver to read. */
export const describeDefinition = (definition, catalog = REPORT_CATALOG) => {
  const lines = []
  const names = definition.metrics.map((item) => getMetric(item.id, catalog)?.label || item.id)
  lines.push(`Shows ${names.join(', ')}${definition.dimensions.length ? `, by ${definition.dimensions.map((id) => catalog.dimensions[id]?.label || id).join(' and ').toLowerCase()}` : ''}.`)
  for (const filter of definition.filters) lines.push(`Only ${catalog.dimensions[filter.dimension]?.label?.toLowerCase() || filter.dimension} ${filter.op === 'not_in' ? 'not ' : ''}${filter.values.join(', ')}.`)
  if (definition.compare === 'previous_run') lines.push('Shows the change since the last run.')
  lines.push(describeSchedule(definition.schedule) + '.')
  if (definition.watch) {
    lines.push(`Checked every ${definition.watch.everyMinutes} minutes; repeats at most every ${definition.watch.cooldownMinutes} minutes.`)
    for (const condition of definition.watch.conditions) lines.push(`Tells ${definition.delivery.audience === 'owner' ? 'its owner' : definition.delivery.audience} when ${conditionText(condition)}.`)
  }
  lines.push(`Delivered to ${definition.delivery.audience === 'owner' ? 'its owner' : definition.delivery.audience} by ${definition.delivery.channel === 'email' ? 'email' : 'the inbox'}${definition.delivery.when === 'condition_met' ? ', only when a condition is met' : ''}.`)
  lines.push(`Data older than ${definition.freshness.maxAgeHours} hours is flagged and not delivered.`)
  return lines
}
