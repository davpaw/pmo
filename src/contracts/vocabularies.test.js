import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CURRENCIES, MAX_VALUE_LENGTH, VOCABULARY_REGISTRY, VOCABULARY_REGISTRY_VERSION, COLUMN_VOCABULARIES,
  formatMoney, matchKey, normaliseValue, parseMoney, resolveVocabulary, summariseNormalisation, validateCalendarDate, validateMoment,
  validateRegistry, vocabularyIds,
} from './vocabularies.js'

test('the registry is versioned and sound: every id, label and legacy spelling is unambiguous within its code set', () => {
  assert.match(VOCABULARY_REGISTRY_VERSION, /vocabularies\.v\d+$/)
  assert.deepEqual(validateRegistry(), [])
  for (const id of Object.keys(VOCABULARY_REGISTRY)) {
    const vocab = resolveVocabulary(id)
    assert.ok(vocab.title && vocab.definition && vocab.values.length, id)
    for (const item of vocab.values) assert.equal(Object.isFrozen(item), true, `${id}.${item.id}`)
  }
})

test('the registry check catches a collision, a bad id and a missing definition', () => {
  const broken = {
    'bad-one': { id: 'bad-one', title: 't', mode: 'closed', definition: 'd', version: 1, values: [
      { id: 'active', label: 'Active', definition: 'x', deprecated: false, legacy: [], external: {} },
      { id: 'live', label: 'Live', definition: 'x', deprecated: false, legacy: ['ACTIVE'], external: {} },
      { id: 'Bad Id', label: 'B', definition: '', deprecated: false, legacy: [], external: {} },
    ] },
    other: { id: 'wrong', title: 't', mode: 'maybe', definition: 'd', version: 0, values: [] },
  }
  const problems = validateRegistry(broken).join('\n')
  assert.match(problems, /could mean active or live/)
  assert.match(problems, /value id is not well formed/)
  assert.match(problems, /needs a label and a definition/)
  assert.match(problems, /mode must be closed or open/)
  assert.match(problems, /has no values/)
})

test('values that a template already limits with oneOf keep exactly those ids, in order', () => {
  const ids = (name) => resolveVocabulary(name).values.map((item) => item.id)
  assert.deepEqual(ids('charge-kind'), ['charge', 'payment', 'aid', 'credit'])
  assert.deepEqual(ids('role-assignment-status'), ['active', 'pending-approval', 'expired', 'revoked'])
  assert.deepEqual(ids('hold-status'), ['active', 'released'])
  assert.deepEqual(ids('advising-kind'), ['primary', 'interim'])
  assert.deepEqual(ids('advising-status'), ['active', 'ended'])
  assert.deepEqual(ids('refund-status'), ['requested', 'approved', 'sent'])
  assert.deepEqual(ids('refund-method'), ['original-payment', 'bank-transfer', 'check'])
})

test('no code set maps to an external code the platform cannot name with certainty', () => {
  for (const id of Object.keys(VOCABULARY_REGISTRY)) for (const item of resolveVocabulary(id).values) assert.deepEqual(item.external, {}, `${id}.${item.id}`)
})

test('every column that points at a vocabulary points at one that exists, and no vocabulary is unused', () => {
  const used = new Set(Object.values(COLUMN_VOCABULARIES))
  for (const [column, id] of Object.entries(COLUMN_VOCABULARIES)) assert.ok(resolveVocabulary(id), `${column} -> ${id}`)
  assert.deepEqual([...used].sort(), vocabularyIds().sort())
})

test('matching ignores case, surrounding space and the difference between space, hyphen and underscore, and keeps the original', () => {
  for (const raw of ['active', 'ACTIVE', '  Active  ', 'Active\t']) {
    const result = normaliseValue('student-status', raw)
    assert.equal(result.ok, true)
    assert.equal(result.id, 'active')
    assert.equal(result.original, raw)
  }
  assert.equal(normaliseValue('role-assignment-status', 'Pending Approval').id, 'pending-approval')
  assert.equal(normaliseValue('role-assignment-status', 'pending_approval').id, 'pending-approval')
  assert.equal(normaliseValue('delivery-mode', 'In-Person').id, 'in_person')
  assert.equal(normaliseValue('delivery-mode', 'Face to face').id, 'in_person')
  assert.equal(normaliseValue('delivery-mode', 'Face to face').matchedBy, 'legacy')
  assert.equal(normaliseValue('enrollment-status', 'Registered').id, 'enrolled')
  assert.equal(normaliseValue('aid-award-status', 'Paid').id, 'disbursed')
  assert.equal(normaliseValue('aid-award-status', 'Pending').id, 'offered')
  assert.equal(normaliseValue('student-status', 'Graduated').matchedBy, 'id')
  assert.equal(normaliseValue('student-status', 'Leave of absence').matchedBy, 'id', 'the label and the id fold to one key')
})

