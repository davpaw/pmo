import { DEFAULT_PLAN_TERMS, PLAN_TERM_LIMITS } from '@highered/finance-operations'
import { SMALL_COUNT } from '@highered/aid-eligibility'

/** The balances, in cents, where a band of accounts starts. The last band has no upper end. */
export const BAND_EDGES_CENTS = Object.freeze([0, 10000, 25000, 50000, 100000, 200000, 500000])

export const toNumber = (raw) => { const text = String(raw ?? '').trim(); return text === '' ? Number.NaN : Number(text) }

/** What the person typed, as terms. Anything that is not a number stays NaN so the limits refuse it. */
export const termsFromFields = ({ maxInstallments, minBalance }) => {
  const dollars = toNumber(minBalance)
  return { maxInstallments: toNumber(maxInstallments), minBalanceCents: Number.isFinite(dollars) ? Math.round(dollars * 100) : Number.NaN }
}

export const fieldsFromTerms = (terms) => ({ maxInstallments: String(terms.maxInstallments), minBalance: String(terms.minBalanceCents / 100) })

const shown = (value, scale = 1) => (Number.isFinite(value) ? String(value / scale) : '')
/** The typed values to put back in the fields, without turning a blank or a non-number into the text NaN. */
export const fieldsFromTyped = (typed) => ({ maxInstallments: shown(typed.maxInstallments), minBalance: shown(typed.minBalanceCents, 100) })

/** Why terms cannot be saved, as codes the screen words in the person's language. The limits come from finance-operations. */
export const planTermIssues = (terms) => {
  const { maxInstallments: count, minBalanceCents: floor } = PLAN_TERM_LIMITS
  const issues = []
  if (!Number.isInteger(terms.maxInstallments) || terms.maxInstallments < count.min || terms.maxInstallments > count.max) issues.push('installments')
  if (!Number.isFinite(terms.minBalanceCents) || terms.minBalanceCents < floor.min) issues.push('balance-invalid')
  else if (terms.minBalanceCents > floor.max) issues.push('balance-over')
  return issues
}

export { SMALL_COUNT, DEFAULT_PLAN_TERMS }

/**
 * Accounts that owe and have no plan, grouped by balance, from the modeled counts the finance service already gives
 * (how many a smallest balance would offer a plan to). Counts only: no account is named.
 */
export const balanceBands = (finance) => {
  const atLeast = BAND_EDGES_CENTS.map((edge) => finance.termsImpact(DEFAULT_PLAN_TERMS, { maxInstallments: PLAN_TERM_LIMITS.maxInstallments.min, minBalanceCents: edge }).after)
  return BAND_EDGES_CENTS.map((from, index) => ({ fromCents: from, toCents: BAND_EDGES_CENTS[index + 1] ?? null, accounts: atLeast[index] - (atLeast[index + 1] ?? 0) }))
}

/** The band a smallest balance starts in. */
export const bandOf = (bands, floorCents) => bands.findIndex((band) => floorCents >= band.fromCents && (band.toCents === null || floorCents < band.toCents))
