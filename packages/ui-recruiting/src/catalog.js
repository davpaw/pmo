import { cohortBuilder } from './data.js'

/** The lists of values the recruiting service holds, so a filter is chosen from what exists and never typed as a comma list. */
export const LIST_FILTERS = Object.freeze(['excludeTerritory', 'majorAny'])
export const RECRUITING_FIELDS = Object.freeze(['id', 'territory', 'source', 'intendedMajor', 'stage'])
export const REPORT_FIELDS = Object.freeze(['term', 'headcount', 'modeled', 'basis'])
const uniqueSorted = (items) => [...new Set(items.map((item) => String(item ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b))

export const lookupCatalog = () => {
  const service = cohortBuilder()
  const prospects = Array.isArray(service?.tables?.prospects) ? service.tables.prospects : []
  const candidates = Array.isArray(service?.tables?.candidates) ? service.tables.candidates : []
  return {
    territory: uniqueSorted(prospects.map((row) => row.territory)),
    excludeTerritory: uniqueSorted(prospects.map((row) => row.territory)),
    majorAny: uniqueSorted(prospects.map((row) => row.intendedMajor)),
    source: uniqueSorted([...prospects.map((row) => row.source), ...candidates.map((row) => row.source)]),
    track: uniqueSorted(candidates.map((row) => row.track)),
    roleFamily: uniqueSorted(candidates.map((row) => row.roleFamily)),
  }
}
