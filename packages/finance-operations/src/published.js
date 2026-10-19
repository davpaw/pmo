import { defaultDataset } from '@highered/synthetic-data'
import { createFinanceReadHandlers, createFinanceService } from './service.js'

/**
 * Published charges and payments, read by the finance service.
 *
 * The account is the published ledger: `amount` is in currency units (cents allowed) and is read as that
 * many cents, a charge adds to the balance and every other kind takes away from it. Payment plans and aid
 * verifications are not part of the load, so none are shown for published students, and a student who is
 * on a plan elsewhere can still be shown as eligible for one here.
 */
export const financeTablesFromPublished = (source) => {
  const rows = source.datasetRows('charges')
  if (!rows.length) return null
  const accountLedger = rows.map((row) => ({
    id: String(row.ledger_id), studentId: String(row.student_id), term: String(row.term_code), kind: String(row.kind).toLowerCase(),
    category: row.category ? String(row.category) : 'other', description: row.description ? String(row.description) : String(row.category || row.kind),
    amountCents: Math.round(Number(row.amount) * 100), postedAt: `${row.posted_date}T00:00:00.000Z`,
  }))
  const students = source.datasetRows('students').map((row) => ({
    id: String(row.student_id), name: { first: row.first_name, last: row.last_name, preferred: row.first_name },
    email: row.email, status: String(row.status).toLowerCase(), directoryOptOut: true,
  }))
  return { accountLedger, paymentPlans: [], aidVerifications: [], students }
}

export const FINANCE_PUBLISHED_ENTITIES = Object.freeze(['charges', 'students'])

let baseDataset
const demonstrationDataset = () => (baseDataset ||= defaultDataset())

export const createFinanceReadHandlersFromPublished = (source) => {
  const base = demonstrationDataset()
  const tables = source ? financeTablesFromPublished(source) : null
  return createFinanceReadHandlers(createFinanceService(tables ? { ...base, tables: { ...base.tables, ...tables } } : base))
}