test('case folding handles non-ASCII letters and compatibility forms', () => {
  assert.equal(matchKey('ＡＣＴＩＶＥ'), 'active', 'full-width letters fold to ASCII')
  assert.equal(normaliseValue('student-status', 'İnactive').ok, false, 'a dotted capital I does not fold to a plain i, so it is quarantined, not coerced')
  assert.equal(matchKey('École'), matchKey('ÉCOLE'))
  assert.equal(matchKey('école'), matchKey('école'), 'composed and decomposed forms match')
  assert.equal(normaliseValue('student-status', 'ＡＣＴＩＶＥ').id, 'active')
})

test('an unrecognised value in a closed code set is quarantined with a reason and never coerced', () => {
  for (const raw of ['Enrolled', 'Actve', 'active-ish', 'inactive status', '0', 'null']) {
    const result = normaliseValue('student-status', raw)
    if (raw === 'Enrolled') { assert.equal(result.ok, false); continue }
    assert.equal(result.ok, false, raw)
    assert.equal(result.quarantine.reason, 'unrecognised')
    assert.equal(result.quarantine.vocabulary, 'student-status')
    assert.equal(result.original, raw)
    assert.equal('id' in result, false, 'no id is offered for a value that did not match')
  }
})

test('empty, non-text, over-long and unknown-vocabulary values are quarantined, each with its own reason', () => {
  assert.equal(normaliseValue('student-status', '').quarantine.reason, 'empty')
  assert.equal(normaliseValue('student-status', '   ').quarantine.reason, 'empty')
  assert.equal(normaliseValue('student-status', null).quarantine.reason, 'empty')
  assert.equal(normaliseValue('student-status', undefined).quarantine.reason, 'empty')
  assert.equal(normaliseValue('student-status', 1).quarantine.reason, 'not_text')
  assert.equal(normaliseValue('student-status', true).quarantine.reason, 'not_text')
  assert.equal(normaliseValue('student-status', { id: 'active' }).quarantine.reason, 'not_text')
  assert.equal(normaliseValue('student-status', 'a'.repeat(MAX_VALUE_LENGTH + 1)).quarantine.reason, 'too_long')
  assert.equal(normaliseValue('no-such-set', 'active').quarantine.reason, 'unknown_vocabulary')
  assert.equal(normaliseValue(undefined, 'active').quarantine.reason, 'unknown_vocabulary')
})

test('lookups never read inherited properties, so prototype names are just text', () => {
  for (const name of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'prototype']) {
    assert.equal(resolveVocabulary(name), null, name)
    assert.equal(normaliseValue(name, 'active').quarantine.reason, 'unknown_vocabulary', name)
    assert.equal(normaliseValue('student-status', name).quarantine.reason, 'unrecognised', name)
    assert.equal(normaliseValue('hold-type', name).unlisted, true, `${name} is plain text in an open code set`)
  }
  assert.equal(Object.prototype.polluted, undefined)
})

test('an open code set accepts any text as written and counts the unlisted ones for review', () => {
  const listed = normaliseValue('hold-type', 'Financial')
  assert.deepEqual([listed.ok, listed.id, listed.unlisted], [true, 'financial', false])
  const unlisted = normaliseValue('hold-type', 'Library fines')
  assert.deepEqual([unlisted.ok, unlisted.id, unlisted.unlisted, unlisted.original], [true, null, true, 'Library fines'])
  assert.equal(normaliseValue('aid-award-type', 'Pell Grant').unlisted, true)
  assert.equal(normaliseValue('aid-award-type', 'Work Study').id, 'work-study')
  assert.equal(normaliseValue('hold-type', '').quarantine.reason, 'empty', 'empty is still quarantined')
})

