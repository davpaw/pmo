import assert from 'node:assert/strict'
import test from 'node:test'
import { evaluatePolicies } from '@highered/policy-engine'
import { COMPLIANCE_WORK_UNITS, createComplianceReadHandlers } from '@highered/compliance'
import { createPolicy } from './policy.js'
import { createProposal } from './proposal.js'
import { COMPLIANCE_POLICIES, COMPLIANCE_POLICY_IDS, validateCompliancePolicies } from './compliance-policies.js'
import { DESIGN_POLICIES } from './module-designs.js'

const NOW = '2026-10-21T10:00:00.000Z'
const NAMED = [
  ['highered.compliance.consent', 'registrar'],
  ['highered.compliance.incident', 'compliance-officer'],
  ['highered.compliance.evidence-export', 'compliance-officer'],
]

// Propose work is recommend-only until an autonomy policy lets the agent prepare it for approval; the approver comes from the policies under test.
const RAISE = createPolicy({ id: 'test.compliance-ai-may-prepare', kind: 'autonomy', effect: 'allow', effectiveFrom: '2026-01-01', explanation: 'AI may prepare compliance work.', appliesTo: { moduleIds: ['compliance'] } })

const decide = (workUnitId, approvals = [], subject = 'stu-1') => evaluatePolicies({
  policies: [RAISE, ...COMPLIANCE_POLICIES],
  proposal: createProposal({ intentId: 'intent-1', agentId: 'compliance-agent', rationale: 'test', steps: [{ workUnitId, payload: {} }] }),
  context: { subject: { id: subject }, actor: { id: 'compliance-agent', roles: [] }, approvals },
  now: NOW,
})
const approval = (actorId, role) => ({ actorId, role, roles: [role] })

test('the compliance policies are valid and are part of the design policies', () => {
  assert.deepEqual(validateCompliancePolicies(), [])
  assert.deepEqual(COMPLIANCE_POLICY_IDS.filter((id) => !DESIGN_POLICIES.some((item) => item.id === id)), [])
  assert.deepEqual(validateCompliancePolicies([COMPLIANCE_POLICIES[0], COMPLIANCE_POLICIES[0]]), [`duplicate policy id: ${COMPLIANCE_POLICIES[0].id}`])
})

for (const [workUnitId, role] of NAMED) {
  test(`only the ${role} clears ${workUnitId}`, () => {
    const pending = decide(workUnitId)
    assert.equal(pending.executable, false)
    assert.equal(pending.requiredApprovals[0].role, role)
    assert.notEqual(pending.requiredApprovals[0].policyId, 'default.requires_approval')

    const other = ['registrar', 'compliance-officer', 'it-administrator'].find((item) => item !== role)
    const wrong = decide(workUnitId, [approval('person-2', other)])
    assert.equal(wrong.executable, false)
    assert.equal(wrong.approvalsSatisfied, false)

    const right = decide(workUnitId, [approval('person-3', role)])
    assert.equal(right.approvalsSatisfied, true)
    assert.equal(right.executable, true)
  })

  test(`the subject cannot approve their own ${workUnitId}`, () => {
    const own = decide(workUnitId, [approval('person-3', role)], 'person-3')
    assert.equal(own.executable, false)
    assert.equal(own.approvalsSatisfied, false)
    assert.deepEqual(own.requiredApprovals[0].rejected.map((item) => item.policyId), ['compliance.subject-cannot-approve'])
  })
}

test('the compliance policy read unit finds the approver policies', () => {
  const read = createComplianceReadHandlers(undefined, { now: () => NOW })[COMPLIANCE_WORK_UNITS.policy]
  for (const [workUnitId] of NAMED) {
    const found = read({ query: { workUnitId } })
    assert.equal(found.found, true)
    assert.ok(found.policies.some((item) => COMPLIANCE_POLICY_IDS.includes(item.id) && item.effect === 'require_approval'))
  }
})
