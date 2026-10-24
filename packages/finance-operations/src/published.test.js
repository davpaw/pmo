import assert from 'node:assert/strict'
import test from 'node:test'
import { FINANCE_PUBLISHED_ENTITIES, aidVerificationsFromPublished, createFinanceReadHandlersFromPublished, financeTablesFromPublished, paymentPlansFromPublished, refundsFromPublished } from './published.js'

const source = (data) => ({ datasetRows: (entity) => data[entity] || [] })
const STUDENT = { student_id: 'S1', first_name: 'Ana', last_name: 'Ng', email: 'ana@college.edu', program_code: 'CS', term_code: 'F26', status: 'active' }
const LEDGER = [
  { ledger_id: 'L1', student_id: 'S1', term_code: 'F26', kind: 'charge', category: 'tuition', description: 'Tuition', amount: 6000.5, posted_date: '2026-08-01' },
  { ledger_id: 'L2', student_id: 'S1', term_code: 'F26', kind: 'charge', amount: 400, posted_date: '2026-08-01' },
  { ledger_id: 'L3', student_id: 'S1', term_code: 'F26', kind: 'payment', category: 'payment', amount: 1000, posted_date: '2026-08-20' },
]

test('nothing published means no tables, so the demonstration data stays', () => {
  assert.equal(financeTablesFromPublished(source({ students: [STUDENT] })), null)
})

test('the ledger is read in cents and only charges add to the balance', () => {
  const tables = financeTablesFromPublished(source({ students: [STUDENT], charges: LEDGER }))
  assert.deepEqual(tables.accountLedger.map((row) => row.amountCents), [600050, 40000, 100000])
  assert.equal(tables.accountLedger[1].category, 'other')
  assert.deepEqual([tables.paymentPlans, tables.aidVerifications], [[], []])
  const handlers = createFinanceReadHandlersFromPublished(source({ students: [STUDENT], charges: LEDGER }))
  const account = handlers['highered.finances.account-balance']({ subject: 'S1' })
  assert.equal(account.balanceCents, 540050)
  assert.equal(account.charges.length, 2)
  assert.equal(account.credits.length, 1)
  assert.equal(account.plan, null)
  assert.equal(account.offer.installments, 4)
  assert.equal(handlers['highered.finances.account-balance']({ subject: 'someone-else' }).found, false)
})

const PLANS = [
  { student_id: 'S1', term_code: 'F26', installments: 4, paid_installments: 1, installment_amount: 1500.25, next_due_date: '2026-11-15', status: 'Active' },
  { student_id: 'S1', term_code: 'S26', installments: 4, paid_installments: 4, installment_amount: 900, status: 'Completed' },
  { student_id: 'S2', term_code: 'S26', installments: 3, paid_installments: 0, installment_amount: 100, status: 'Active' },
  { student_id: 'S2', term_code: 'F26', installments: 3, paid_installments: 2, installment_amount: 200, status: 'Active' },
  { student_id: 'S3', term_code: 'F26', installments: 2, paid_installments: 0, installment_amount: 50, status: 'Cancelled' },
]
const REFUNDS = [
  { refund_id: 'R1', student_id: 'S1', amount: 125, status: 'Sent', method: 'Original-Payment', requested_date: '2026-09-01', sent_date: '2026-09-05' },
  { refund_id: 'R2', student_id: 'S1', amount: 40.5, status: 'approved', method: 'bank-transfer', requested_date: '2026-10-01', expected_date: '2026-10-10' },
  { refund_id: 'R3', student_id: 'S2', amount: 999, status: 'sent', requested_date: '2026-10-02' },
]
const VERIFICATIONS = [
  { student_id: 'S1', aid_year: '2026-27', status: 'Pending', requested_date: '2026-10-02', documents: 'Identity statement; Tax transcript ;' },
  { student_id: 'S2', aid_year: '2026-27', status: 'Complete' },
]