test('a load report counts what was recognised, unlisted and quarantined, and lists the distinct spellings, bounded', () => {
  const rows = [
    ['student-status', 'Active'], ['student-status', 'active'], ['student-status', 'Actve'], ['student-status', 'Actve'],
    ['student-status', ''], ['hold-type', 'Library fines'], ['hold-type', 'Financial'], ['student-status', 'x'.repeat(300)],
  ].map(([vocabulary, raw]) => ({ vocabulary, result: normaliseValue(vocabulary, raw) }))
  const summary = summariseNormalisation(rows, { sampleLimit: 2 })
  assert.equal(summary.total, 8)
  assert.equal(summary.recognised, 3)
  assert.equal(summary.unlisted, 1)
  assert.equal(summary.quarantined, 4)
  assert.deepEqual(summary.byReason, { unrecognised: 2, empty: 1, too_long: 1 })
  assert.deepEqual(summary.byVocabulary['student-status'].samples, ['Actve'], 'distinct, and an empty or over-long value is not copied whole')
  assert.equal(summary.byVocabulary['student-status'].quarantined, 4)
  assert.deepEqual(summary.byVocabulary['hold-type'].samples, ['Library fines'])
  const long = summariseNormalisation([{ vocabulary: 'student-status', result: normaliseValue('student-status', 'y'.repeat(MAX_VALUE_LENGTH + 50)) }])
  assert.equal(long.byVocabulary['student-status'].samples.length, 0, 'a value over the length limit is counted and never copied into the report')
  const clipped = summariseNormalisation([{ vocabulary: 'student-status', result: normaliseValue('student-status', 'z'.repeat(60)) }])
  assert.equal(clipped.byVocabulary['student-status'].samples[0].length, 41, 'a long sample is clipped')
})

// ---- money ----

test('decimal text converts to integer minor units exactly', () => {
  const cases = [['0', 0], ['0.00', 0], ['12', 1200], ['12.5', 1250], ['12.50', 1250], ['0.05', 5], ['1234.56', 123456], ['1,234.50', 123450], ['1,234,567', 123456700], ['  7.10  ', 710], ['0.1', 10]]
  for (const [text, minor] of cases) assert.deepEqual(parseMoney(text), { ok: true, minor, currency: 'USD' }, text)
  assert.deepEqual(parseMoney(12.5), { ok: true, minor: 1250, currency: 'USD' })
  assert.deepEqual(parseMoney('1.500'), { ok: true, minor: 150, currency: 'USD' }, 'trailing zeros are exact')
  assert.deepEqual(parseMoney('1000', { currency: 'JPY' }), { ok: true, minor: 1000, currency: 'JPY' })
  assert.deepEqual(parseMoney('1.234', { currency: 'KWD' }), { ok: true, minor: 1234, currency: 'KWD' })
})

test('a value that cannot be held exactly is rejected, never rounded', () => {
  assert.equal(parseMoney('1.005').reason, 'too_many_decimals')
  assert.equal(parseMoney('0.001').reason, 'too_many_decimals')
  assert.equal(parseMoney('1.5000000001').reason, 'too_many_decimals')
  assert.equal(parseMoney('1.5', { currency: 'JPY' }).reason, 'too_many_decimals')
  assert.equal(parseMoney(0.1 + 0.2).reason, 'too_many_decimals', '0.30000000000000004 is not an amount')
  assert.equal(parseMoney(1.005).reason, 'too_many_decimals')
  assert.equal(parseMoney(1e21).reason, 'exponent')
  assert.equal(parseMoney(1e-7).reason, 'exponent')
  assert.equal(parseMoney(Number.NaN).reason, 'invalid_number')
  assert.equal(parseMoney(Infinity).reason, 'invalid_number')
})

