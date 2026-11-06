import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_PLAN_TERMS, INSTALLMENT_INTERVAL_DAYS, PLAN_TERM_LIMITS, RECONCILIATION_KINDS, applyPlanTermsChange, createFinanceReadHandlers, createFinanceService, evaluatePlanRequest, planOffer, validatePlanTerms,
} from './index.js'
import { defaultDataset } from '@highered/synthetic-data'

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
  assert.deepEqual(Object.keys(handlers), ['highered.finances.account-balance', 'highered.finances.plan-request-check', 'highered.finances.reconciliation', 'highered.finances.refund', 'highered.finances.tax-document'])
  const id = service.tables.students[0].id
  assert.equal(handlers['highered.finances.account-balance']({ subject: id }).found, true)
  assert.equal(handlers['highered.finances.account-balance']({ subject: 'S-none' }).found, false)
})

const dataset = defaultDataset()
const handlersWith = (extra) => createFinanceReadHandlers(createFinanceService({ ...dataset, tables: { ...dataset.tables, ...extra } }))
const owner = service.tables.students.find((item) => service.account(item.id))
const SECRET_FIELDS = { accountNumber: '000123456789', routingNumber: '021000021', ssn: '123-45-6789', tin: '12-3456789', address: '1 Main St', downloadUrl: 'https://files.example/1098.pdf' }

test('with no refund or tax data the handlers say so and invent nothing', () => {
  const handlers = createFinanceReadHandlers(service)
  for (const id of ['highered.finances.refund', 'highered.finances.tax-document']) {
    const answer = handlers[id]({ subject: owner.id, query: {} })
    assert.equal(answer.found, false, id)
    assert.match(answer.message, /not recorded/)
    assert.deepEqual(Object.keys(answer).sort(), ['found', 'message'])
    assert.equal(handlers[id]({ subject: 'nobody', query: {} }).message, 'No student account is on file for this person.')
  }
})

test('a refund answer has the status and expected date, and only those fields, whatever a row carries', () => {
  const rows = [
    { id: 'R1', studentId: owner.id, amountCents: 12500, status: 'sent', method: 'original-payment', requestedAt: '2026-09-01T10:00:00.000Z', sentAt: '2026-09-05T10:00:00.000Z', ...SECRET_FIELDS },
    { id: 'R2', studentId: owner.id, amountCents: 4000, status: 'approved', method: 'bank-transfer', requestedAt: '2026-10-01T10:00:00.000Z', expectedBy: '2026-10-10', ...SECRET_FIELDS },
    { id: 'R3', studentId: 'someone-else', amountCents: 99900, status: 'sent', method: 'check', requestedAt: '2026-10-02T10:00:00.000Z' },
  ]
  const answer = handlersWith({ refunds: rows })['highered.finances.refund']({ subject: owner.id })
  assert.equal(answer.found, true)
  assert.deepEqual(answer.refunds.map((item) => item.id), ['R2', 'R1'], 'newest first, and only this student’s')
  assert.equal(answer.pending, 1)
  assert.deepEqual(Object.keys(answer.refunds[0]).sort(), ['amountCents', 'expectedBy', 'id', 'method', 'requestedAt', 'sentAt', 'status'])
  const text = JSON.stringify(answer)
  for (const secret of Object.values(SECRET_FIELDS)) assert.equal(text.includes(secret), false, secret)
  assert.equal(text.includes('99900'), false)
})

test('a student with no refund is told so, not shown someone else’s', () => {
  const answer = handlersWith({ refunds: [{ id: 'R9', studentId: 'someone-else', amountCents: 1, status: 'sent' }] })['highered.finances.refund']({ subject: owner.id })
  assert.equal(answer.found, false)
  assert.match(answer.message, /No refund has been requested/)
})

test('a tax-document answer is the status of each form, newest year first, narrowed by year, and never its content', () => {
  const rows = [
    { id: 'T1', studentId: owner.id, taxYear: 2024, form: '1098-T', status: 'available', availableAt: '2025-01-31', ...SECRET_FIELDS },
    { id: 'T2', studentId: owner.id, taxYear: 2025, form: '1098-T', status: 'unavailable', reason: 'A taxpayer identification number is missing from your record.', ...SECRET_FIELDS },
    { id: 'T3', studentId: 'someone-else', taxYear: 2025, form: '1098-T', status: 'available' },
  ]
  const run = handlersWith({ taxDocuments: rows })['highered.finances.tax-document']
  const all = run({ subject: owner.id, query: {} })
  assert.deepEqual(all.documents.map((item) => item.id), ['T2', 'T1'])
  assert.equal(all.documents[0].reason, 'A taxpayer identification number is missing from your record.')
  assert.deepEqual(Object.keys(all.documents[0]).sort(), ['availableAt', 'form', 'id', 'reason', 'status', 'taxYear'])
  for (const secret of Object.values(SECRET_FIELDS)) assert.equal(JSON.stringify(all).includes(secret), false, secret)
  assert.deepEqual(run({ subject: owner.id, query: { taxYear: '2024' } }).documents.map((item) => item.id), ['T1'])
  assert.equal(run({ subject: owner.id, query: { taxYear: '2019' } }).found, false)
  assert.deepEqual(run({ subject: owner.id, query: { taxYear: '20x4; DROP' } }).documents.map((item) => item.id), ['T2', 'T1'], 'a malformed year is ignored')
})