test('payment plans are in cents, one current plan for each student, and an ended plan is not shown as current', () => {
  const terms = [{ term_code: 'S26', start_date: '2026-01-12' }, { term_code: 'F26', start_date: '2026-08-24' }]
  const plans = paymentPlansFromPublished(source({ payment_plans: PLANS, terms }))
  assert.deepEqual(plans.map((plan) => plan.studentId).sort(), ['S1', 'S2'], 'the cancelled plan is gone')
  assert.deepEqual(plans.find((plan) => plan.studentId === 'S1'), { studentId: 'S1', installments: 4, paid: 1, installmentCents: 150025, nextDueAt: '2026-11-15T00:00:00.000Z' })
  assert.equal(plans.find((plan) => plan.studentId === 'S2').installmentCents, 20000, 'with two current plans the term that started last wins, even though S26 sorts after F26 as text')
  assert.equal(plans.find((plan) => plan.studentId === 'S2').nextDueAt, null)
  assert.deepEqual(paymentPlansFromPublished(source({})), [])
})

test('refunds are in cents with only a label for how they are sent, and none published means undefined, not an empty list', () => {
  const refunds = refundsFromPublished(source({ refunds: REFUNDS }))
  assert.deepEqual(refunds[0], { id: 'R1', studentId: 'S1', amountCents: 12500, status: 'sent', method: 'original-payment', requestedAt: '2026-09-01T00:00:00.000Z', expectedBy: null, sentAt: '2026-09-05T00:00:00.000Z' })
  assert.equal(refunds[1].amountCents, 4050)
  assert.equal(refunds[1].expectedBy, '2026-10-10')
  assert.equal(refunds[2].method, null)
  assert.equal(refundsFromPublished(source({})), undefined)
})

test('aid verifications keep the documents by name and the status in lower case', () => {
  const rows = aidVerificationsFromPublished(source({ aid_verifications: VERIFICATIONS }))
  assert.deepEqual(rows[0], { studentId: 'S1', aidYear: '2026-27', status: 'pending', documents: ['Identity statement', 'Tax transcript'], requestedAt: '2026-10-02T00:00:00.000Z' })
  assert.deepEqual(rows[1].documents, [])
})

test('the account answer shows the published plan and a pending verification, and the refund answer is the college\u2019s own', () => {
  const data = { students: [STUDENT, { ...STUDENT, student_id: 'S2' }], charges: LEDGER, payment_plans: PLANS, refunds: REFUNDS, aid_verifications: VERIFICATIONS }
  const handlers = createFinanceReadHandlersFromPublished(source(data))
  const account = handlers['highered.finances.account-balance']({ subject: 'S1' })
  assert.equal(account.plan.installmentCents, 150025)
  assert.equal(account.verificationPending, true)
  const refund = handlers['highered.finances.refund']({ subject: 'S1' })
  assert.equal(refund.found, true)
  assert.deepEqual(refund.refunds.map((item) => item.id), ['R2', 'R1'], 'newest first, this student only')
  assert.equal(JSON.stringify(refund).includes('999'), false, 'another student\u2019s refund is not in the answer')
})

test('with no refunds published the answer says they are not recorded, and with some published but none for a student, none requested', () => {
  const without = createFinanceReadHandlersFromPublished(source({ students: [STUDENT], charges: LEDGER }))['highered.finances.refund']({ subject: 'S1' })
  assert.match(without.message, /not recorded/)
  const none = createFinanceReadHandlersFromPublished(source({ students: [STUDENT, { ...STUDENT, student_id: 'S2' }], charges: LEDGER, refunds: [REFUNDS[2]] }))['highered.finances.refund']({ subject: 'S1' })
  assert.match(none.message, /No refund has been requested/)
  for (const entity of ['payment_plans', 'refunds', 'aid_verifications']) assert.ok(FINANCE_PUBLISHED_ENTITIES.includes(entity), entity)
})
