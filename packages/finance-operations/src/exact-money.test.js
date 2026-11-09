import assert from 'node:assert/strict'
import test from 'node:test'
import { exactMinor, moneyExceptionReport } from './exact-money.js'
import { financeMoneyExceptions, financeTablesFromPublished, paymentPlansFromPublished, refundsFromPublished } from './published.js'

const source = (data) => ({ datasetRows: (entity) => data[entity] || [] })
const STUDENT = { student_id: 'S1', first_name: 'Ana', last_name: 'Ng', email: 'ana@college.edu', status: 'active' }
const charge = (amount, id = 'L') => ({ ledger_id: id, student_id: 'S1', term_code: 'F26', kind: 'charge', amount, posted_date: '2026-08-01' })

test('the old conversion is gone: no floating-point money in either published reader', async () => {
  const { readFileSync } = await import('node:fs')
  const text = readFileSync(new URL('./published.js', import.meta.url), 'utf8')
  assert.doesNotMatch(text, /Math\.round\(Number\(/)
  assert.doesNotMatch(text, /\*\s*100/)
})

test('every amount the old code converted correctly gives the same cents (property over whole and fractional cents)', () => {
  const sample = [0, 0.01, 0.05, 0.1, 0.99, 1, 19.99, 100, 1234.5, 6000.5, 99999.99, 1500.25]
  for (let cents = 0; cents <= 25000; cents += 1) sample.push(cents / 100)
  for (let i = 0; i < 2000; i += 1) sample.push(Math.floor((i * 7919) % 5000000) / 100)
  for (const amount of sample) {
    const old = Math.round(Number(amount) * 100)
    assert.equal(exactMinor(amount).minor, old, `number ${amount}`)
    assert.equal(exactMinor(String(amount)).minor, old, `text ${amount}`)
  }
})

test('amounts floating point gets wrong are converted exactly or refused, each with its reason', () => {
  assert.deepEqual(exactMinor('1.005'), { ok: false, reason: 'too_many_decimals' })
  assert.deepEqual(exactMinor(1.005), { ok: false, reason: 'too_many_decimals' })
  assert.deepEqual(exactMinor(0.1 + 0.2), { ok: false, reason: 'too_many_decimals' })
  assert.deepEqual(exactMinor(1e21), { ok: false, reason: 'exponent' })
  assert.deepEqual(exactMinor('1e3'), { ok: false, reason: 'exponent' })
  assert.deepEqual(exactMinor('1,00'), { ok: false, reason: 'ambiguous_separator' })
  assert.deepEqual(exactMinor('-5'), { ok: false, reason: 'negative_not_allowed' })
  assert.deepEqual(exactMinor(-5), { ok: false, reason: 'negative_not_allowed' })
  assert.deepEqual(exactMinor('$5'), { ok: false, reason: 'invalid_number' })
  assert.deepEqual(exactMinor('12 000'), { ok: false, reason: 'invalid_number' })
  assert.deepEqual(exactMinor(Number.NaN), { ok: false, reason: 'invalid_number' })
  assert.deepEqual(exactMinor('9007199254740993'), { ok: false, reason: 'too_large' })
  assert.deepEqual(exactMinor(''), { ok: false, reason: 'empty' })
  assert.deepEqual(exactMinor(null), { ok: false, reason: 'empty' })
  assert.deepEqual(exactMinor({}), { ok: false, reason: 'not_text_or_number' })
  assert.equal(exactMinor('1,234.50').minor, 123450)
  assert.equal(exactMinor(' 12.30 ').minor, 1230, 'surrounding space is trimmed')
  assert.equal(exactMinor('12.300').minor, 1230, 'trailing zeros are exact')
  assert.equal(exactMinor('0.10').minor, 10)
  assert.deepEqual(exactMinor('-0'), { ok: false, reason: 'negative_not_allowed' }, 'minus zero is refused where negatives are not allowed')
  assert.deepEqual(exactMinor('-0', { allowNegative: true }), { ok: true, minor: 0 })
  assert.deepEqual(exactMinor('-5', { allowNegative: true }), { ok: true, minor: -500 })
  assert.deepEqual(exactMinor('', { blank: 'zero' }), { ok: true, minor: 0 })
})

test('a ledger row that cannot be converted exactly is kept out of the reader and counted, never rounded', () => {
  const rows = [charge(6000.5, 'L1'), charge('1.005', 'L2'), charge(400, 'L3'), charge('1,00', 'L4'), charge(-5, 'L5'), charge('', 'L6'), charge(0.1 + 0.2, 'L7')]
  const data = { students: [STUDENT], charges: rows }
  const tables = financeTablesFromPublished(source(data))
  assert.deepEqual(tables.accountLedger.map((row) => [row.id, row.amountCents]), [['L1', 600050], ['L3', 40000]])
  const report = financeMoneyExceptions(source(data))
  assert.equal(report.count, 5)
  assert.deepEqual(report.items.map((item) => [item.entity, item.row, item.column, item.reason]), [
    ['charges', 2, 'amount', 'too_many_decimals'], ['charges', 4, 'amount', 'ambiguous_separator'], ['charges', 5, 'amount', 'negative_not_allowed'],
    ['charges', 6, 'amount', 'empty'], ['charges', 7, 'amount', 'too_many_decimals'],
  ])
  assert.deepEqual(report.byReason, { too_many_decimals: 2, ambiguous_separator: 1, negative_not_allowed: 1, empty: 1 })
})

test('the exception list carries only the entity, row number, column and reason: no id, name or amount', () => {
  const report = financeMoneyExceptions(source({ charges: [{ ...charge('1.005', 'L-secret-id'), student_id: 'S-private', description: 'private note' }] }))
  assert.deepEqual(Object.keys(report.items[0]).sort(), ['column', 'entity', 'reason', 'row'])
  const text = JSON.stringify(report)
  for (const leak of ['L-secret-id', 'S-private', 'private note', '1.005']) assert.equal(text.includes(leak), false, leak)
  assert.ok(Object.isFrozen(report) && Object.isFrozen(report.items))
})

test('refunds and plan instalments use the same exact rule; a blank instalment still means none', () => {
  const refunds = refundsFromPublished(source({ refunds: [
    { refund_id: 'R1', student_id: 'S1', amount: 125, status: 'sent', requested_date: '2026-09-01' },
    { refund_id: 'R2', student_id: 'S1', amount: '40.555', status: 'approved', requested_date: '2026-10-01' },
    { refund_id: 'R3', student_id: 'S2', amount: '-1', status: 'sent', requested_date: '2026-10-02' },
  ] }))
  assert.deepEqual(refunds.map((row) => [row.id, row.amountCents]), [['R1', 12500]])
  const plans = paymentPlansFromPublished(source({ payment_plans: [
    { student_id: 'S1', term_code: 'F26', installments: 4, installment_amount: 1500.25, status: 'Active' },
    { student_id: 'S2', term_code: 'F26', installments: 4, installment_amount: '', status: 'Active' },
    { student_id: 'S3', term_code: 'F26', installments: 4, installment_amount: '10.001', status: 'Active' },
    { student_id: 'S4', term_code: 'F26', installments: 4, status: 'Active' },
  ] }))
  assert.deepEqual(plans.map((plan) => [plan.studentId, plan.installmentCents]), [['S1', 150025], ['S2', 0], ['S4', 0]])
  const report = financeMoneyExceptions(source({
    refunds: [{ refund_id: 'R2', amount: '40.555' }, { refund_id: 'R3', amount: '-1' }],
    payment_plans: [{ student_id: 'S3', installment_amount: '10.001', status: 'Active' }, { student_id: 'S4', status: 'Active' }],
  }))
  assert.deepEqual(report.items.map((item) => [item.entity, item.row, item.reason]), [['payment_plans', 1, 'too_many_decimals'], ['refunds', 1, 'too_many_decimals'], ['refunds', 2, 'negative_not_allowed']])
})

test('nothing published, or only clean rows, is an empty report', () => {
  assert.deepEqual(financeMoneyExceptions(source({})), moneyExceptionReport([]))
  assert.equal(financeMoneyExceptions(source({ charges: [charge(5)] })).count, 0)
})