test('reading refunds and tax forms changes nothing', () => {
  const refunds = [{ id: 'R1', studentId: owner.id, amountCents: 1, status: 'sent', method: 'check', requestedAt: '2026-09-01' }]
  const taxDocuments = [{ id: 'T1', studentId: owner.id, taxYear: 2025, status: 'available' }]
  const before = JSON.stringify([refunds, taxDocuments])
  const handlers = handlersWith({ refunds, taxDocuments })
  handlers['highered.finances.refund']({ subject: owner.id }).refunds.push({ id: 'forged' })
  handlers['highered.finances.tax-document']({ subject: owner.id, query: {} }).documents.length = 0
  assert.equal(JSON.stringify([refunds, taxDocuments]), before)
})

/* ------------------------------------------------ plan requests and reconciliation */

const ASOF = '2026-10-19T00:00:00Z'

test('a plan request that fits shows the dates and amounts, and the last installment takes the cents left over', () => {
  const result = evaluatePlanRequest({ balanceCents: 100001, installments: 3, terms: DEFAULT_PLAN_TERMS, asOf: ASOF })
  assert.equal(result.fits, true)
  assert.deepEqual(result.schedule.map((item) => item.amountCents), [33333, 33333, 33335])
  assert.equal(result.schedule.reduce((total, item) => total + item.amountCents, 0), 100001)
  assert.equal(result.schedule[0].dueOn, '2026-11-18')
  assert.equal(result.schedule.length, 3)
  assert.equal(INSTALLMENT_INTERVAL_DAYS, 30)
  assert.equal(evaluatePlanRequest({ balanceCents: 100000, terms: DEFAULT_PLAN_TERMS, asOf: ASOF }).requested, DEFAULT_PLAN_TERMS.maxInstallments)
})

test('a plan request that does not fit says why in codes, and every reason is reported together', () => {
  const terms = DEFAULT_PLAN_TERMS
  assert.deepEqual(evaluatePlanRequest({ balanceCents: 0, installments: 3, terms, asOf: ASOF }).reasons, ['no-balance'])
  assert.deepEqual(evaluatePlanRequest({ balanceCents: terms.minBalanceCents - 1, installments: 3, terms, asOf: ASOF }).reasons, ['below-minimum'])
  assert.deepEqual(evaluatePlanRequest({ balanceCents: 100000, installments: terms.maxInstallments + 1, terms, asOf: ASOF }).reasons, ['too-many-installments'])
  assert.deepEqual(evaluatePlanRequest({ balanceCents: 100000, installments: 1, terms, asOf: ASOF }).reasons, ['too-few-installments'])
  assert.deepEqual(evaluatePlanRequest({ balanceCents: 100000, installments: 2.5, terms, asOf: ASOF }).reasons, ['too-few-installments'])
  const all = evaluatePlanRequest({ balanceCents: 10, hasPlan: true, installments: 99, terms, asOf: ASOF })
  assert.deepEqual(all.reasons, ['plan-in-place', 'below-minimum', 'too-many-installments'])
  assert.deepEqual(all.schedule, [])
  assert.equal(all.fits, false)
})

test('a plan request for one student uses their balance, refuses a second plan and returns null for an unknown student', () => {
  const owing = service.tables.students.map((item) => service.account(item.id)).find((item) => item.balanceCents >= DEFAULT_PLAN_TERMS.minBalanceCents && !item.plan)
  assert.ok(owing)
  const request = service.planRequestFor(owing.studentId, { installments: 2 })
  assert.equal(request.fits, true)
  assert.equal(request.balanceCents, owing.balanceCents)
  assert.equal(request.totalCents, owing.balanceCents)
  const planned = service.tables.students.map((item) => service.account(item.id)).find((item) => item.plan)
  assert.deepEqual(service.planRequestFor(planned.studentId).reasons.includes('plan-in-place'), true)
  assert.equal(service.planRequestFor('S-unknown'), null)
  assert.equal(service.planRequestFor(owing.studentId, { installments: 2 }, { maxInstallments: 4, minBalanceCents: owing.balanceCents + 1 }).fits, false)
})

