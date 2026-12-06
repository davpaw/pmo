import { DEFAULT_CURRENCY, parseMoney } from '../../../src/contracts/vocabularies.js'

/**
 * The published rows the eligibility service needs, read inside this package so it does not import student modules.
 * They follow the same published-row mapping as the student records and student aid readers, limited to the fields
 * eligibility uses. A host may pass its own readers to `eligibilityTablesFromPublished` instead.
 */
export const STANDARD_GRADE_POINTS = Object.freeze({ A: 4, 'A-': 3.7, 'B+': 3.3, B: 3, 'B-': 2.7, 'C+': 2.3, C: 2, 'C-': 1.7, 'D+': 1.3, D: 1, 'D-': 0.7, F: 0 })

const pointsOf = (row, grade) => {
  if (row.points !== undefined && row.points !== null && row.points !== '') return Number(row.points)
  return grade === 'W' ? null : STANDARD_GRADE_POINTS[grade] ?? null
}

export const transcriptsFromPublished = (source) => source.datasetRows('grades').map((row) => {
  const grade = String(row.grade).trim().toUpperCase()
  return { studentId: String(row.student_id), term: String(row.term_code), courseId: String(row.course_code), credits: Number(row.credits), grade, points: pointsOf(row, grade) }
})

const STATUS_ALIASES = Object.freeze({ offered: 'offered', pending: 'offered', accepted: 'accepted', disbursed: 'disbursed', paid: 'disbursed', declined: 'declined' })

const aidYearOf = (startDate) => {
  const date = new Date(`${startDate}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return 'unknown'
  const first = date.getUTCMonth() >= 6 ? date.getUTCFullYear() : date.getUTCFullYear() - 1
  return `${first}-${String(first + 1).slice(-2)}`
}

const awardKindOf = (name) => {
  const text = String(name ?? '').toLowerCase()
  if (/loan/.test(text)) return 'Loan'
  if (/work[\s-]?study/.test(text)) return 'Work-Study'
  if (/scholar/.test(text)) return 'Scholarship'
  if (/grant|pell|seog/.test(text)) return 'Grant'
  return 'Other'
}

const amountReadable = (value) => {
  if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) return false
  return parseMoney(value, { currency: DEFAULT_CURRENCY, allowNegative: true }).ok
}

/** `{ aidAwards }` from published awards; null where neither awards nor verifications were published. An award whose amount is not exact is left out, as in the aid tables; ids come from the row's place. */
export const aidTablesFromPublished = (source) => {
  const awardRows = source.datasetRows('aid_awards')
  if (!awardRows.length && !source.datasetRows('aid_verifications').length) return null
  const years = new Map(source.datasetRows('terms').map((term) => [String(term.term_code), aidYearOf(term.start_date)]))
  const aidAwards = awardRows.map((row, index) => ({ row, index })).filter(({ row }) => amountReadable(row.amount)).map(({ row, index }) => ({
    id: `AW-${String(index + 1).padStart(5, '0')}`,
    studentId: String(row.student_id),
    aidYear: years.get(String(row.term_code)) || 'unknown',
    type: awardKindOf(row.award_type),
    name: String(row.award_type),
    status: STATUS_ALIASES[String(row.status).trim().toLowerCase()] || 'unknown',
  }))
  return { aidAwards }
}
