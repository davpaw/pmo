import { defaultDataset } from '@highered/synthetic-data'
import { createStudentAidReadHandlers, createStudentAidService } from './service.js'
import { exactMinor, moneyException, moneyExceptionReport } from './exact-money.js'

/**
 * Published aid awards, read by the student aid service.
 *
 * The tables a customer has published (through any source with `datasetRows(entity)`) replace the
 * demonstration ones. Nothing is invented to fill a gap: an award's amount is the published amount in
 * whole currency units (dollars), its aid year comes from its term's start date, and a status the portal
 * does not know is carried as `unknown` and shown as such rather than guessed. Verification requests are
 * the college's own (`aid_verifications`); none are shown for a student the college published none for.
 * Finance reads the same entity for its verification flag, with the same mapping.
 *
 * An award amount is converted to cents exactly (step 3.9.7), never by floating point. The aid award template sets no
 * minimum, so a negative amount (a reversal) still loads as before. An amount that cannot be converted exactly, or is
 * blank, keeps its row out of the aid tables and is counted by `aidMoneyExceptions`, which a load report shows. An
 * award's id comes from its place in the published rows, so leaving a row out never renumbers the others.
 */

const STATUS_ALIASES = Object.freeze({
  offered: 'offered', pending: 'offered', accepted: 'accepted', disbursed: 'disbursed', paid: 'disbursed', declined: 'declined',
})

/** July to June, the usual aid year: a term starting in October 2026 is in 2026-27. */
export const aidYearOf = (startDate) => {
  const date = new Date(`${startDate}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return 'unknown'
  const first = date.getUTCMonth() >= 6 ? date.getUTCFullYear() : date.getUTCFullYear() - 1
  return `${first}-${String(first + 1).slice(-2)}`
}

/** What kind of aid an award is, from its name; the portal groups and renews aid by kind. */
export const awardKindOf = (name) => {
  const text = String(name ?? '').toLowerCase()
  if (/loan/.test(text)) return 'Loan'
  if (/work[\s-]?study/.test(text)) return 'Work-Study'
  if (/scholar/.test(text)) return 'Scholarship'
  if (/grant|pell|seog/.test(text)) return 'Grant'
  return 'Other'
}

const awardMoney = (row) => exactMinor(row.amount, { allowNegative: true })

/** Every published award amount that could not be converted exactly: entity, row number, column and reason code only. */
export const aidMoneyExceptions = (source) => {
  const items = []
  source.datasetRows('aid_awards').forEach((row, index) => { const money = awardMoney(row); if (!money.ok) items.push(moneyException('aid_awards', index, 'amount', money.reason)) })
  return moneyExceptionReport(items)
}

export const aidVerificationsFromPublished = (source) => source.datasetRows('aid_verifications').map((row) => ({
  studentId: String(row.student_id), aidYear: String(row.aid_year), status: String(row.status).trim().toLowerCase(),
  documents: String(row.documents ?? '').split(';').map((item) => item.trim()).filter(Boolean),
  requestedAt: row.requested_date ? `${row.requested_date}T00:00:00.000Z` : null,
}))

/** The aid tables from what a customer published; null where neither awards nor verifications were. */
export const aidTablesFromPublished = (source) => {
  const awardRows = source.datasetRows('aid_awards')
  const aidVerifications = aidVerificationsFromPublished(source)
  if (!awardRows.length && !aidVerifications.length) return null
  const years = new Map(source.datasetRows('terms').map((term) => [String(term.term_code), aidYearOf(term.start_date)]))
  const aidAwards = awardRows.map((row, index) => ({ row, index, money: awardMoney(row) })).filter(({ money }) => money.ok).map(({ row, index, money }) => ({
    id: `AW-${String(index + 1).padStart(5, '0')}`,
    studentId: String(row.student_id),
    aidYear: years.get(String(row.term_code)) || 'unknown',
    type: awardKindOf(row.award_type),
    name: String(row.award_type),
    amountCents: money.minor,
    status: STATUS_ALIASES[String(row.status).trim().toLowerCase()] || 'unknown',
    disbursesOn: /^\d{4}-\d{2}-\d{2}/.test(String(row.disbursement_date ?? '')) ? String(row.disbursement_date).slice(0, 10) : null,
  }))
  const students = source.datasetRows('students').map((row) => ({
    id: String(row.student_id), name: { first: row.first_name, last: row.last_name, preferred: row.first_name },
    email: row.email, cohortYear: null, major: null, school: null, advisorId: null, residency: 'unknown',
    status: String(row.status).toLowerCase(), directoryOptOut: true, campus: null,
  }))
  return { aidAwards, aidVerifications, students }
}

export const AID_PUBLISHED_ENTITIES = Object.freeze(['aid_awards', 'aid_verifications', 'students', 'terms'])

let baseDataset
const demonstrationDataset = () => (baseDataset ||= defaultDataset())

const NOT_LOADED = Object.freeze({ found: false, notLoaded: true, message: 'Student aid records are not loaded yet.' })

/** Read handlers over what was published, over the demonstration data, or "not loaded" when demonstration is off. */
export const createStudentAidReadHandlersFromPublished = (source, { demonstration = true } = {}) => {
  const tables = source ? aidTablesFromPublished(source) : null
  if (!tables && !demonstration) return Object.freeze(Object.fromEntries(Object.keys(createStudentAidReadHandlers()).map((id) => [id, () => ({ ...NOT_LOADED })])))
  const base = demonstrationDataset()
  return createStudentAidReadHandlers(createStudentAidService(tables ? { ...base, tables: { ...base.tables, ...tables } } : base))
}
