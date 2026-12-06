import assert from 'node:assert/strict'
import test from 'node:test'
import { exactMinor } from './exact-money.js'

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
test('every amount the old code converted correctly gives the same cents, with negatives allowed', () => {
  const sample = [0, 0.01, 0.1, 19.99, 100, 1234.5, 4000, 1500.5, 99999.99]
  for (let cents = 0; cents <= 25000; cents += 1) sample.push(cents / 100)
  for (const amount of sample) {
    const old = Math.round(Number(amount) * 100)
    assert.equal(exactMinor(amount, { allowNegative: true }).minor, old, `number ${amount}`)
    assert.equal(exactMinor(String(amount), { allowNegative: true }).minor, old, `text ${amount}`)
  }
})
test('award amounts floating point gets wrong are refused with a reason; a reversal (negative) still loads as before', () => {
  const opts = { allowNegative: true }
  assert.deepEqual(exactMinor('1.005', opts), { ok: false, reason: 'too_many_decimals' })
  assert.deepEqual(exactMinor(0.1 + 0.2, opts), { ok: false, reason: 'too_many_decimals' })
  assert.deepEqual(exactMinor(1e21, opts), { ok: false, reason: 'exponent' })
  assert.deepEqual(exactMinor('1,00', opts), { ok: false, reason: 'ambiguous_separator' })
  assert.deepEqual(exactMinor('$5', opts), { ok: false, reason: 'invalid_number' })
  assert.deepEqual(exactMinor('', opts), { ok: false, reason: 'empty' })
  assert.deepEqual(exactMinor('-250.50', opts), { ok: true, minor: -25050 })
})

test('student-aid and finance-operations keep exact-money.js only as a re-export of this module', async () => {
  const { readFileSync } = await import('node:fs')
  for (const pkg of ['student-aid', 'finance-operations']) {
    const code = readFileSync(new URL(`../../packages/${pkg}/src/exact-money.js`, import.meta.url), 'utf8')
      .split('\n').filter((line) => line.trim() && !line.trim().startsWith('//'))
    assert.deepEqual(code, ["export * from '../../../src/contracts/exact-money.js'"], `${pkg}/src/exact-money.js must hold no logic`)
  }
})
