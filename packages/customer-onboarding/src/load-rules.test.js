import test from 'node:test'
import assert from 'node:assert/strict'
import { TEMPLATE_VERSION, VOCABULARY_TRANSITION_COLUMNS, convertRows } from './templates.js'
import { COLUMN_VOCABULARIES, resolveVocabulary } from '../../../src/contracts/vocabularies.js'

const student = (id, status, changes = {}) => ({ student_id: id, first_name: 'Ana', last_name: 'Lee', email: `${id}@college.example.edu`, program_code: 'CS', term_code: 'F26', status, ...changes })
const load = (entity, rows, options = {}) => convertRows({ entity, rows, ...options })

test('a load names the template version, whether it stopped or ran', () => {
  assert.equal(load('students', [student('S1', 'active')]).templateVersion, TEMPLATE_VERSION)
  const stopped = load('students', [{ student_id: 'S1' }])
  assert.equal(stopped.ok, false)
  assert.equal(stopped.templateVersion, TEMPLATE_VERSION)
})

test('a legacy spelling, a label or another case loads as the canonical id, and the report counts each kind of respelling', () => {
  const done = load('students', [student('S1', 'Active'), student('S2', 'LOA'), student('S3', 'On Leave'), student('S4', 'leave-of-absence'), student('S5', ' active ')])
  assert.equal(done.ok, true)
  assert.deepEqual(done.accepted.map((row) => row.status), ['active', 'leave-of-absence', 'leave-of-absence', 'leave-of-absence', 'active'])
  assert.deepEqual(done.vocabulary.respelled, { id: 1, label: 0, legacy: 2, total: 3 }, 'Active is another case of the id; loa and on leave are legacy spellings; an exact id and a trimmed id are not respellings')
  assert.equal(done.vocabulary.recognised, 5)
  assert.equal(done.vocabulary.quarantined, 0)
  assert.equal(done.vocabulary.byVocabulary['student-status'].recognised, 5)
  const hybrid = load('sections', [{ term_code: 'F26', course_code: 'C1', section_code: '1', delivery_mode: 'face to face' }, { term_code: 'F26', course_code: 'C1', section_code: '2', delivery_mode: 'Blended' }])
  assert.deepEqual(hybrid.accepted.map((row) => row.delivery_mode), ['in_person', 'hybrid'])
  const level = load('programs', [{ program_code: 'P1', title: 'Nursing', level: 'Associate degree' }])
  assert.equal(level.accepted[0].level, 'associate')
  assert.deepEqual(level.vocabulary.respelled, { id: 0, label: 1, legacy: 0, total: 1 }, 'a label that differs from the id is a label match')
})

test('a column that already had a list of allowed words still rejects an unlisted word, and counts it as quarantined', () => {
  const rows = [{ ledger_id: 'L1', student_id: 'S1', term_code: 'F26', kind: 'bogus', amount: '10.00', posted_date: '2026-09-01' }, { ledger_id: 'L2', student_id: 'S1', term_code: 'F26', kind: 'Payment', amount: '10.00', posted_date: '2026-09-01' }]
  const done = load('charges', rows)
  assert.deepEqual(done.rejected, [{ row: 1, errors: [{ column: 'kind', code: 'bad_value' }] }])
  assert.equal(done.accepted[0].kind, 'payment')
  assert.deepEqual([done.vocabulary.recognised, done.vocabulary.quarantined, done.vocabulary.byReason.unrecognised], [1, 1, 1])
  assert.equal(JSON.stringify(done).includes('bogus'), false, 'the rejected value is in no part of the result')
})

test('the columns that were free text keep loading a value the vocabulary does not list, as written, and the report flags it', () => {
  assert.deepEqual([...VOCABULARY_TRANSITION_COLUMNS].sort(), [
    'aid_awards.status', 'aid_verifications.status', 'compliance_attestations.status', 'compliance_obligations.cadence', 'compliance_obligations.status',
    'enrollments.status', 'id_credentials.card_status', 'id_credentials.photo_status', 'payment_plans.status', 'sap_reviews.status',
    'sections.delivery_mode', 'students.status', 'transcript_requests.status',
  ])
  const done = load('students', [student('S1', 'active'), student('S2', 'sleeping')])
  assert.equal(done.rejected.length, 0, 'nothing that loaded before stops loading')
  assert.equal(done.accepted[1].status, 'sleeping', 'the value is kept as written, never coerced')
  assert.deepEqual([done.vocabulary.mode, done.vocabulary.quarantined, done.vocabulary.loadedUnrecognised], ['transition', 1, 1])
  assert.equal(JSON.stringify(done.vocabulary).includes('sleeping'), false, 'the report counts the value and never repeats it')
  assert.equal(JSON.stringify(done.vocabulary.byVocabulary).includes('samples'), false)
})

test('enforce mode rejects the unlisted value on those columns too, as bad_value, with the row number', () => {
  const done = load('students', [student('S1', 'active'), student('S2', 'sleeping'), student('S3', 'Withdrawn')], { vocabularyMode: 'enforce' })
  assert.deepEqual(done.rejected, [{ row: 2, errors: [{ column: 'status', code: 'bad_value' }] }])
  assert.deepEqual(done.accepted.map((row) => row.status), ['active', 'withdrawn'])
  assert.equal(done.vocabulary.mode, 'enforce')
  assert.deepEqual([done.vocabulary.quarantined, done.vocabulary.loadedUnrecognised], [1, 0])
})

