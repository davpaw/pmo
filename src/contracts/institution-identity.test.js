import test from 'node:test'
import assert from 'node:assert/strict'
import { INSTITUTION_ENV, institutionIdentity, validateInstitutionIdentity } from './institution-identity.js'
test('institution identity uses public, bounded settings and keeps distinct college ids distinct', () => {
 assert.deepEqual(INSTITUTION_ENV, { id: 'HIGHERED_INSTITUTION_ID', displayName: 'HIGHERED_INSTITUTION_NAME' })
 const first = institutionIdentity({ id: ' college-a ', displayName: ' College A ' })
 assert.deepEqual(first, { identity: { id: 'college-a', displayName: 'College A' }, errors: [] })
 assert.notEqual(first.identity.id, institutionIdentity({ id: 'college-b', displayName: 'College A' }).identity.id)
 assert.deepEqual(validateInstitutionIdentity({ id: 'college-a', displayName: 'Université de Montréal' }), [])
 for (const id of [123, {}, '', 'College-A', '../college', 'a b', 'a'.repeat(81)]) assert.ok(institutionIdentity({ id, displayName: 'College' }).errors.length)
 for (const displayName of [123, {}, '', 'a\nsecond line', 'a'.repeat(121)]) assert.ok(institutionIdentity({ id: 'college', displayName }).errors.length)
 assert.ok(validateInstitutionIdentity(null).length)
})
