import test from 'node:test'
import assert from 'node:assert/strict'
import { createPolicy, findPolicyConflicts, validatePolicy, validatePolicyMetadata, validatePolicyRequirement } from './policy.js'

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

test('symbolic and logical operators are accepted for policy conditions', () => {
  const policy = createPolicy({
    ...base,
    approverRole: 'registrar',
    metadata: {
      schemaVersion: '2026-12-04.policy-inventory.v1',
      institutionId: 'college',
      organizationIds: ['college'],
      includeDescendants: true,
      ownerId: 'registrar',
      workspaceIds: ['records'],
      moduleIds: ['records'],
      categories: ['privacy'],
      frameworks: ['ferpa'],
      jurisdictions: ['us'],
      roles: ['registrar'],
      populations: ['students'],
      dataClasses: ['directory'],
      duration: 'ongoing',
      enforcement: 'mapped',
      reviewBy: '2027-01-01',
      timezone: 'UTC',
      sources: [{ id: 'src', reference: 'source://approved', section: '1.2', approvedBy: 'gc' }],
      relationship: { mode: 'accumulate' },
      allowOverride: false,
      ruleMappings: [],
    },
    conditions: [{ operator: 'AND', conditions: [
      { source: { path: 'request.amount' }, operator: '>', value: 100 },
      { operator: 'NOT', condition: { source: { path: 'request.channel' }, operator: '=', value: 'manual' } },
      { source: { path: 'request.type' }, operator: 'IN', value: ['transfer', 'release'] },
    ] }],
  })
  assert.deepEqual(validatePolicy(policy), [])
})

test('institution authority policies must include descendant inheritance metadata', () => {
  const policy = createPolicy({
    ...base,
    approverRole: 'registrar',
    authority: 'institution',
    metadata: {
      schemaVersion: '2026-12-04.policy-inventory.v1',
      institutionId: 'college',
      organizationIds: ['college'],
      includeDescendants: false,
      ownerId: 'registrar',
      workspaceIds: ['records'],
      moduleIds: ['records'],
      categories: ['privacy'],
      frameworks: ['ferpa'],
      jurisdictions: ['us'],
      roles: ['registrar'],
      populations: ['students'],
      dataClasses: ['directory'],
      duration: 'ongoing',
      enforcement: 'mapped',
      reviewBy: '2027-01-01',
      timezone: 'UTC',
      sources: [{ id: 'src', reference: 'source://approved', section: '1.2', approvedBy: 'gc' }],
      relationship: { mode: 'accumulate' },
      allowOverride: false,
      ruleMappings: [],
    },
  })
  assert.ok(validatePolicy(policy).some((message) => message.includes('includeDescendants=true')))
})

test('conflicting policies in overlapping workflow scope are reported', () => {
  const metadata = {
    schemaVersion: '2026-12-04.policy-inventory.v1',
    institutionId: 'college',
    organizationIds: ['campus-north'],
    includeDescendants: true,
    ownerId: 'registrar',
    workspaceIds: ['records'],
    moduleIds: ['records'],
    categories: ['privacy'],
    frameworks: ['ferpa'],
    jurisdictions: ['us'],
    roles: ['registrar'],
    populations: ['students'],
    dataClasses: ['directory'],
    duration: 'ongoing',
    enforcement: 'mapped',
    reviewBy: '2027-01-01',
    timezone: 'UTC',
    sources: [{ id: 'src', reference: 'source://approved', section: '1.2', approvedBy: 'gc' }],
    relationship: { mode: 'accumulate' },
    allowOverride: false,
    ruleMappings: [],
  }
  const conditions = [{ source: { path: 'request.amount' }, operator: 'gte', value: 1000 }]
  const allow = createPolicy({ ...base, id: 'allow-1', kind: 'eligibility', effect: 'allow', approverRole: null, appliesTo: { workUnitIds: ['records.release'] }, conditions, metadata })
  const deny = createPolicy({ ...base, id: 'deny-1', kind: 'eligibility', effect: 'deny', approverRole: null, appliesTo: { workUnitIds: ['records.release'] }, conditions, metadata })
  const conflicts = findPolicyConflicts([allow, deny])
  assert.equal(conflicts.length, 1)
  assert.deepEqual(conflicts[0].policyIds.sort(), ['allow-1', 'deny-1'])
})
