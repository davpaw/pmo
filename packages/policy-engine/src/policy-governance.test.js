import test from 'node:test'
import assert from 'node:assert/strict'
import { createPolicy, POLICY_METADATA_VERSION } from '../../../src/contracts/policy.js'
import { evaluatePolicies } from './evaluate.js'
import { policyGovernanceErrors, policyRelationshipCycles } from './policy-governance.js'

const make = (id, changes = {}) => createPolicy({ id, kind: 'approval_threshold', effect: 'require_approval', approverRole: 'registrar', authority: 'institution', objective: 'Review governed work.', explanation: 'A reviewer decides.', effectiveFrom: '2026-01-01',
  metadata: { schemaVersion: POLICY_METADATA_VERSION, institutionId: 'north', organizationIds: ['campus', 'other-campus'], includeDescendants: true, ownerId: 'owner', workspaceIds: ['records'], moduleIds: ['records'], categories: ['internal'], frameworks: [], jurisdictions: [], roles: [], populations: [], dataClasses: [], duration: 'ongoing', enforcement: 'mapped', reviewBy: '2027-01-01', timezone: 'UTC', sources: [{ id: 'source', reference: 'example://rule', section: '1', approvedBy: 'reviewer' }], ruleMappings: [{ ruleId: id, sourceId: 'source', testIds: ['case'] }], relationship: { mode: 'accumulate' }, allowOverride: true }, ...changes })
const exception = () => {
  const p = make('exception', { effectiveFrom: '2026-12-04', effectiveUntil: '2026-12-05', effect: 'allow' })
  p.metadata.relationship = { mode: 'override', parentPolicyId: 'parent' }
  p.metadata.duration = 'temporary'; p.metadata.expiryPlan = 'Resume the parent rule at expiry.'
  p.metadata.exception = { parentPolicyId: 'parent', rationale: 'Reviewed finite exception.', compensatingControls: 'Independent office monitoring.', authority: 'institution', startsAt: p.effectiveFrom, expiresAt: p.effectiveUntil, organizationIds: ['campus'], subjectIds: ['synthetic-student'] }
  return p
}
const decide = (policies, { at = '2026-12-04T12:00:00Z', organizationId = 'campus', subjectId = 'synthetic-student' } = {}) => evaluatePolicies({ policies, now: at, workUnits: [{ id: 'read', moduleId: 'records', effect: 'read' }], proposal: { steps: [{ workUnitId: 'read' }] }, context: { actor: { roles: ['student'] }, subject: { id: subjectId }, policyScope: { institutionId: 'north', organizationId, ancestorIds: [] } } })

test('an explicit reviewed exception is limited by subject, organization and exact expiry boundaries', () => {
  const policies = [make('parent'), exception()]
  assert.deepEqual(policyGovernanceErrors(policies[1], policies[0]), [])
  assert.equal(decide(policies).outcome, 'allow')
  assert.equal(decide(policies, { subjectId: 'other-student' }).outcome, 'require_approval')
  assert.equal(decide(policies, { organizationId: 'other-campus' }).outcome, 'require_approval')
  assert.equal(decide(policies, { at: '2026-12-03T23:59:59Z' }).outcome, 'require_approval')
  assert.equal(decide(policies, { at: '2026-12-05T00:00:00Z' }).outcome, 'require_approval')
})

test('unpermitted safeguards, fabricated approvals and missing rule/test mappings are refused', () => {
  const parent = make('parent'); parent.metadata.allowOverride = false
  assert.equal(decide([parent, exception()]).outcome, 'deny')
  parent.metadata.allowOverride = true; parent.effect = 'deny'
  assert.ok(policyGovernanceErrors(exception(), parent).length)
  const p = exception(); p.metadata.exception.approvedBy = 'pretend-reviewer'
  assert.ok(policyGovernanceErrors(p, make('parent')).length)
  delete p.metadata.exception.approvedBy; p.metadata.ruleMappings = []
  assert.ok(policyGovernanceErrors(p, make('parent')).length)
})

test('override cycles cannot suppress their way to an unguarded read', () => {
  const a = make('a'), b = make('b')
  a.metadata.relationship = { mode: 'override', parentPolicyId: 'b' }
  b.metadata.relationship = { mode: 'override', parentPolicyId: 'a' }
  assert.deepEqual(policyRelationshipCycles([a, b]), [['a', 'b']])
  assert.equal(decide([a, b]).outcome, 'deny')
})
