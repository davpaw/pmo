import assert from 'node:assert/strict'
import test from 'node:test'
import { aidMoneyExceptions, aidTablesFromPublished } from './published.js'

const source = (data) => ({ datasetRows: (entity) => data[entity] || [] })
const STUDENT = { student_id: 'S1', first_name: 'Ana', last_name: 'Ng', email: 'ana@college.edu', status: 'active' }
const TERM = { term_code: 'F26', start_date: '2026-08-24' }
const award = (amount, extra = {}) => ({ student_id: 'S1', term_code: 'F26', award_type: 'Pell Grant', amount, status: 'accepted', ...extra })

test('the old conversion is gone from the aid reader', async () => {
  const { readFileSync } = await import('node:fs')
  const text = readFileSync(new URL('./published.js', import.meta.url), 'utf8')
  assert.doesNotMatch(text, /Math\.round\(Number\(/)
  assert.doesNotMatch(text, /\*\s*100/)
})
test('an award that cannot be converted exactly stays out of the aid tables and is counted; the others keep their ids', () => {
  const rows = [award(4000), award('1.005'), award(1500.5, { award_type: 'Direct Loan' }), award('1,00'), award(-250, { award_type: 'Pell reversal' }), award('')]
  const data = { students: [STUDENT], terms: [TERM], aid_awards: rows }
  const tables = aidTablesFromPublished(source(data))
  assert.deepEqual(tables.aidAwards.map((item) => [item.id, item.amountCents]), [['AW-00001', 400000], ['AW-00003', 150050], ['AW-00005', -25000]])
  const report = aidMoneyExceptions(source(data))
  assert.equal(report.count, 3)
  assert.deepEqual(report.items.map((item) => [item.entity, item.row, item.column, item.reason]), [
    ['aid_awards', 2, 'amount', 'too_many_decimals'], ['aid_awards', 4, 'amount', 'ambiguous_separator'], ['aid_awards', 6, 'amount', 'empty'],
  ])
})
test('the exception list carries only the entity, row number, column and reason', () => {
  const report = aidMoneyExceptions(source({ aid_awards: [award('1.005', { student_id: 'S-private', award_type: 'Secret scholarship' })] }))
  assert.deepEqual(Object.keys(report.items[0]).sort(), ['column', 'entity', 'reason', 'row'])
  const text = JSON.stringify(report)
  for (const leak of ['S-private', 'Secret scholarship', '1.005']) assert.equal(text.includes(leak), false, leak)
})
test('with only clean awards there are no exceptions, and with none published the tables stay null', () => {
  assert.equal(aidMoneyExceptions(source({ aid_awards: [award(100)] })).count, 0)
  assert.equal(aidTablesFromPublished(source({ students: [STUDENT] })), null)
})
