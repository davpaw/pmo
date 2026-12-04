import test from 'node:test'
import assert from 'node:assert/strict'
import { createPolicy, POLICY_METADATA_VERSION, validatePolicy } from '../../../src/contracts/policy.js'
import { policyApplicability, policyInventory, policyStateAt } from './policy-inventory.js'
import { evaluatePolicies } from './evaluate.js'

const metadata = () => ({ schemaVersion: POLICY_METADATA_VERSION, institutionId: 'north', organizationIds: ['campus'], includeDescendants: true, ownerId: 'owner',
  workspaceIds: ['records'], moduleIds: ['records'], categories: ['privacy', 'security'], frameworks: ['ferpa'], jurisdictions: [], roles: [], populations: [], dataClasses: [],
  duration: 'ongoing', enforcement: 'mapped', reviewBy: '2027-01-01', timezone: 'UTC', sources: [{ id: 'source', reference: 'example://rule', section: '1', approvedBy: 'reviewer' }], relationship: { mode: 'accumulate' }, allowOverride: false })
const policy = (extra = {}) => createPolicy({ id: 'consent', effectiveFrom: '2026-01-01', kind: 'consent', effect: 'require_consent', consentScope: 'records-release', explanation: 'Consent required.', metadata: metadata(), ...extra })

test('inventory facets intersect, groups count identities once and effective dates use instants', () => {
  const result = policyInventory({ policies: [policy(), policy({ version: 2 })], filters: { category: 'privacy', framework: 'ferpa', module: 'records', groupBy: 'category' }, at: '2026-12-04' })
  assert.equal(result.total, 1)
  assert.equal(result.versions, 2)
  assert.equal(result.rows.find((r) => r.version === 1).inventory.state, 'superseded')
  assert.deepEqual(result.groups, { privacy: 1, security: 1 })
  assert.equal(policyInventory({ policies: [policy()], filters: { category: 'finance' } }).total, 0)
  const custom = policy(); custom.metadata.categories = ['constructor']
  assert.deepEqual(policyInventory({ policies: [custom], filters: { groupBy: 'category' } }).groups, { constructor: 1 })
  assert.equal(policyStateAt(policy({ effectiveFrom: '2026-12-04T05:00:00Z' }), '2026-12-04T00:00:00-05:00'), 'active')
  assert.equal(policyStateAt(policy({ effectiveUntil: '2026-12-04' }), '2026-12-04'), 'expired')
})

test('applicability explains inheritance and excludes other institutions without guessing missing context', () => {
  const p = policy()
  const scope = { institutionId: 'north', organizationId: 'department', ancestorIds: ['campus'], workspaceId: 'records', moduleId: 'records' }
  assert.equal(policyApplicability(p, scope).inherited, true)
  assert.equal(policyApplicability(p, { ...scope, institutionId: 'south' }).status, 'excluded')
  assert.equal(policyApplicability(p).status, 'unknown')
  assert.equal(policyApplicability(p, { ...scope, ancestorIds: [] }).status, 'excluded')
  assert.equal(policyApplicability({ ...p, metadata: undefined }).status, 'legacy')
})

test('runtime scope is evaluated by the same decision point and missing scope cannot authorize a read', () => {
  const workUnits = [{ id: 'read', moduleId: 'records', effect: 'read' }]
  const input = { policies: [policy()], workUnits, proposal: { steps: [{ workUnitId: 'read' }] }, now: '2026-12-04', context: { actor: { roles: ['student'] } } }
  assert.ok(evaluatePolicies(input).denials.some((entry) => entry.code === 'POLICY_SCOPE_MISSING'))
  const matching = evaluatePolicies({ ...input, context: { ...input.context, policyScope: { institutionId: 'north', organizationId: 'campus' } } })
  assert.equal(matching.outcome, 'require_consent')
  const narrative = policy(); narrative.metadata.enforcement = 'unmapped'
  assert.equal(evaluatePolicies({ ...input, policies: [narrative] }).requiredConsents.length, 0)
})

test('legacy contracts stay unchanged and incomplete or malformed new metadata is rejected', () => {
  const legacy = policy(); delete legacy.metadata
  assert.deepEqual(validatePolicy(legacy), [])
  assert.deepEqual(validatePolicy(policy()), [])
  for (const change of [{ schemaVersion: 'bad' }, { organizationIds: [] }, { sources: [] }, { reviewBy: '2027-02-30' }, { timezone: 'invalid-zone' }, { categories: ['privacy', 'privacy'] }]) {
    const invalid = policy(); Object.assign(invalid.metadata, change)
    assert.ok(validatePolicy(invalid).length)
  }
})
