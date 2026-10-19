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
  return { value: suppressed ? null : value, suppressed }
}

const basisOf = (spec, rows) => {
  if (spec.basis !== 'mixed') return spec.basis
  const seen = new Set(rows.map((row) => row.basis))
  return seen.size === 1 ? [...seen][0] : 'mixed'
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
      const target = merged.get(group.key) || { key: group.key, dims: group.dims, values: {}, suppressed: {}, basis: {} }
      const measured = measureGroup(spec, group.rows)
      target.values[item.as] = measured.value
      target.suppressed[item.as] = measured.suppressed
      target.basis[item.as] = basisOf(spec, group.rows)
      merged.set(group.key, target)
    }
  }
  return [...merged.values()].map((row) => {
    for (const item of definition.metrics) {
      if (!(item.as in row.values)) { row.values[item.as] = null; row.suppressed[item.as] = false; row.basis[item.as] = getMetric(item.id, catalog).basis }
    }
    return row
  })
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

const evaluate = (condition, rows, previous) => {
  const matching = []
  let comparable = 0
  for (const row of rows) {
    const now = row.values[condition.metric]
    if (now === null || now === undefined) continue
    let measured = now
    if (condition.test === 'change') {
      const earlier = previous?.rows.find((item) => item.key === row.key)?.values[condition.metric]
      if (earlier === null || earlier === undefined) continue
      measured = round(now - earlier)
    }
    comparable += 1
    const threshold = condition.op === 'ne' && condition.test === 'change' ? 0 : condition.threshold
    if (COMPARE[condition.op](measured, threshold)) matching.push({ key: row.key, value: measured })
  }
  const met = condition.scope === 'all' ? comparable > 0 && matching.length === comparable : matching.length > 0
  const reason = comparable === 0 ? (condition.test === 'change' ? 'nothing earlier to compare with yet' : 'no row has a visible value') : ''
  return { id: condition.id, metric: condition.metric, test: condition.test, met, matching, checked: comparable, reason }
}

/**
 * Run a definition against a dataset. `previous` is the last result for the
 * same definition, used for "change since last run" and change conditions.
 * `now` is passed in, never read, so runs are reproducible.
 */
export const runReport = (definition, { dataset, now, previous = null, catalog = REPORT_CATALOG }) => {
  const errors = validateDefinition(definition, { catalog })
  if (errors.length) return { ok: false, errors }
  const asOf = dataset.meta.asOf
  const ageHours = Math.max(0, Math.round(((new Date(now).getTime() - new Date(asOf).getTime()) / 3600000) * 10) / 10)
  const stale = ageHours > definition.freshness.maxAgeHours
  const all = tableRows(definition, dataset, catalog)
  const rows = sortRows(all, definition).map((row) => ({ ...row, change: definition.compare === 'previous_run' ? changeOf(row, previous) : null }))
  const conditions = (definition.watch?.conditions || []).map((condition) => evaluate(condition, all, previous))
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
    conditions,
    met: conditions.length > 0 && conditions.some((item) => item.met),
    minCell: MIN_CELL,
  }
}

export const formatCell = (value, unit) => (value === null || value === undefined ? 'hidden' : unit === 'percent' ? `${value}%` : String(value))
