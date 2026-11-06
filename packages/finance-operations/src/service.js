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

const DAY = 86400000
const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10)

/** Days between the installments of a plan a student asks for. */
export const INSTALLMENT_INTERVAL_DAYS = 30

/**
 * Whether a plan a student asked for fits the terms, and the dates and amounts if it does. The decision itself
 * stays with student accounts through the platform; this puts the balance and the terms in front of them, and
 * says in codes why a request does not fit. The last installment takes the cents left over.
 */
export const evaluatePlanRequest = ({ balanceCents, hasPlan = false, installments, terms = DEFAULT_PLAN_TERMS, asOf }) => {
  const reasons = []
  const requested = installments ?? terms.maxInstallments
  if (hasPlan) reasons.push('plan-in-place')
  if (!Number.isFinite(balanceCents) || balanceCents <= 0) reasons.push('no-balance')
  else if (balanceCents < terms.minBalanceCents) reasons.push('below-minimum')
  if (!Number.isInteger(requested) || requested < 2) reasons.push('too-few-installments')
  else if (requested > terms.maxInstallments) reasons.push('too-many-installments')
  if (reasons.length) return { fits: false, reasons, requested: Number.isInteger(requested) ? requested : null, schedule: [] }
  const each = Math.floor(balanceCents / requested)
  const start = Date.parse(asOf)
  const schedule = Array.from({ length: requested }, (_, index) => ({
    number: index + 1,
    dueOn: Number.isNaN(start) ? null : isoDay(start + (index + 1) * INSTALLMENT_INTERVAL_DAYS * DAY),
    amountCents: index === requested - 1 ? balanceCents - each * (requested - 1) : each,
  }))
  return { fits: true, reasons: [], requested, totalCents: balanceCents, schedule }
}

