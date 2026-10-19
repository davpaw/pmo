import assert from 'node:assert/strict'
import test from 'node:test'
import { createFinanceReadHandlersFromPublished, financeTablesFromPublished } from './published.js'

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
