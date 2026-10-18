import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateSatisfactoryAcademicProgress, createSapPolicy } from './sap.js'
import { createSapPolicyFacts, createSapSharedPolicies } from './sap-policies.js'
import { validatePolicy } from '../../../src/contracts/policy.js'
import { createProposal } from '../../../src/contracts/proposal.js'
import { evaluatePolicies } from '../../policy-engine/src/index.js'

const sapPolicy = createSapPolicy({
  id: 'undergrad-sap', title: 'Undergraduate SAP', effectiveFrom: '2026-08-01',
  requirements: [
    { id: 'gpa', label: 'Cumulative GPA', source: { kind: 'tier', tier: 'institution', metric: 'gpa' }, operator: 'gte', value: 2 },
    { id: 'pace', label: 'Credits passed', source: { kind: 'tier', tier: 'institution', metric: 'credits_passed' }, operator: 'gte', value: 12 },
    { id: 'major-progress', source: { kind: 'counter', counterId: 'major_core', metric: 'courses' }, operator: 'gte', value: 2 },
  ],
})
const proposal = createProposal({
  intentId: 'intent-1', agentId: 'financial-aid-agent', rationale: 'Accept the offered loan.',
  steps: [{ workUnitId: 'highered.student-aid.loan-decision', payload: { action: 'accept' } }],
})
const decide = (academicProgress, approvals = []) => evaluatePolicies({
  policies: createSapSharedPolicies(sapPolicy), proposal, now: '2026-10-17T00:00:00Z',
  context: { subject: { id: 'stu-1' }, actor: { id: 'financial-aid-agent', roles: [] }, approvals, ...createSapPolicyFacts(academicProgress) },
})

test('SAP requirements convert to valid shared policies', () => {
  const policies = createSapSharedPolicies(sapPolicy)
  assert.equal(policies.length, 3)
  for (const policy of policies) assert.deepEqual(validatePolicy(policy), [])
})

test('shared SAP policies route aid actions for review exactly when SAP reports needs_review', () => {
  const scenarios = [
    { tiers: { institution: { gpa: 2.4, credits_passed: 15 } }, counters: { major_core: { courses: 2 } } },
    { tiers: { institution: { gpa: 1.8, credits_passed: 15 } }, counters: { major_core: { courses: 2 } } },
    { tiers: { institution: { gpa: 2.4, credits_passed: 9 } }, counters: { major_core: { courses: 2 } } },
    { tiers: { institution: { gpa: 2.4, credits_passed: 15 } }, counters: { major_core: { courses: 1 } } },
    { tiers: { institution: { gpa: 2.4 } }, counters: { major_core: { courses: 2 } } }, // metric unavailable
  ]
  for (const academicProgress of scenarios) {
    const sap = calculateSatisfactoryAcademicProgress({ policy: sapPolicy, academicProgress })
    const reviewApprovals = decide(academicProgress).requiredApprovals.filter((item) => item.policyId !== 'default.requires_approval')
    assert.equal(reviewApprovals.length > 0, sap.status === 'needs_review', JSON.stringify(academicProgress))
    if (sap.status === 'needs_review') assert.equal(reviewApprovals[0].role, 'financial_aid_reviewer')
  }
})

test('an unmet SAP measure is satisfied only by a financial-aid reviewer', () => {
  const failing = { tiers: { institution: { gpa: 1.8, credits_passed: 15 } }, counters: { major_core: { courses: 2 } } }
  assert.equal(decide(failing, [{ actorId: 'adv-1', role: 'advisor' }]).approvalsSatisfied, false)
  assert.equal(decide(failing, [{ actorId: 'fa-1', role: 'financial_aid_reviewer' }]).approvalsSatisfied, true)
})
