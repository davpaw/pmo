import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'

export const WORKSPACE_ID = 'reports'

export const createReportsService = (dataset = defaultDataset()) => {
  const base = createServiceFacade(WORKSPACE_ID, dataset)
  const { termSummaries } = base.tables
  return Object.freeze({
    ...base,
    /** Headcount per term. Past terms are modeled history, not observed counts; `basis` says which. */
    enrollmentTrend: () => termSummaries.map((row) => ({ ...row })),
    /** Term-over-term change in headcount. */
    headcountChange: () => termSummaries.slice(1).map((row, index) => ({ term: row.term, change: row.headcount - termSummaries[index].headcount })),
    freshness: () => ({ asOf: base.asOf, dataset: base.dataset }),
  })
}
