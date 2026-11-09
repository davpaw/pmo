import { DEFAULT_CURRENCY, parseMoney } from '../../../src/contracts/vocabularies.js'

/**
 * Published amounts are read as exact minor units through the vocabulary and unit registry (step 3.9.2); there is no
 * floating-point conversion here. The currency is USD: the platform has no per-institution currency setting yet, and a
 * college that needs another adds it through setup, not here. A value that cannot be converted exactly (too many
 * decimals, an exponent, an ambiguous separator, a number that only looks like an amount such as 0.1 + 0.2, or a sign
 * the entity does not allow) is not rounded: it comes back as a refusal with a reason code, and the reader keeps the
 * row out and counts it.
 *
 * `blank` says what an empty cell means: 'reject' for a required amount, 'zero' for an optional one.
 */
export const MONEY_CURRENCY = DEFAULT_CURRENCY

const isBlank = (value) => value === undefined || value === null || (typeof value === 'string' && value.trim() === '')

/** @returns {{ ok: true, minor: number } | { ok: false, reason: string }} */
export const exactMinor = (value, { allowNegative = false, blank = 'reject' } = {}) => {
  if (isBlank(value)) return blank === 'zero' ? { ok: true, minor: 0 } : { ok: false, reason: 'empty' }
  const parsed = parseMoney(value, { currency: MONEY_CURRENCY, allowNegative })
  return parsed.ok ? { ok: true, minor: parsed.minor } : { ok: false, reason: parsed.reason }
}

/** One counted exception: the entity, the 1-based row in the published dataset, the column and a reason code. Nothing else. */
export const moneyException = (entity, index, column, reason) => Object.freeze({ entity, row: index + 1, column, reason })

/** The list a load report shows: every exception, plus how many there are and how many per reason. */
export const moneyExceptionReport = (items) => {
  const byReason = {}
  for (const item of items) byReason[item.reason] = (byReason[item.reason] || 0) + 1
  return Object.freeze({ count: items.length, byReason: Object.freeze(byReason), items: Object.freeze([...items]) })
}
