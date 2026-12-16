import { PLAN_TERM_LIMITS } from '@highered/finance-operations'

/** The most dollars a checked balance may hold, and the most installments; they match what checkPlanRequest accepts. */
export const PLAN_CHECK_LIMITS = Object.freeze({ maxBalanceDollars: 1_000_000, maxInstallments: 24 })

const text = (value) => String(value ?? '').trim()

/**
 * Plain input errors for the two fields, found before a check is run. A field that is still empty is not an error
 * until the person asks for the check (`requireAll`). Returns codes the view turns into whole messages.
 */
export const planInputErrors = ({ balance, installments }, { requireAll = false } = {}) => {
  const errors = {}
  const b = text(balance), n = text(installments)
  if (b === '') { if (requireAll) errors.balance = 'missing' } else {
    const value = Number(b)
    if (!Number.isFinite(value) || value < 0) errors.balance = 'invalid'
    else if (value > PLAN_CHECK_LIMITS.maxBalanceDollars) errors.balance = 'high'
  }
  if (n === '') { if (requireAll) errors.installments = 'missing' } else {
    const value = Number(n)
    if (!Number.isInteger(value) || value < 0 || value > PLAN_CHECK_LIMITS.maxInstallments) errors.installments = 'range'
  }
  return errors
}

const amount = (raw) => {
  let value = String(raw)
  if (/^\d{1,3}(\.\d{3})+$/.test(value)) value = value.replace(/\./g, '')
  else value = value.replace(/,(?=\d{3}\b)/g, '').replace(',', '.')
  return value
}

/**
 * Reads a balance and a number of installments from a sentence such as "a 900 dollar balance in 3 installments"
 * (English or Spanish). It only suggests values for the two fields; nothing is checked or sent. Returns null when
 * neither is found.
 */
export const parsePlanSentence = (sentence) => {
  const source = text(sentence).slice(0, 300).toLowerCase()
  const money = /(?:\$|usd\s*)\s*(\d[\d.,]*)|(\d[\d.,]*)\s*(?:dollars?|d[oó]lares?|usd|\$)/.exec(source)
  const count = /(\d{1,2})\s*(?:installments?|payments?|months?|cuotas?|pagos?|meses|mensualidades)/.exec(source)
  const balance = money ? amount(money[1] ?? money[2]).replace(/[.,]+$/, '') : ''
  const installments = count ? count[1] : ''
  return balance || installments ? { balance, installments } : null
}

/**
 * The rules that decided a checked request (the codes of the failed ones, or "fits") and the nearest option the terms
 * allow. `check.terms` are the terms the check was run against. An option is offered only when the balance itself is
 * allowed and no plan is already in place; the number of installments is moved into the allowed range.
 */
export const planAdvice = (check) => {
  if (check.fits) return { rules: ['fits'], option: null }
  const terms = check.terms
  const balanceAllowed = check.balanceCents > 0 && check.balanceCents >= terms.minBalanceCents
  let option = null
  if (balanceAllowed && !check.reasons.includes('plan-in-place')) {
    const wanted = Number.isInteger(check.requested) ? check.requested : terms.maxInstallments
    const count = Math.min(Math.max(wanted, PLAN_TERM_LIMITS.maxInstallments.min), terms.maxInstallments)
    option = { installments: count, eachCents: Math.ceil(check.balanceCents / count) }
  }
  return { rules: check.reasons, option }
}
