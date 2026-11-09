import test from 'node:test'
import assert from 'node:assert/strict'

import {
  ADDRESS_TYPE,
  CODED_VALUE_TYPE,
  DICTIONARY_TYPE_IDS,
  DICTIONARY_TYPE_LIBRARY,
  DOCUMENT_REFERENCE_TYPE,
  EMAIL_TYPE,
  EXTERNAL_IDENTIFIER_TYPE,
  MONEY_TYPE,
  PERIOD_TYPE,
  PERSON_NAME_TYPE,
  PHONE_TYPE,
  dictionaryTypeFor,
  isE164Number,
  validateDictionaryType,
  validateDictionaryTypeLibrary,
  validateDictionaryTypeValue,
} from './dictionary-types.js'

test('the library defines the required reusable composite types and their ids', () => {
  assert.deepEqual(DICTIONARY_TYPE_IDS, ['person_name', 'address', 'phone', 'email', 'external_identifier', 'money', 'period', 'coded_value', 'document_reference'])
  assert.equal(dictionaryTypeFor('address').title, 'Postal address')
  assert.equal(dictionaryTypeFor('phone').id, 'phone')
  assert.equal(dictionaryTypeFor('money').parts[0].name, 'minor')
  assert.ok(validateDictionaryTypeLibrary().ok)
  assert.ok(DICTIONARY_TYPE_LIBRARY.some((item) => item.id === 'document_reference'))
})

test('the address type accepts non-US postal forms and keeps one preferred record', () => {
  const valid = {
    address_type: 'mailing',
    line1: '42 Rue de l’Université',
    line2: 'Appartement 3B',
    locality: 'Paris',
    region: 'Île-de-France',
    postal_code: '75001',
    country: 'FR',
    valid_from: '2024-01-01',
    valid_to: '2025-12-31',
    preferred: true,
    verified: true,
  }
  assert.equal(validateDictionaryTypeValue('address', valid).ok, true)
  assert.equal(validateDictionaryTypeValue('address', { ...valid, country: 'us' }).ok, false)
  assert.equal(validateDictionaryTypeValue('address', { ...valid, country: 'FR', address_type: 'other' }).ok, false)
  const candidate = {
    address_type: 'campus',
    line1: '100 Main St',
    locality: 'Boston',
    region: 'MA',
    postal_code: '02115',
    country: 'US',
    valid_from: '2025-01-01',
    preferred: false,
    verified: true,
  }
  const res = validateDictionaryTypeValue('address', candidate)
  assert.equal(res.ok, true)
  assert.equal(isE164Number('+14135550100'), true)
})

test('the phone type validates E.164 numbers and refuses invalid values with the reason', () => {
  const valid = {
    phone_type: 'mobile',
    number: '+14135550100',
    extension: '123',
    text_capable: true,
    verified: true,
  }
  assert.equal(validateDictionaryTypeValue('phone', valid).ok, true)
  const invalid = { ...valid, number: '+1' }
  const result = validateDictionaryTypeValue('phone', invalid)
  assert.equal(result.ok, false)
  assert.ok(result.errors.some((item) => item.path === 'number' && item.code === 'pattern'))
})

test('money is minor units with an ISO currency and the coded value keeps its vocabulary id', () => {
  assert.equal(validateDictionaryTypeValue('money', { minor: 12345, currency: 'USD' }).ok, true)
  assert.equal(validateDictionaryTypeValue('money', { minor: 12.5, currency: 'USD' }).ok, false)
  assert.equal(validateDictionaryTypeValue('money', { minor: 1200, currency: 'ZZZ' }).ok, false)
  assert.equal(validateDictionaryTypeValue('coded_value', { vocabulary: 'student-status', value: 'active', label: 'Active' }).ok, true)
})

test('the remaining composite types hold a valid, classified shape', () => {
  assert.equal(validateDictionaryType(PERSON_NAME_TYPE).length, 0)
  assert.equal(validateDictionaryType(ADDRESS_TYPE).length, 0)
  assert.equal(validateDictionaryType(PHONE_TYPE).length, 0)
  assert.equal(validateDictionaryType(EMAIL_TYPE).length, 0)
  assert.equal(validateDictionaryType(EXTERNAL_IDENTIFIER_TYPE).length, 0)
  assert.equal(validateDictionaryType(MONEY_TYPE).length, 0)
  assert.equal(validateDictionaryType(PERIOD_TYPE).length, 0)
  assert.equal(validateDictionaryType(CODED_VALUE_TYPE).length, 0)
  assert.equal(validateDictionaryType(DOCUMENT_REFERENCE_TYPE).length, 0)
  assert.equal(validateDictionaryTypeValue('document_reference', {
    system: 'sis',
    document_id: 'abc-123',
    document_type: 'transcript',
    uri: 'records/transcripts/abc-123.pdf',
    verified: true,
  }).ok, true)
})