test('an open vocabulary keeps a value it does not list, and counts it as unlisted', () => {
  assert.equal(resolveVocabulary(COLUMN_VOCABULARIES['programs.level']).mode, 'open')
  const done = load('programs', [{ program_code: 'P1', title: 'Welding', level: 'Bachelor' }, { program_code: 'P2', title: 'Pottery', level: 'badge' }])
  assert.deepEqual(done.accepted.map((row) => row.level), ['bachelor', 'badge'])
  assert.deepEqual([done.vocabulary.recognised, done.vocabulary.unlisted, done.vocabulary.quarantined], [1, 1, 0])
})

test('money loads as dollars as before and as exact integer minor units with the currency', () => {
  const rows = [
    { ledger_id: 'L1', student_id: 'S1', term_code: 'F26', kind: 'charge', amount: '1250.50', posted_date: '2026-09-01' },
    { ledger_id: 'L2', student_id: 'S1', term_code: 'F26', kind: 'charge', amount: '10', posted_date: '2026-09-01' },
    { ledger_id: 'L3', student_id: 'S1', term_code: 'F26', kind: 'charge', amount: '0.10', posted_date: '2026-09-01' },
    { ledger_id: 'L4', student_id: 'S1', term_code: 'F26', kind: 'charge', amount: '1.005', posted_date: '2026-09-01' },
    { ledger_id: 'L5', student_id: 'S1', term_code: 'F26', kind: 'charge', amount: '2.100', posted_date: '2026-09-01' },
  ]
  const done = load('charges', rows)
  assert.deepEqual(done.accepted.map((row) => [row.amount, row.amount_minor, row.currency]), [[1250.5, 125050, 'USD'], [10, 1000, 'USD'], [0.1, 10, 'USD'], [2.1, 210, 'USD']])
  assert.deepEqual(done.rejected, [{ row: 4, errors: [{ column: 'amount', code: 'too_many_decimals' }] }], 'more than two decimals is rejected, with its row number')
  assert.deepEqual(done.money, { currency: 'USD', columns: ['amount'], converted: 4, rejected: 1 })
  assert.ok(done.accepted.every((row) => Number.isInteger(row.amount_minor)))
})

test('money rejects what cannot be converted exactly, and keeps the rules each column already had', () => {
  const charge = (amount) => ({ ledger_id: `L-${amount}`, student_id: 'S1', term_code: 'F26', kind: 'charge', amount, posted_date: '2026-09-01' })
  const done = load('charges', ['-5.00', '1,000.00', '1e3', '12345678901234567890', '0.00', '5.0'].map(charge))
  assert.deepEqual(done.rejected.map((item) => [item.row, item.errors[0].code]), [[1, 'out_of_range'], [2, 'bad_number'], [3, 'bad_number'], [4, 'out_of_range']], 'a charge is never negative; separators, exponents and huge values are refused')
  assert.deepEqual(done.accepted.map((row) => row.amount_minor), [0, 500])
  // An award has no minimum today, so a negative award (a reversal) still loads, exactly.
  const award = load('aid_awards', [{ student_id: 'S1', term_code: 'F26', award_type: 'grant', amount: '-50.25', status: 'offered' }])
  assert.deepEqual([award.accepted[0].amount, award.accepted[0].amount_minor], [-50.25, -5025])
  const plan = load('payment_plans', [{ student_id: 'S1', term_code: 'F26', installments: '4', paid_installments: '1', installment_amount: '1250.00', status: 'active' }])
  assert.equal(plan.accepted[0].installment_amount_minor, 125000)
  assert.equal(plan.accepted[0].installments, 4, 'a count is not money and has no minor units')
  assert.equal(Object.hasOwn(plan.accepted[0], 'installments_minor'), false)
})

test('a column with no amount carries no minor units or currency, and a row without a value carries none', () => {
  const done = load('refunds', [{ refund_id: 'R1', student_id: 'S1', amount: '5.00', status: 'requested', requested_date: '2026-09-01' }])
  assert.equal(done.accepted[0].amount_minor, 500)
  const grades = load('grades', [{ student_id: 'S1', term_code: 'F26', course_code: 'C1', credits: '3', grade: 'A' }])
  assert.equal(Object.hasOwn(grades.accepted[0], 'currency'), false)
  assert.equal(grades.money.converted, 0)
})

test('the report never carries a value: not a status, not an amount, not a name', () => {
  const rows = [student('S1', 'sleeping', { first_name: 'Zebulon' }), student('S2', 'Active'), { ledger_id: 'x' }]
  const done = load('students', rows)
  const text = JSON.stringify({ vocabulary: done.vocabulary, money: done.money, summary: done.summary, rejected: done.rejected, resolution: done.resolution })
  for (const secret of ['sleeping', 'Zebulon', 'S1@', 'college.example.edu']) assert.equal(text.includes(secret), false, secret)
})