test('ambiguous separators, symbols, exponents and malformed text are rejected', () => {
  for (const text of ['1,00', '1,234', '12,34', '1.234,50', '1 234', '1 234.50', '$1.00', '1.00 USD', '1e3', '1E3', '1.5e2', '1..5', '1.2.3', '.5', '5.', '', '   ', 'abc', '1,2345.00', '1,23,456', ',123', '+5', '--5', '1_000']) {
    assert.equal(parseMoney(text).ok, false, JSON.stringify(text))
  }
  assert.equal(parseMoney('1,00').reason, 'ambiguous_separator')
  assert.equal(parseMoney('1,234').reason, 'ambiguous_separator')
  assert.equal(parseMoney('1.234,50').reason, 'ambiguous_separator')
  assert.equal(parseMoney('1e3').reason, 'exponent')
  assert.equal(parseMoney('').reason, 'empty')
  assert.equal(parseMoney(null).reason, 'empty')
  assert.equal(parseMoney({}).reason, 'not_text_or_number')
  assert.equal(parseMoney('1.00', { currency: 'XXX' }).reason, 'unknown_currency')
  assert.equal(parseMoney('1.00', { currency: '__proto__' }).reason, 'unknown_currency')
  assert.equal(parseMoney('1.00', { currency: 'constructor' }).reason, 'unknown_currency')
})

test('digits other than 0-9 are never read as numbers', () => {
  for (const text of ['١٢٣', '１２３', '१२३', '1２3', '12.٥٠']) assert.equal(parseMoney(text).ok, false, text)
  assert.equal(validateCalendarDate('２０２６-11-08').reason, 'not_iso')
  assert.equal(validateMoment('２０２６-11-08T15:30:00Z').reason, 'not_iso')
})

test('negative values need the column to allow them, and negative zero is never produced', () => {
  assert.equal(parseMoney('-5.00').reason, 'negative_not_allowed')
  assert.equal(parseMoney('-0.00').reason, 'negative_not_allowed')
  assert.equal(parseMoney('-0').reason, 'negative_not_allowed')
  assert.deepEqual(parseMoney('-5.25', { allowNegative: true }), { ok: true, minor: -525, currency: 'USD' })
  const zero = parseMoney('-0.00', { allowNegative: true })
  assert.equal(Object.is(zero.minor, 0), true, 'minus zero becomes plain zero')
})

test('a value beyond the safe integer range is rejected, with no silent loss of precision', () => {
  assert.deepEqual(parseMoney('90071992547409.91', { currency: 'USD' }).ok, true, 'exactly the largest safe count of cents')
  assert.equal(parseMoney('90071992547409.91').minor, Number.MAX_SAFE_INTEGER)
  assert.equal(parseMoney('90071992547409.92').reason, 'too_large')
  assert.equal(parseMoney('99999999999999999999.99').reason, 'too_large')
  assert.equal(parseMoney('9007199254740993', { currency: 'JPY' }).reason, 'too_large')
})

test('formatting minor units is exact and reverses parsing', () => {
  assert.equal(formatMoney(0), '0.00')
  assert.equal(formatMoney(5), '0.05')
  assert.equal(formatMoney(123456), '1234.56')
  assert.equal(formatMoney(-525), '-5.25')
  assert.equal(formatMoney(1000, 'JPY'), '1000')
  assert.equal(formatMoney(1234, 'KWD'), '1.234')
  assert.equal(formatMoney(Number.MAX_SAFE_INTEGER), '90071992547409.91')
  for (const text of ['0.00', '0.05', '12.30', '1234.56', '90071992547409.91']) assert.equal(formatMoney(parseMoney(text).minor), text)
  assert.throws(() => formatMoney(1.5), RangeError)
  assert.throws(() => formatMoney('100'), RangeError)
  assert.throws(() => formatMoney(100, 'XXX'), RangeError)
  assert.throws(() => formatMoney(100, 'constructor'), RangeError)
  assert.equal(Object.keys(CURRENCIES).every((code) => /^[A-Z]{3}$/.test(code)), true)
})

test('every dollar-and-cent amount in a load equals the integer sum of its parts, where floats would drift', () => {
  const parts = ['0.10', '0.20', '0.30', '19.99', '0.01', '1,000.07']
  const total = parts.reduce((sum, text) => sum + parseMoney(text).minor, 0)
  assert.equal(formatMoney(total), '1020.67')
  assert.notEqual(0.1 + 0.2, 0.3, 'the reason this registry exists')
  assert.equal(parseMoney('0.10').minor + parseMoney('0.20').minor, parseMoney('0.30').minor)
})

// ---- dates and moments ----

