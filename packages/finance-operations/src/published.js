import { defaultDataset } from '@highered/synthetic-data'
import { createFinanceReadHandlers, createFinanceService } from './service.js'
import { exactMinor, moneyException, moneyExceptionReport } from './exact-money.js'

/**
 * Published charges and payments, read by the finance service.
 *
 * The account is the published ledger: `amount` is in currency units (cents allowed) and is read as that
 * many cents, a charge adds to the balance and every other kind takes away from it. Payment plans, refunds and aid
 * verifications are the college's own when it published them. With no payment plans published none are shown, and a
 * student who is on a plan elsewhere can still be shown as eligible for one here; with no refunds published the refund
 * answer says refunds are not recorded rather than that there are none.
 *
 * Amounts are converted to cents exactly (step 3.9.7), never by floating point. A row whose amount cannot be converted
 * exactly is kept out of what the service reads and is counted by `financeMoneyExceptions`, which a load report shows.
 * Charges, refunds and plan instalments are never negative (the templates say so); a blank instalment means none.
 */
const startOfDay = (date) => `${date}T00:00:00.000Z`
const ENDED_PLAN = new Set(['completed', 'cancelled', 'closed', 'paid-off'])

/** Each published plan row with its instalment amount converted exactly (blank is none), in the dataset's own order. */
const convertedPlans = (source) => source.datasetRows('payment_plans').map((row, index) => ({ row, index, money: exactMinor(row.installment_amount, { blank: 'zero' }) }))

/**
 * Every published amount these readers could not convert exactly, for a load report: the entity, the row number in the
 * published dataset, the column and a reason code (no names, ids or values), with the total and the count by reason.
 */
export const financeMoneyExceptions = (source) => {
  const items = []
  source.datasetRows('charges').forEach((row, index) => { const money = exactMinor(row.amount); if (!money.ok) items.push(moneyException('charges', index, 'amount', money.reason)) })
  for (const { index, money } of convertedPlans(source)) if (!money.ok) items.push(moneyException('payment_plans', index, 'installment_amount', money.reason))
  source.datasetRows('refunds').forEach((row, index) => { const money = exactMinor(row.amount); if (!money.ok) items.push(moneyException('refunds', index, 'amount', money.reason)) })
  return moneyExceptionReport(items)
}

/** One current plan for each student: ended plans are left out, and with several the term that started last wins. */
export const paymentPlansFromPublished = (source) => {
  const latest = new Map()
  // Term codes do not sort in time order (S26 is before F26), so "latest" comes from the published terms' start dates.
  const started = new Map(source.datasetRows('terms').map((term) => [String(term.term_code), String(term.start_date)]))
  const when = (row) => started.get(String(row.term_code)) ?? ''
  const rows = convertedPlans(source).filter(({ row, money }) => money.ok && !ENDED_PLAN.has(String(row.status).toLowerCase())).map(({ row, money }) => ({ ...row, installmentMinor: money.minor }))
    .sort((a, b) => when(b).localeCompare(when(a)) || String(b.term_code).localeCompare(String(a.term_code)))
  for (const row of rows) if (!latest.has(String(row.student_id))) latest.set(String(row.student_id), row)
  return [...latest.values()].map((row) => ({
    studentId: String(row.student_id), installments: Number(row.installments) || 0, paid: Number(row.paid_installments) || 0,
    installmentCents: row.installmentMinor, nextDueAt: row.next_due_date ? startOfDay(row.next_due_date) : null,
  }))
}

/** Refunds from what a customer published, or undefined when none were (so the answer says they are not recorded). */
export const refundsFromPublished = (source) => {
  const rows = source.datasetRows('refunds')
  if (!rows.length) return undefined
  return rows.map((row) => ({ row, money: exactMinor(row.amount) })).filter(({ money }) => money.ok).map(({ row, money }) => ({
    id: String(row.refund_id), studentId: String(row.student_id), amountCents: money.minor, status: String(row.status).toLowerCase(),
    method: row.method ? String(row.method).toLowerCase() : null, requestedAt: startOfDay(row.requested_date),
    expectedBy: row.expected_date ? String(row.expected_date) : null, sentAt: row.sent_date ? startOfDay(row.sent_date) : null,
  }))
}

export const aidVerificationsFromPublished = (source) => source.datasetRows('aid_verifications').map((row) => ({
  studentId: String(row.student_id), aidYear: String(row.aid_year), status: String(row.status).toLowerCase(),
  documents: String(row.documents ?? '').split(';').map((item) => item.trim()).filter(Boolean), requestedAt: row.requested_date ? startOfDay(row.requested_date) : null,
}))

export const financeTablesFromPublished = (source) => {
  const rows = source.datasetRows('charges')
  if (!rows.length) return null
  const accountLedger = rows.map((row) => ({ row, money: exactMinor(row.amount) })).filter(({ money }) => money.ok).map(({ row, money }) => ({
    id: String(row.ledger_id), studentId: String(row.student_id), term: String(row.term_code), kind: String(row.kind).toLowerCase(),
    category: row.category ? String(row.category) : 'other', description: row.description ? String(row.description) : String(row.category || row.kind),
    amountCents: money.minor, postedAt: `${row.posted_date}T00:00:00.000Z`,
  }))
  const students = source.datasetRows('students').map((row) => ({
    id: String(row.student_id), name: { first: row.first_name, last: row.last_name, preferred: row.first_name },
    email: row.email, status: String(row.status).toLowerCase(), directoryOptOut: true,
  }))
  const refunds = refundsFromPublished(source)
  return { accountLedger, paymentPlans: paymentPlansFromPublished(source), aidVerifications: aidVerificationsFromPublished(source), students, ...(refunds ? { refunds } : {}) }
}

export const FINANCE_PUBLISHED_ENTITIES = Object.freeze(['charges', 'students', 'payment_plans', 'refunds', 'aid_verifications'])

let baseDataset
const demonstrationDataset = () => (baseDataset ||= defaultDataset())

export const createFinanceReadHandlersFromPublished = (source) => {
  const base = demonstrationDataset()
  const tables = source ? financeTablesFromPublished(source) : null
  return createFinanceReadHandlers(createFinanceService(tables ? { ...base, tables: { ...base.tables, ...tables } } : base))
}
