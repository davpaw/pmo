import { MIN_CELL, REPORT_CATALOG, getMetric } from './catalog.js'
import { fingerprint, validateDefinition } from './definition.js'

/**
 * Running a saved definition. This is deterministic: the same definition over
 * the same data returns the same result, with no model in the loop, which is
 * what lets an agent re-execute it on a schedule or on a condition. A count
 * under the minimum cell size is hidden, and a condition never sees a hidden
 * value, so an alert cannot be used to read a small group.
 */
const NONE = '(none)'
const round = (value) => Math.round(value * 10) / 10

const COMPARE = Object.freeze({
  gt: (a, b) => a > b, gte: (a, b) => a >= b, lt: (a, b) => a < b, lte: (a, b) => a <= b, eq: (a, b) => a === b, ne: (a, b) => a !== b,
})

const groupRows = (rows, dimensions) => {
  const groups = new Map()
  for (const row of rows) {
    const dims = Object.fromEntries(dimensions.map((id) => [id, row[id] === undefined || row[id] === null ? NONE : String(row[id])]))
    const key = dimensions.map((id) => dims[id]).join(' | ')
    if (!groups.has(key)) groups.set(key, { key, dims, rows: [] })
    groups.get(key).rows.push(row)
  }
  return groups
}

const measureGroup = (spec, rows) => {
  let value
  let size
  if (spec.measure.agg === 'count') { value = rows.length; size = rows.length }
  else if (spec.measure.agg === 'sum') { value = rows.reduce((sum, row) => sum + row.value, 0); size = value }
  else {
    const num = rows.reduce((sum, row) => sum + row.num, 0)
    const den = rows.reduce((sum, row) => sum + row.den, 0)
    value = den === 0 ? null : round((100 * num) / den)
    size = den
  }
  const suppressed = size > 0 && size < MIN_CELL
  return { value: suppressed ? null : value, suppressed, size }
}

const basisOf = (spec, rows) => {
  if (spec.basis !== 'mixed') return spec.basis
  const seen = new Set(rows.map((row) => row.basis))
  return seen.size === 1 ? [...seen][0] : 'mixed'
}

/**
 * Hiding one small cell is not enough when the cells of a group add up to a
 * total a reader can learn elsewhere (the same count without the split, or
 * from another report): the total minus every visible cell gives the hidden
 * one. So when exactly one cell of an additive metric is hidden in a group, the
 * smallest visible cell of that group is hidden too, and a reader learns only
 * the sum of the two. A group is the cells that differ in one split and agree
 * on the others. Ratios are not additive and are left as they are. Hiding one
 * cell can leave another group with a single hidden cell, so this repeats until
 * nothing changes.
 */
const hideComplements = (definition, rows, catalog) => {
  if (!definition.dimensions.length) return
  for (const item of definition.metrics) {
    const agg = getMetric(item.id, catalog).measure.agg
    if (agg !== 'count' && agg !== 'sum') continue
    let changed = true
    while (changed) {
      changed = false
      for (const dimension of definition.dimensions) {
        const groups = new Map()
        for (const row of rows) {
          const key = definition.dimensions.filter((id) => id !== dimension).map((id) => row.dims[id]).join(' | ')
          if (!groups.has(key)) groups.set(key, [])
          groups.get(key).push(row)
        }
        for (const cells of groups.values()) {
          if (cells.filter((row) => row.suppressed[item.as]).length !== 1) continue
          const visible = cells.filter((row) => !row.suppressed[item.as] && row.values[item.as] !== null)
          if (!visible.length) continue
          // A zero is hidden only when no other cell can be, since a zero beside the hidden cell would leave it equal to the total.
          const positive = visible.filter((row) => row.sizes[item.as] > 0)
          const pool = positive.length ? positive : visible
          const smallest = pool.reduce((least, row) => (row.sizes[item.as] < least.sizes[item.as] ? row : least))
          smallest.values[item.as] = null
          smallest.suppressed[item.as] = true
          smallest.secondary = { ...(smallest.secondary || {}), [item.as]: true }
          changed = true
        }
      }
    }
  }
}

