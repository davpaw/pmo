import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'
import { REPORT_CATALOG, catalogForDesigner } from './catalog.js'
import { designReport } from './designer.js'
import { normalizeDefinition } from './definition.js'
import { runReport } from './engine.js'
import { createReportRunner } from './runner.js'

export * from './catalog.js'
export * from './definition.js'
export * from './designer.js'
export * from './engine.js'
export * from './library.js'
export * from './metric-governance.js'
export * from './runner.js'
export * from './schedule.js'
export * from './seal.js'

export const WORKSPACE_ID = 'reports'

/** Ready-made reports for the dashboards people ask for by name. They are definitions like any other. */
export const DASHBOARDS = Object.freeze({
  enrollment: { title: 'Enrollment dashboard', metrics: ['enrollment.headcount'], dimensions: ['term'], visual: 'line' },
  housing: { title: 'Housing occupancy dashboard', metrics: ['housing.occupancy', 'housing.open_beds'], dimensions: ['building'], visual: 'table' },
  operations: { title: 'Operations dashboard', metrics: ['operations.open_exceptions'], dimensions: ['exception_type'], visual: 'bar' },
})

export const createReportsService = (dataset = defaultDataset(), { catalog = () => REPORT_CATALOG } = {}) => {
  const base = createServiceFacade(WORKSPACE_ID, dataset)
  const { termSummaries } = base.tables
  const now = () => dataset.meta.asOf
  return Object.freeze({
    ...base,
    /** Headcount per term. Past terms are modeled history, not observed counts;
 `basis` says which. */
    enrollmentTrend: () => termSummaries.map((row) => ({ ...row })),
    /** Term-over-term change in headcount. */
    headcountChange: () => termSummaries.slice(1).map((row, index) => ({ term: row.term, change: row.headcount - termSummaries[index].headcount })),
    freshness: () => ({ asOf: base.asOf, dataset: base.dataset }),
    /** The metrics a report can be built from: names, units and splits only. */
    catalog: () => catalogForDesigner(catalog()),
    /** Draft a report definition from a sentence; `propose` is the AIRouter call, if any. */
    design: (question, options = {}) => designReport({ question, ...options }),
    /** Run a saved definition against the dataset. */
    run: (definition, options = {}) => runReport(definition, { dataset, now: options.now || now(), previous: options.previous || null, baselines: options.baselines || {}, catalog: catalog() }),
    /** The agent side: a runner over a library, against this dataset. */
    runner: (library, deliver = null, persist = null) => createReportRunner({ library, dataset, deliver, persist, catalog }),
    /** A named dashboard, run now. */
    dashboard: (name) => {
      const found = DASHBOARDS[name]
      return found ? runReport(normalizeDefinition(found), { dataset, now: now() }) : null
    },
  })
}

/** Read handlers: an ad hoc metric or a named dashboard, counts only, small groups hidden. */
export const createReportsReadHandlers = (service = createReportsService()) => Object.freeze({
  'highered.reports.metric': ({ query }) => {
    const metric = String(query?.metric || '')
    const by = query?.by ? [String(query.by)] : []
    const definition = normalizeDefinition({ title: metric, metrics: [metric], dimensions: by })
    const result = service.run(definition)
    return result.ok ? { found: true, ...result } : { found: false, message: result.errors.join(' ') }
  },
  'highered.reports.dashboard': ({ query }) => {
    const result = service.dashboard(String(query?.name || 'enrollment'))
    return result ? { found: true, ...result } : { found: false, message: `No dashboard named ${query?.name}. Try ${Object.keys(DASHBOARDS).join(', ')}.` }
  },
})

export const reportsPackage = Object.freeze({
  name: '@highered/reports',
  scope: 'institution',
  title: 'Reports',
  summary: 'aggregate enrollment trend and data freshness with no names or ids.',
  policies: ['Read-only over the synthetic dataset; projections omit what a role is not entitled to see.'],
})

export default reportsPackage

export * from './published.js'

export { createReportDelivery } from './delivery.js'

export { createReportActionRecords, createReportActionHandlers, REPORT_ACTION_WORK_UNITS } from './actions.js'
