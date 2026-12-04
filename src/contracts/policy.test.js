import test from 'node:test'
import assert from 'node:assert/strict'
import { createPolicy, validatePolicy, validatePolicyMetadata, validatePolicyRequirement } from './policy.js'

const base = { id: 'test', title: 'Test', kind: 'approval_threshold', effect: 'require_approval', effectiveFrom: '2026-01-01', explanation: 'A person decides.' }
test('inventory extensions are opt-in and malformed metadata or unapproved requirement shapes are refused', () => {
  assert.equal(Object.hasOwn(createPolicy({ ...base, approverRole: 'registrar' }), 'metadata'), false)
  for (const value of [null, [], 'invalid', {}, { institutionId: 'north' }]) assert.ok(validatePolicyMetadata(value).length)
  assert.ok(validatePolicy(createPolicy({ ...base, approverRole: 'registrar', metadata: {} })).length)
  assert.ok(validatePolicyRequirement({ id: 'unapproved', approvedBy: null, approvedAt: null }).length)
})
test('multiple approvers are explicit, bounded and compatible with legacy single-role policies', () => {
  assert.deepEqual(validatePolicy(createPolicy({ ...base, approverRole: 'registrar' })), [])
  assert.deepEqual(validatePolicy(createPolicy({ ...base, approverRoles: ['registrar', 'scheduler'] })), [])
  for (const approverRoles of [null, [], ['registrar', 'registrar'], [''], 'registrar', Array.from({ length: 11 }, (_, i) => `role-${i}`)]) assert.ok(validatePolicy(createPolicy({ ...base, approverRoles })).length)
  assert.ok(validatePolicy(createPolicy({ ...base, approverRole: 'registrar', approverRoles: ['scheduler'] })).length)
})
test('exception flags are only valid on explicitly read-only policies', () => {
  const flag = { ...base, kind: 'eligibility', effect: 'flag', conditions: [{ source: { path: 'server.waitDays' }, operator: 'gt', value: 7 }] }
  assert.deepEqual(validatePolicy(createPolicy({ ...flag, appliesTo: { effects: ['read'] } })), [])
  for (const effects of [undefined, [], ['propose'], ['read', 'write']]) assert.ok(validatePolicy(createPolicy({ ...flag, appliesTo: { effects } })).length)
})

test('malformed condition containers return validation errors rather than throwing', () => {
  assert.ok(validatePolicy(null).length)
  for (const conditions of [{}, 'invalid', [null], [false]]) {
    assert.ok(validatePolicy({ ...createPolicy({ ...base, approverRole: 'registrar' }), conditions }).length)
  }
})
