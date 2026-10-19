import { defaultDataset } from '@highered/synthetic-data'
import { aidTablesFromPublished } from '../../student-aid/src/published.js'
import { transcriptsFromPublished } from '../../student-records/src/published.js'
import { createEligibilityReadHandlers, createEligibilityService } from './service.js'

/**
 * Published grades and awards, read by the aid eligibility service, so it agrees with the aid and records
 * reads. Standing comes from the published grades; a renewable award is one of the published awards. Aid
 * reviews are not part of the load, so none are shown. Once either grades or awards are published, the
 * demonstration data stops being used for the other too: a student with no published grades has no
 * coursework, not demonstration coursework.
 */
export const eligibilityTablesFromPublished = (source) => {
  const transcripts = transcriptsFromPublished(source)
  const aid = aidTablesFromPublished(source)
  if (!transcripts.length && !aid) return null
  const students = source.datasetRows('students').map((row) => ({ id: String(row.student_id), status: String(row.status).toLowerCase() }))
  return { transcripts, students, sapReviews: [], aidAwards: aid?.aidAwards || [] }
}

export const ELIGIBILITY_PUBLISHED_ENTITIES = Object.freeze(['grades', 'aid_awards', 'students', 'terms'])

let baseDataset
const demonstrationDataset = () => (baseDataset ||= defaultDataset())

export const createEligibilityReadHandlersFromPublished = (source) => {
  const base = demonstrationDataset()
  const tables = source ? eligibilityTablesFromPublished(source) : null
  return createEligibilityReadHandlers(createEligibilityService(tables ? { ...base, tables: { ...base.tables, ...tables } } : base))
}
