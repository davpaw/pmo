import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'

export const FINANCES_WORKSPACE_ID = 'finances'

/**
 * Payment-plan terms the student accounts office controls. A student can be
 * offered a plan only when the balance is at least `minBalanceCents`, and the
 * balance is split into at most `maxInstallments` equal parts.
 */
export const DEFAULT_PLAN_TERMS = Object.freeze({ maxInstallments: 4, minBalanceCents: 50000 })

/** The widest the terms may be set. A change outside these limits is refused. */
export const PLAN_TERM_LIMITS = Object.freeze({
  maxInstallments: Object.freeze({ min: 2, max: 10 }),
  minBalanceCents: Object.freeze({ min: 0, max: 500000 }),
})

export const validatePlanTerms = (terms = {}) => {
  const errors = []
  const { maxInstallments: count, minBalanceCents: floor } = PLAN_TERM_LIMITS
  if (!Number.isInteger(terms.maxInstallments) || terms.maxInstallments < count.min || terms.maxInstallments > count.max) {
    errors.push(`Installments must be a whole number from ${count.min} to ${count.max}.`)
  }
  if (!Number.isInteger(terms.minBalanceCents) || terms.minBalanceCents < floor.min || terms.minBalanceCents > floor.max) {
    errors.push(`The smallest balance offered a plan must be from ${floor.min} to ${floor.max} cents.`)
  }
  return errors
}

/** Apply a change to the terms; nothing changes unless every value is valid. */
export const applyPlanTermsChange = (terms, patch = {}) => {
  const next = { ...terms, ...patch }
  const errors = validatePlanTerms(next)
  return errors.length ? { ok: false, terms, errors } : { ok: true, terms: Object.freeze(next), errors: [] }
}

const signed = (row) => (row.kind === 'charge' ? row.amountCents : -row.amountCents)

/** What a plan would look like for a balance under the terms, or null when none is offered. */
export const planOffer = (balanceCents, terms = DEFAULT_PLAN_TERMS) => {
  if (!Number.isFinite(balanceCents) || balanceCents <= 0 || balanceCents < terms.minBalanceCents) return null
  const installments = terms.maxInstallments
  return { installments, installmentCents: Math.ceil(balanceCents / installments), totalCents: balanceCents }
}

export const createFinanceService = (dataset = defaultDataset()) => {
  const base = createServiceFacade(FINANCES_WORKSPACE_ID, dataset)
  const { accountLedger, paymentPlans, aidVerifications, students } = base.tables
  const known = (id) => students.some((student) => student.id === id)
  const ledgerFor = (studentId) => accountLedger.filter((row) => row.studentId === studentId)
  const balanceCents = (studentId) => ledgerFor(studentId).reduce((total, row) => total + signed(row), 0)

  const balances = () => {
    const map = new Map()
    for (const row of accountLedger) map.set(row.studentId, (map.get(row.studentId) || 0) + signed(row))
    return map
  }

  return Object.freeze({
    ...base,
    balanceCents,
    /** One student's account: charges, credits, balance and any plan. */
    account: (studentId) => {
      if (!known(studentId)) return null
      const rows = ledgerFor(studentId)
      const plan = paymentPlans.find((item) => item.studentId === studentId) || null
      return {
        studentId,
        balanceCents: balanceCents(studentId),
        charges: rows.filter((row) => row.kind === 'charge').map((row) => ({ id: row.id, term: row.term, category: row.category, description: row.description, amountCents: row.amountCents, postedAt: row.postedAt })),
        credits: rows.filter((row) => row.kind !== 'charge').map((row) => ({ id: row.id, kind: row.kind, description: row.description, amountCents: row.amountCents, postedAt: row.postedAt })),
        plan: plan && { installments: plan.installments, paid: plan.paid, installmentCents: plan.installmentCents, nextDueAt: plan.nextDueAt },
        verificationPending: aidVerifications.some((item) => item.studentId === studentId && item.status === 'pending'),
      }
    },
    /** Explain one charge by its ledger id for the student it belongs to. */
    explainCharge: (studentId, ledgerId) => {
      const row = ledgerFor(studentId).find((item) => item.id === ledgerId && item.kind === 'charge')
      return row ? { id: row.id, category: row.category, description: row.description, amountCents: row.amountCents, term: row.term, postedAt: row.postedAt } : null
    },
    /** The plan a student could be offered today under the given terms. */
    offerFor: (studentId, terms = DEFAULT_PLAN_TERMS) => (known(studentId) ? planOffer(balanceCents(studentId), terms) : null),
    /** Counts only: how many accounts owe, the total, and how many could be offered a plan. */
    receivables: (terms = DEFAULT_PLAN_TERMS) => {
      const owing = [...balances().entries()].filter(([, amount]) => amount > 0)
      const planned = new Set(paymentPlans.map((item) => item.studentId))
      return {
        accountsOwing: owing.length,
        outstandingCents: owing.reduce((total, [, amount]) => total + amount, 0),
        activePlans: paymentPlans.length,
        eligibleForPlan: owing.filter(([id, amount]) => !planned.has(id) && planOffer(amount, terms)).length,
        belowMinimum: owing.filter(([id, amount]) => !planned.has(id) && !planOffer(amount, terms)).length,
        verificationPending: aidVerifications.filter((item) => item.status === 'pending').length,
      }
    },
    /** How the terms would move the count of accounts that can be offered a plan. */
    termsImpact: (current, proposed) => {
      const planned = new Set(paymentPlans.map((item) => item.studentId))
      const owing = [...balances().entries()].filter(([id, amount]) => amount > 0 && !planned.has(id))
      const before = owing.filter(([, amount]) => planOffer(amount, current)).length
      const after = owing.filter(([, amount]) => planOffer(amount, proposed)).length
      return { before, after, change: after - before, basis: 'modeled', accountsConsidered: owing.length }
    },
  })
}

/** Read handlers for the platform API; the platform resolves `subject` to the person asked about. */
export const createFinanceReadHandlers = (service = createFinanceService()) => Object.freeze({
  'highered.finances.account-balance': ({ subject }) => {
    const account = service.account(subject)
    if (!account) return { found: false, message: 'No student account is on file for this person.' }
    return { found: true, ...account, offer: service.offerFor(subject) }
  },
})