test('a calendar date is an ISO date with no time and no zone, and a real day', () => {
  assert.deepEqual(validateCalendarDate('2026-11-08'), { ok: true, date: '2026-11-08' })
  assert.deepEqual(validateCalendarDate(' 2024-02-29 '), { ok: true, date: '2024-02-29' }, 'a leap day')
  assert.equal(validateCalendarDate('2026-02-29').reason, 'not_a_date')
  assert.equal(validateCalendarDate('2100-02-29').reason, 'not_a_date')
  assert.equal(validateCalendarDate('2000-02-29').ok, true)
  assert.equal(validateCalendarDate('2026-13-01').reason, 'not_a_date')
  assert.equal(validateCalendarDate('2026-04-31').reason, 'not_a_date')
  assert.equal(validateCalendarDate('2026-11-08T00:00:00Z').reason, 'has_time_or_zone')
  assert.equal(validateCalendarDate('2026-11-08T00:00:00').reason, 'has_time_or_zone')
  assert.equal(validateCalendarDate('2026-11-08 10:00').reason, 'has_time_or_zone')
  for (const text of ['11/08/2026', '8 Nov 2026', '2026-1-8', '20261108', '2026/11/08']) assert.equal(validateCalendarDate(text).reason, 'not_iso', text)
  assert.equal(validateCalendarDate('').reason, 'empty')
  assert.equal(validateCalendarDate(null).reason, 'empty')
  assert.equal(validateCalendarDate(20261108).reason, 'not_text')
})

test('a moment in time has an explicit zone, and a date-time without one is rejected as ambiguous', () => {
  assert.deepEqual(validateMoment('2026-11-08T15:30:00Z'), { ok: true, instant: '2026-11-08T15:30:00Z', offset: '+00:00', original: '2026-11-08T15:30:00Z' })
  const shifted = validateMoment('2026-11-08T10:30:00-05:00')
  assert.equal(shifted.instant, '2026-11-08T15:30:00Z')
  assert.equal(shifted.offset, '-05:00')
  assert.equal(validateMoment('2026-11-08T21:00+05:30').instant, '2026-11-08T15:30:00Z')
  assert.equal(validateMoment('2026-11-08T15:30:00.123456Z').instant, '2026-11-08T15:30:00.123Z')
  assert.equal(validateMoment('2026-11-08T23:30:00-05:00').instant, '2026-11-09T04:30:00Z', 'crossing midnight changes the day in UTC')
  assert.equal(validateMoment('2026-11-08T15:30:00').reason, 'ambiguous_local_time')
  assert.equal(validateMoment('2026-11-08T15:30').reason, 'ambiguous_local_time')
  assert.equal(validateMoment('2026-11-08').reason, 'ambiguous_local_time', 'a bare date is not a moment')
  assert.equal(validateMoment('2026-11-08 15:30:00Z').reason, 'not_iso')
  assert.equal(validateMoment('11/08/2026 3:30 PM').reason, 'not_iso')
  assert.equal(validateMoment('2026-11-08T15:30:00+0530').reason, 'not_iso')
  assert.equal(validateMoment('2026-11-08T15:30:00 EST').reason, 'not_iso')
  assert.equal(validateMoment('2026-11-08T24:00:00Z').reason, 'not_a_moment')
  assert.equal(validateMoment('2026-11-08T15:60:00Z').reason, 'not_a_moment')
  assert.equal(validateMoment('2026-11-08T15:30:60Z').reason, 'not_a_moment')
  assert.equal(validateMoment('2026-02-30T15:30:00Z').reason, 'not_a_moment')
  assert.equal(validateMoment('0050-11-08T15:30:00Z').reason, 'not_a_moment')
  assert.equal(validateMoment('2026-11-08T15:30:00+15:00').reason, 'bad_offset')
  assert.equal(validateMoment('2026-11-08T15:30:00+14:30').reason, 'bad_offset')
  assert.equal(validateMoment('2026-11-08T15:30:00+05:60').reason, 'bad_offset')
  assert.equal(validateMoment('2026-11-08T15:30:00+14:00').ok, true)
  assert.equal(validateMoment('').reason, 'empty')
  assert.equal(validateMoment(undefined).reason, 'empty')
  assert.equal(validateMoment(1762616400).reason, 'not_text')
})