test('reconciliation agrees with the ledger, counts every kind and carries no names', () => {
  const result = service.reconciliation()
  assert.deepEqual(Object.keys(result.byKind), [...RECONCILIATION_KINDS])
  assert.equal(result.awardsChecked, true)
  const ledgerBalance = service.tables.students.reduce((total, item) => total + service.balanceCents(item.id), 0)
  assert.equal(result.ledger.balanceCents, ledgerBalance)
  assert.equal(JSON.stringify(result).includes('"studentId"'), false)
  const exceptions = service.reconciliationExceptions()
  for (const kind of RECONCILIATION_KINDS) {
    assert.equal(result.byKind[kind].accounts, exceptions.filter((row) => row.kind === kind).length, kind)
    assert.equal(service.reconciliationExceptions(kind).every((row) => row.kind === kind), true)
  }
  assert.equal(result.accountsWithExceptions, new Set(exceptions.map((row) => row.studentId)).size)
})

const small = (ledger, plans, awards) => {
  const base = defaultDataset()
  const students = [{ id: 'A' }, { id: 'B' }, { id: 'C' }, { id: 'D' }]
  return createFinanceService({ ...base, tables: { ...base.tables, students, accountLedger: ledger, paymentPlans: plans, aidAwards: awards, aidVerifications: [] } })
}
const row = (id, studentId, kind, amountCents, category = kind) => ({ id, studentId, term: '2026-fall', kind, category, amountCents, description: id, postedAt: ASOF })

test('reconciliation finds aid that was not posted, posted with no award, above the award, plans that differ and credit balances', () => {
  const ledger = [
    row('1', 'A', 'charge', 100000), row('2', 'B', 'charge', 100000), row('3', 'B', 'aid', 30000),
    row('4', 'C', 'charge', 100000), row('5', 'C', 'aid', 60000), row('6', 'C', 'payment', 40000, 'payment-plan'),
    row('7', 'D', 'charge', 10000), row('8', 'D', 'payment', 20000),
  ]
  const plans = [{ studentId: 'C', installments: 4, paid: 2, installmentCents: 25000, nextDueAt: ASOF }]
  const awards = [
    { id: 'W1', studentId: 'A', status: 'disbursed', amountCents: 50000 },
    { id: 'W2', studentId: 'B', status: 'accepted', amountCents: 50000 },
    { id: 'W3', studentId: 'C', status: 'disbursed', amountCents: 50000 },
  ]
  const finance = small(ledger, plans, awards)
  const rows = finance.reconciliationExceptions()
  assert.deepEqual(rows.map((item) => [item.studentId, item.kind, item.differenceCents]), [
    ['A', 'aid-disbursed-not-posted', 50000],
    ['B', 'aid-posted-without-award', 30000],
    ['C', 'aid-posted-above-award', 10000],
    ['C', 'plan-payments-differ', -10000],
    ['D', 'credit-balance', 10000],
  ])
  const summary = finance.reconciliation()
  assert.equal(summary.accounts, 4)
  assert.equal(summary.accountsWithExceptions, 4)
  assert.equal(summary.byKind['plan-payments-differ'].differenceCents, -10000)
  assert.equal(summary.ledger.chargesCents, 310000)
})

test('reconciliation says the aid checks were skipped when no awards are loaded', () => {
  const base = defaultDataset()
  const tables = { ...base.tables, students: [{ id: 'A' }], accountLedger: [row('1', 'A', 'charge', 100)], paymentPlans: [], aidVerifications: [] }
  delete tables.aidAwards
  const result = createFinanceService({ ...base, tables }).reconciliation()
  assert.equal(result.awardsChecked, false)
  assert.equal(result.accountsWithExceptions, 0)
})

test('the plan check read answers for the subject, uses the terms it is given and says so for an unknown person', () => {
  const handlers = createFinanceReadHandlers(service)
  const owing = service.tables.students.map((item) => service.account(item.id)).find((item) => item.balanceCents >= DEFAULT_PLAN_TERMS.minBalanceCents)
  const check = handlers['highered.finances.plan-request-check']({ subject: owing.studentId, query: { installments: '2' } })
  assert.equal(check.found, true)
  assert.equal(check.requested, 2)
  const tight = createFinanceReadHandlers(service, { terms: { maxInstallments: 2, minBalanceCents: 0 } })
  assert.deepEqual(tight['highered.finances.plan-request-check']({ subject: owing.studentId, query: { installments: '3' } }).reasons.includes('too-many-installments') || tight['highered.finances.plan-request-check']({ subject: owing.studentId, query: { installments: '3' } }).reasons.includes('plan-in-place'), true)
  assert.ok(handlers['highered.finances.plan-request-check']({ subject: owing.studentId, query: { installments: 'abc' } }).reasons.includes('too-few-installments'))
  assert.equal(handlers['highered.finances.plan-request-check']({ subject: 'S-none', query: {} }).found, false)
})

test('the reconciliation read is for student accounts only and carries no student', () => {
  const entry = createFinanceReadHandlers(service)['highered.finances.reconciliation']
  assert.deepEqual([...entry.roles], ['student-accounts'])
  const result = entry.run({})
  assert.equal(result.found, true)
  assert.equal(result.accounts, service.reconciliation().accounts)
  assert.ok(!/studentId/.test(JSON.stringify(result)))
})