/** The tables a metric reads, found by running it over a table set that records what it touches. */
export const metricNeeds = (spec) => {
  const touched = new Set()
  const tables = new Proxy({}, { get: (_, name) => { touched.add(String(name)); return [] } })
  spec.from(tables)
  return [...touched]
}

const tableRows = (definition, dataset, catalog) => {
  const tables = dataset.tables
  const merged = new Map()
  for (const item of definition.metrics) {
    const spec = getMetric(item.id, catalog)
    let rows = spec.from(tables)
    for (const filter of definition.filters) {
      const wanted = new Set(filter.values)
      rows = rows.filter((row) => (filter.op === 'not_in' ? !wanted.has(String(row[filter.dimension])) : wanted.has(String(row[filter.dimension]))))
    }
    for (const group of groupRows(rows, definition.dimensions).values()) {
      const target = merged.get(group.key) || { key: group.key, dims: group.dims, values: {}, suppressed: {}, sizes: {}, basis: {} }
      const measured = measureGroup(spec, group.rows)
      target.values[item.as] = measured.value
      target.suppressed[item.as] = measured.suppressed
      target.sizes[item.as] = measured.size
      target.basis[item.as] = basisOf(spec, group.rows)
      merged.set(group.key, target)
    }
  }
  const rows = [...merged.values()].map((row) => {
    for (const item of definition.metrics) {
      if (!(item.as in row.values)) { row.values[item.as] = null; row.suppressed[item.as] = false; row.sizes[item.as] = 0; row.basis[item.as] = getMetric(item.id, catalog).basis }
    }
    return row
  })
  hideComplements(definition, rows, catalog)
  for (const row of rows) delete row.sizes
  return rows
}

const sortRows = (rows, definition) => {
  const by = definition.sort?.by
  const direction = definition.sort?.direction === 'asc' ? 1 : -1
  const isMetric = definition.metrics.some((item) => item.as === by)
  const sorted = [...rows].sort((a, b) => {
    if (!by) return a.key.localeCompare(b.key)
    if (isMetric) {
      const left = a.values[by]
      const right = b.values[by]
      if (left === null && right === null) return a.key.localeCompare(b.key)
      if (left === null) return 1
      if (right === null) return -1
      return left === right ? a.key.localeCompare(b.key) : (left - right) * direction
    }
    return a.dims[by].localeCompare(b.dims[by]) * direction
  })
  return definition.limit ? sorted.slice(0, definition.limit) : sorted
}

const changeOf = (row, previous) => {
  const earlier = previous?.rows.find((item) => item.key === row.key)
  return Object.fromEntries(Object.keys(row.values).map((alias) => {
    const now = row.values[alias]
    const before = earlier?.values[alias]
    return [alias, now === null || before === null || before === undefined ? null : round(now - before)]
  }))
}

/** The year of a term id such as 2026-fall, moved back one, so a row is compared with the same season a year earlier. */
const yearEarlier = (key, dimensions) => {
  const index = dimensions.indexOf('term')
  const parts = key.split(' | ')
  const match = /^(\d{4})-(.+)$/.exec(parts[index] || '')
  if (!match) return null
  parts[index] = `${Number(match[1]) - 1}-${match[2]}`
  return parts.join(' | ')
}

/** The earlier value a change condition compares a row with, or why there is none. */
const earlierValue = (condition, row, { previous, baselines, rows, dimensions }) => {
  if (condition.baseline === 'named') return baselines?.[condition.baselineName]?.rows.find((item) => item.key === row.key)?.values[condition.metric]
  if (condition.baseline === 'season') {
    const key = yearEarlier(row.key, dimensions)
    return key === null ? undefined : rows.find((item) => item.key === key)?.values[condition.metric]
  }
  return previous?.rows.find((item) => item.key === row.key)?.values[condition.metric]
}

