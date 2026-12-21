import test from 'node:test'
import assert from 'node:assert/strict'
import { ENTITIES } from './templates.js'
import { applyBindings, bindAll, bindEntity, moneyColumnsOf } from './vocabulary-binding.js'
import { COLUMN_VOCABULARIES, resolveVocabulary } from '../../../src/contracts/vocabularies.js'
import { expectsVocabulary } from '../../../src/contracts/entity-design.js'

// The vocabulary and unit registry (step 3.9.2) as the onboarding templates use it. The templates are not changed here;
// step 3.9.3 applies this binding. These tests hold the registry to the templates as they are today.

test('every status, kind and type column in the 22 templates names a vocabulary in the registry', () => {
  const report = bindAll()
  const templateMappings = Object.keys(COLUMN_VOCABULARIES).filter((key) => {
    const [entity, column] = key.split('.')
    return ENTITIES[entity]?.columns.some((item) => item.id === column)
  })
  const moduleOnlyMappings = Object.keys(COLUMN_VOCABULARIES).filter((key) => !templateMappings.includes(key))
  assert.equal(Object.keys(ENTITIES).length, 26)
  assert.deepEqual(report.columnsMissing, [], 'a column that looks like a status, kind or type has no vocabulary')
  assert.equal(report.columnsBound, report.columnsExpectingVocabulary)
  assert.equal(report.columnsBound, templateMappings.length)
  assert.deepEqual(report.bindingsWithNoColumn.sort(), moduleOnlyMappings.sort(), 'non-template mappings are allowed and tracked')
  const every = Object.entries(ENTITIES).flatMap(([id, entity]) => entity.columns.filter((column) => expectsVocabulary(column.id)).map((column) => `${id}.${column.id}`))
  assert.deepEqual([...every].sort(), templateMappings.sort())
  for (const key of every) assert.ok(resolveVocabulary(COLUMN_VOCABULARIES[key]), key)
})

test('where a template already limits a column with oneOf, the registry has exactly those ids in that order', () => {
  const limited = bindAll().bindings.flatMap((item) => item.vocabularies.filter((entry) => entry.templateLimit).map((entry) => ({ entity: item.entity, ...entry })))
  assert.equal(limited.length, 10, 'the ten columns the templates limit today (sections.status added in 8.23.29, transfer_credits.status in 8.23.30, program_requirements.kind in 8.23.31)')
  for (const entry of limited) {
    assert.equal(entry.limitMatchesRegistry, true, `${entry.entity}.${entry.column}: ${entry.templateLimit} vs ${entry.vocabulary}`)
    assert.equal(entry.mode, 'closed', `${entry.entity}.${entry.column} is limited today, so it stays closed`)
  }
})

test('the 22 templates and the registry agree on which code sets exist: none is unused', () => {
  const templateVocabularyIds = [...new Set(Object.entries(COLUMN_VOCABULARIES)
    .filter(([key]) => {
      const [entity, column] = key.split('.')
      return ENTITIES[entity]?.columns.some((item) => item.id === column)
    })
    .map(([, id]) => id))].sort()
  assert.deepEqual([...new Set(bindAll().bindings.flatMap((item) => item.vocabularies.map((entry) => entry.vocabulary)))].sort(), templateVocabularyIds)
})

test('money columns are found by name, grades points are not money, and negatives follow the template minimum', () => {
  const report = bindAll()
  assert.deepEqual(report.moneyColumns.sort(), ['aid_awards.amount', 'charges.amount', 'payment_plans.installment_amount', 'refunds.amount'])
  assert.equal(report.moneyColumns.includes('grades.points'), false)
  assert.deepEqual(report.moneyColumnsAcceptingNegatives, ['aid_awards.amount'], 'the only money column with no minimum today')
  const charges = moneyColumnsOf('charges', ENTITIES.charges)[0]
  assert.deepEqual([charges.currency, charges.allowNegative, charges.templateMinimum], ['USD', false, 0])
})

test('a row is bound: recognised codes become canonical ids with the original kept, and nothing is coerced', () => {
  const applied = applyBindings('students', { student_id: 'S1', first_name: 'Ana', status: ' ACTIVE ', program_code: 'BIO' })
  assert.equal(applied.values.status, 'active')
  assert.deepEqual(applied.original, { status: ' ACTIVE ' })
  assert.deepEqual(applied.quarantined, [])
  assert.equal(applied.values.first_name, 'Ana', 'columns without a binding pass through untouched')

  const unknown = applyBindings('students', { student_id: 'S2', status: 'Alumnus-ish' })
  assert.equal(unknown.values.status, 'Alumnus-ish', 'left as written')
  assert.deepEqual(unknown.quarantined, [{ column: 'status', vocabulary: 'student-status', reason: 'unrecognised' }])
  assert.deepEqual(unknown.original, {})

  const open = applyBindings('holds', { student_id: 'S3', hold_code: 'LIB', hold_type: 'Library fines', status: 'Active' })
  assert.equal(open.values.hold_type, 'Library fines', 'an unlisted value in an open code set stays as written')
  assert.deepEqual(open.quarantined, [])
  assert.equal(open.values.status, 'active')

  const aliased = applyBindings('enrollments', { student_id: 'S4', status: 'Registered' })
  assert.equal(aliased.values.status, 'enrolled')
  assert.deepEqual(aliased.original, { status: 'Registered' })
})

test('money in a row becomes exact minor units, and a value that cannot be exact is an error, not a rounded number', () => {
  const good = applyBindings('charges', { ledger_id: 'L1', kind: 'Charge', amount: '1,234.50' })
  assert.deepEqual(good.money, { amount: { minor: 123450, currency: 'USD' } })
  assert.equal(good.values.kind, 'charge')
  assert.deepEqual(good.moneyErrors, [])
  const bad = applyBindings('charges', { ledger_id: 'L2', kind: 'charge', amount: '10.005' })
  assert.deepEqual(bad.moneyErrors, [{ column: 'amount', reason: 'too_many_decimals' }])
  assert.deepEqual(bad.money, {})
  assert.equal(bad.values.amount, '10.005', 'the original text is kept')
  assert.deepEqual(applyBindings('charges', { ledger_id: 'L3', kind: 'charge', amount: '-5.00' }).moneyErrors, [{ column: 'amount', reason: 'negative_not_allowed' }])
  assert.deepEqual(applyBindings('aid_awards', { student_id: 'S', term_code: 'T', award_type: 'Pell Grant', status: 'Paid', amount: '-250.00' }).money, { amount: { minor: -25000, currency: 'USD' } })
  assert.deepEqual(applyBindings('charges', { ledger_id: 'L4', kind: 'charge', amount: '' }).moneyErrors, [], 'a blank is the template\'s required check, not a money error')
})

test('binding one entity lists its columns, reports a column it cannot cover, and never throws on a missing column', () => {
  const entity = { key: ['id'], columns: [{ id: 'id', type: 'string', required: true }, { id: 'review_status', type: 'string' }, { id: 'amount', type: 'number', min: 0 }] }
  const binding = bindEntity('made_up', entity)
  assert.deepEqual(binding.missing, ['review_status'], 'a status-like column with no vocabulary is reported, not hidden')
  assert.deepEqual(binding.money.map((entry) => entry.column), ['amount'])
  assert.deepEqual(applyBindings('made_up', { id: '1' }, { made_up: entity }).results, [])
})