/** What the ledger and the other records say that does not agree. */
export const RECONCILIATION_KINDS = Object.freeze(['aid-disbursed-not-posted', 'aid-posted-without-award', 'aid-posted-above-award', 'plan-payments-differ', 'credit-balance'])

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

  /** Every exception between the ledger, the awards and the plans, one row each. */
  const reconcile = () => {
    const awards = Array.isArray(base.tables.aidAwards) ? base.tables.aidAwards : null
    const rows = []
    const withAccount = new Set(accountLedger.map((row) => row.studentId))
    const sum = (list) => list.reduce((total, row) => total + row.amountCents, 0)
    for (const studentId of withAccount) {
      const ledger = ledgerFor(studentId)
      if (awards) {
        const posted = sum(ledger.filter((row) => row.kind === 'aid'))
        const disbursed = sum(awards.filter((award) => award.studentId === studentId && award.status === 'disbursed'))
        if (disbursed > 0 && posted === 0) rows.push({ studentId, kind: 'aid-disbursed-not-posted', differenceCents: disbursed })
        else if (posted > 0 && disbursed === 0) rows.push({ studentId, kind: 'aid-posted-without-award', differenceCents: posted })
        else if (posted > disbursed) rows.push({ studentId, kind: 'aid-posted-above-award', differenceCents: posted - disbursed })
      }
      const plan = paymentPlans.find((item) => item.studentId === studentId)
      if (plan) {
        const paid = sum(ledger.filter((row) => row.category === 'payment-plan'))
        const expected = plan.paid * plan.installmentCents
        if (paid !== expected) rows.push({ studentId, kind: 'plan-payments-differ', differenceCents: paid - expected })
      }
      if (balanceCents(studentId) < 0) rows.push({ studentId, kind: 'credit-balance', differenceCents: -balanceCents(studentId) })
    }
    return { rows, accounts: withAccount.size, awardsKnown: awards !== null }
  }

  return Object.freeze({
    ...base,
    balanceCents,
    /** A plan request checked against the terms, with the dates and amounts if it fits; null for an unknown student. */
    planRequestFor: (studentId, { installments } = {}, terms = DEFAULT_PLAN_TERMS) => {
      if (!known(studentId)) return null
      const hasPlan = paymentPlans.some((item) => item.studentId === studentId)
      return { studentId, balanceCents: balanceCents(studentId), terms, ...evaluatePlanRequest({ balanceCents: balanceCents(studentId), hasPlan, installments, terms, asOf: base.asOf }) }
    },
    /**
     * Counts and totals of what does not agree between the ledger, disbursed awards and payment plans. No names: the
     * exceptions themselves are in `reconciliationExceptions`, for student accounts only. Aid checks are skipped,
     * and say so, when no awards are loaded.
     */
    reconciliation: () => {
      const { rows, accounts, awardsKnown } = reconcile()
      const ledgerTotals = { chargesCents: 0, aidCents: 0, paymentsCents: 0, otherCreditsCents: 0 }
      for (const row of accountLedger) {
        if (row.kind === 'charge') ledgerTotals.chargesCents += row.amountCents
        else if (row.kind === 'aid') ledgerTotals.aidCents += row.amountCents
        else if (row.kind === 'payment') ledgerTotals.paymentsCents += row.amountCents
        else ledgerTotals.otherCreditsCents += row.amountCents
      }
      const byKind = Object.fromEntries(RECONCILIATION_KINDS.map((kind) => [kind, { accounts: 0, differenceCents: 0 }]))
      for (const row of rows) {
        byKind[row.kind].accounts += 1
        byKind[row.kind].differenceCents += row.differenceCents
      }
      return {
        asOf: base.asOf, accounts, accountsWithExceptions: new Set(rows.map((row) => row.studentId)).size, awardsChecked: awardsKnown,
        ledger: { ...ledgerTotals, balanceCents: ledgerTotals.chargesCents - ledgerTotals.aidCents - ledgerTotals.paymentsCents - ledgerTotals.otherCreditsCents },
        byKind,
      }
    },
    /** One row per exception, for student accounts to work through; optionally one kind only. */
    reconciliationExceptions: (kind = null) => reconcile().rows.filter((row) => !kind || row.kind === kind),
    /**
     * Refunds for one student, from a `refunds` table of { id, studentId, amountCents, status, method, requestedAt,
     * expectedBy, sentAt } rows (status requested, approved or sent; method original-payment, bank-transfer or check).
     * The demonstration data has no such table, so this is null until a college publishes one. Only these fields are
     * ever returned: never an account or routing number, however a row was loaded.
     */
    refundsFor: (studentId) => {
      const rows = base.tables.refunds
      if (!Array.isArray(rows)) return null
      return rows.filter((row) => row.studentId === studentId)
        .sort((a, b) => String(b.requestedAt).localeCompare(String(a.requestedAt)))
        .map((row) => ({ id: row.id, amountCents: row.amountCents, status: row.status, method: row.method ?? null, requestedAt: row.requestedAt ?? null, expectedBy: row.expectedBy ?? null, sentAt: row.sentAt ?? null }))
    },
    /**
     * Tax forms for one student, from a `taxDocuments` table of { id, studentId, taxYear, form, status, availableAt,
     * reason } rows (status available, pending or unavailable). Null until a college publishes one. This is the status
     * of each form, never its content: no tax identifier, address or download address is ever returned.
     */
    taxDocumentsFor: (studentId) => {
      const rows = base.tables.taxDocuments
      if (!Array.isArray(rows)) return null
      return rows.filter((row) => row.studentId === studentId)
        .sort((a, b) => Number(b.taxYear) - Number(a.taxYear))
        .map((row) => ({ id: row.id, taxYear: row.taxYear, form: row.form ?? '1098-T', status: row.status, availableAt: row.availableAt ?? null, reason: row.reason ?? null }))
    },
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
export const createFinanceReadHandlers = (service = createFinanceService(), { terms = DEFAULT_PLAN_TERMS } = {}) => Object.freeze({
  'highered.finances.account-balance': ({ subject }) => {
    const account = service.account(subject)
    if (!account) return { found: false, message: 'No student account is on file for this person.' }
    return { found: true, ...account, offer: service.offerFor(subject) }
  },
  /**
   * Whether the plan a person asks about fits the terms, with its dates and amounts. It decides nothing: student
   * accounts decides a plan through the platform. `query.installments` is optional; without it the longest plan is shown.
   */
  'highered.finances.plan-request-check': ({ subject, query }) => {
    const raw = String(query?.installments ?? '').trim()
    const result = service.planRequestFor(subject, raw === '' ? {} : { installments: /^\d{1,3}$/.test(raw) ? Number(raw) : Number.NaN }, terms)
    return result ? { found: true, ...result } : { found: false, message: 'No student account is on file for this person.' }
  },
  /** Counts and totals for student accounts. Never about one person, and no names. */
  'highered.finances.reconciliation': Object.freeze({
    roles: Object.freeze(['student-accounts']),
    run: () => ({ found: true, ...service.reconciliation() }),
  }),
  /** A student sees their own; the platform resolves `subject` and decides who else may ask. Reads only. */
  'highered.finances.refund': ({ subject }) => {
    if (!service.account(subject)) return { found: false, message: 'No student account is on file for this person.' }
    const refunds = service.refundsFor(subject)
    if (!refunds) return { found: false, message: 'Refunds are not recorded in the data yet, so there is nothing to show.' }
    if (!refunds.length) return { found: false, message: 'No refund has been requested for this account.' }
    return { found: true, refunds, pending: refunds.filter((item) => item.status !== 'sent').length }
  },
  'highered.finances.tax-document': ({ subject, query }) => {
    if (!service.account(subject)) return { found: false, message: 'No student account is on file for this person.' }
    const all = service.taxDocumentsFor(subject)
    if (!all) return { found: false, message: 'Tax forms are not recorded in the data yet, so there is nothing to show.' }
    const year = /^\d{4}$/.test(String(query?.taxYear ?? '')) ? Number(query.taxYear) : null
    const documents = year === null ? all : all.filter((item) => Number(item.taxYear) === year)
    if (!documents.length) return { found: false, message: year === null ? 'No tax form is on file for this account.' : `No tax form is on file for ${year}.` }
    return { found: true, documents }
  },
})