const evaluate = (condition, rows, context) => {
  const matching = []
  let comparable = 0
  for (const row of rows) {
    const now = row.values[condition.metric]
    if (now === null || now === undefined) continue
    let measured = now
    if (condition.test === 'change') {
      const earlier = earlierValue(condition, row, { ...context, rows })
      if (earlier === null || earlier === undefined) continue
      measured = round(now - earlier)
    }
    comparable += 1
    const threshold = condition.op === 'ne' && condition.test === 'change' ? 0 : condition.threshold
    if (COMPARE[condition.op](measured, threshold)) matching.push({ key: row.key, value: measured })
  }
  const met = condition.scope === 'all' ? comparable > 0 && matching.length === comparable : matching.length > 0
  const missing = condition.baseline === 'named' ? `no baseline named ${condition.baselineName} yet` : condition.baseline === 'season' ? 'no matching season a year earlier' : 'nothing earlier to compare with yet'
  const reason = comparable === 0 ? (condition.test === 'change' ? missing : 'no row has a visible value') : ''
  return { id: condition.id, metric: condition.metric, test: condition.test, ...(condition.baseline ? { baseline: condition.baseline } : {}), met, matching, checked: comparable, reason }
}

/**
 * Run a definition against a dataset. `previous` is the last result for the
 * same definition, used for "change since last run" and change conditions.
 * `baselines` holds results a steward pinned by name, for a change condition
 * that names one; a season baseline needs no stored result, because the
 * earlier season is a row of the same run. `now` is passed in, never read, so
 * runs are reproducible.
 */
export const runReport = (definition, { dataset, now, previous = null, baselines = {}, catalog = REPORT_CATALOG }) => {
  const errors = validateDefinition(definition, { catalog })
  if (errors.length) return { ok: false, errors }
  // A table nothing was published for is never read as empty: that would show a zero as a fact about the college.
  const missing = [...new Set(definition.metrics.flatMap((item) => metricNeeds(getMetric(item.id, catalog))))].filter((name) => !dataset.tables[name])
  if (missing.length) return { ok: false, notLoaded: true, errors: [`These records are not loaded yet: ${missing.join(', ')}.`] }
  const asOf = dataset.meta.asOf
  const ageHours = Math.max(0, Math.round(((new Date(now).getTime() - new Date(asOf).getTime()) / 3600000) * 10) / 10)
  const stale = ageHours > definition.freshness.maxAgeHours
  const all = tableRows(definition, dataset, catalog)
  const rows = sortRows(all, definition).map((row) => ({ ...row, change: definition.compare === 'previous_run' ? changeOf(row, previous) : null }))
  const conditions = (definition.watch?.conditions || []).map((condition) => evaluate(condition, all, { previous, baselines, dimensions: definition.dimensions }))
  return {
    ok: true,
    fingerprint: fingerprint(definition),
    title: definition.title,
    ranAt: new Date(now).toISOString(),
    asOf,
    dataset: dataset.meta.id,
    ageHours,
    stale,
    columns: [
      ...definition.dimensions.map((id) => ({ id, kind: 'dimension', label: catalog.dimensions[id].label })),
      ...definition.metrics.map((item) => ({ id: item.as, kind: 'metric', label: getMetric(item.id, catalog).label, unit: getMetric(item.id, catalog).unit })),
    ],
    rows,
    suppressedCells: all.reduce((sum, row) => sum + Object.values(row.suppressed).filter(Boolean).length, 0),
    secondarySuppressedCells: all.reduce((sum, row) => sum + Object.keys(row.secondary || {}).length, 0),
    conditions,
    met: conditions.length > 0 && conditions.some((item) => item.met),
    minCell: MIN_CELL,
  }
}

export const formatCell = (value, unit) => (value === null || value === undefined ? 'hidden' : unit === 'percent' ? `${value}%` : String(value))
