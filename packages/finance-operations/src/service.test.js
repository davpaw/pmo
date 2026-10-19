import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_PLAN_TERMS, PLAN_TERM_LIMITS, applyPlanTermsChange, createFinanceReadHandlers, createFinanceService, planOffer, validatePlanTerms,
} from './index.js'

const service = createFinanceService()

test('an account lists charges and credits and its balance is charges minus credits', () => {
  const owing = service.dataset && service.tables.students.map((item) => service.account(item.id)).find((item) => item.balanceCents > 0)
  assert.ok(owing)
  const charged = owing.charges.reduce((total, item) => total + item.amountCents, 0)
  const credited = owing.credits.reduce((total, item) => total + item.amountCents, 0)
  assert.equal(owing.balanceCents, charged - credited)
  assert.equal(service.account('S-unknown'), null)
})

test('a charge is explained only for the student it belongs to', () => {
  const owing = service.tables.students.map((item) => service.account(item.id)).find((item) => item.charges.length)
  const charge = owing.charges[0]
  assert.equal(service.explainCharge(owing.studentId, charge.id).category, charge.category)
  const other = service.tables.students.find((item) => item.id !== owing.studentId)
  assert.equal(service.explainCharge(other.id, charge.id), null)
})

test('a plan is offered only above the minimum balance and splits it into the allowed installments', () => {
  assert.equal(planOffer(0, DEFAULT_PLAN_TERMS), null)
  assert.equal(planOffer(DEFAULT_PLAN_TERMS.minBalanceCents - 1, DEFAULT_PLAN_TERMS), null)
  const offer = planOffer(100000, DEFAULT_PLAN_TERMS)
  assert.equal(offer.installments, DEFAULT_PLAN_TERMS.maxInstallments)
  assert.ok(offer.installmentCents * offer.installments >= 100000)
  assert.equal(planOffer(Number.NaN, DEFAULT_PLAN_TERMS), null)
})

test('terms stay inside their limits and NaN is refused', () => {
  assert.deepEqual(validatePlanTerms(DEFAULT_PLAN_TERMS), [])
  assert.equal(applyPlanTermsChange(DEFAULT_PLAN_TERMS, { maxInstallments: PLAN_TERM_LIMITS.maxInstallments.max + 1 }).ok, false)
  assert.equal(applyPlanTermsChange(DEFAULT_PLAN_TERMS, { maxInstallments: 3.5 }).ok, false)
  assert.equal(applyPlanTermsChange(DEFAULT_PLAN_TERMS, { minBalanceCents: Number.NaN }).ok, false)
  const changed = applyPlanTermsChange(DEFAULT_PLAN_TERMS, { maxInstallments: 6 })
  assert.equal(changed.ok, true)
  assert.equal(changed.terms.maxInstallments, 6)
  assert.equal(applyPlanTermsChange(DEFAULT_PLAN_TERMS, { maxInstallments: 99 }).terms, DEFAULT_PLAN_TERMS)
})

test('receivables are counts and totals only, and a lower minimum offers plans to more accounts', () => {
  const summary = service.receivables()
  assert.ok(summary.accountsOwing > 0)
  assert.equal(Object.keys(summary).some((key) => /student|name|id$/i.test(key)), false)
  const impact = service.termsImpact(DEFAULT_PLAN_TERMS, { ...DEFAULT_PLAN_TERMS, minBalanceCents: 0 })
  assert.equal(impact.basis, 'modeled')
  assert.ok(impact.after >= impact.before)
  assert.equal(service.termsImpact(DEFAULT_PLAN_TERMS, DEFAULT_PLAN_TERMS).change, 0)
})

test('the platform handler answers for one person and says so when there is none', () => {
  const handlers = createFinanceReadHandlers(service)
  assert.deepEqual(Object.keys(handlers), ['highered.finances.account-balance'])
  const id = service.tables.students[0].id
  assert.equal(handlers['highered.finances.account-balance']({ subject: id }).found, true)
  assert.equal(handlers['highered.finances.account-balance']({ subject: 'S-none' }).found, false)
})
