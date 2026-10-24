import { defaultDataset } from '@highered/synthetic-data'
import { DASHBOARDS, createReportsReadHandlers, createReportsService } from './index.js'
import { REPORT_METRICS, getMetric } from './catalog.js'

/**
 * Reports over what a college published.
 *
 * A report is only as real as its tables. Reports owns one table itself, the headcount per term, which it derives
 * from the published terms and enrollments; every other table is composed by the caller from the owning packages'
 * published readers and handed in as `tables`. A metric whose tables were not published is answered as "not loaded"
 * and never as zero, because a zero would read as a fact about the college. With `demonstration` on, a table nothing
 * was published for falls back to the demonstration data, as the other readers do.
 */
export const REPORTS_PUBLISHED_ENTITIES = Object.freeze(['terms', 'enrollments'])

/** Headcount per published term: students with at least one enrolled seat. Terms nobody enrolled in are left out. */
export const termSummariesFromPublished = (source) => {
  const students = new Map()
  for (const row of source.datasetRows('enrollments')) {
    if (String(row.status).toLowerCase() !== 'enrolled') continue
    const term = String(row.term_code)
    if (!students.has(term)) students.set(term, new Set())
    students.get(term).add(String(row.student_id))
  }
  return source.datasetRows('terms')
    .filter((term) => students.has(String(term.term_code)))
    .sort((a, b) => String(a.start_date).localeCompare(String(b.start_date)))
    .map((term) => ({ term: String(term.term_code), headcount: students.get(String(term.term_code)).size, basis: 'current enrollments' }))
}

/** The tables a metric reads, found by running it over a table set that records what it touches. */
export const metricNeeds = (spec) => {
  const touched = new Set()
  const tables = new Proxy({}, { get: (_, name) => { touched.add(String(name)); return [] } })
  spec.from(tables)
  return [...touched]
}

/** The tables available: those handed in, plus the term summaries derived here. Empty tables count as not published. */
export const reportTablesFromPublished = (source, composed = {}) => {
  const tables = {}
  for (const [name, rows] of Object.entries(composed || {})) if (Array.isArray(rows) && rows.length) tables[name] = rows
  const summaries = source ? termSummariesFromPublished(source) : []
  if (summaries.length) tables.termSummaries = summaries
  return tables
}

const notLoaded = (missing) => ({ found: false, notLoaded: true, message: `These records are not loaded yet: ${missing.join(', ')}.` })

const missingFor = (metricIds, tables) => {
  const missing = new Set()
  for (const id of metricIds) {
    const spec = getMetric(id)
    if (spec) for (const need of metricNeeds(spec)) if (!tables[need]) missing.add(need)
  }
  return [...missing]
}

let baseDataset
const demonstrationDataset = () => (baseDataset ||= defaultDataset())

/** Read handlers over what was published (and composed), the demonstration data, or "not loaded" for what is absent. */
export const createReportsReadHandlersFromPublished = (source, { tables: composed = {}, now = () => new Date().toISOString(), demonstration = true } = {}) => {
  const available = reportTablesFromPublished(source, composed)
  const any = Object.keys(available).length > 0
  if (!any && demonstration) return createReportsReadHandlers()
  const base = demonstrationDataset()
  // The service needs every table to exist; with demonstration off the gate below keeps a report from reading the filler.
  const dataset = { ...base, meta: { ...base.meta, asOf: now(), ...(demonstration ? {} : { id: 'published-by-the-college' }) }, tables: { ...base.tables, ...available } }
  const service = createReportsService(dataset)
  const live = createReportsReadHandlers(service)
  const gate = (ids) => (demonstration ? [] : missingFor(ids, available))
  return Object.freeze({
    'highered.reports.metric': (input = {}) => {
      const missing = gate([String(input.query?.metric || '')])
      return missing.length ? notLoaded(missing) : live['highered.reports.metric'](input)
    },
    'highered.reports.dashboard': (input = {}) => {
      const name = String(input.query?.name || 'enrollment')
      const missing = DASHBOARDS[name] ? gate(DASHBOARDS[name].metrics) : []
      return missing.length ? notLoaded(missing) : live['highered.reports.dashboard'](input)
    },
  })
}

export const REPORT_METRIC_IDS = Object.freeze(REPORT_METRICS.map((item) => item.id))
