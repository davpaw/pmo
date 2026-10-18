import test from 'node:test'
import assert from 'node:assert/strict'
import { createPolicy } from '../../../src/contracts/policy.js'
import { createProposal } from '../../../src/contracts/proposal.js'
import { evaluateCondition, evaluatePolicies, explainDecision } from './evaluate.js'

const NOW = '2026-10-17T12:00:00Z'
const proposalFor = (workUnitId, payload = {}) => createProposal({
  intentId: 'intent-1', agentId: 'advising-agent', rationale: 'test', steps: [{ workUnitId, payload }],
})
const policy = (overrides) => createPolicy({ effectiveFrom: '2026-10-01', explanation: 'Test policy.', ...overrides })
const PLAN = 'highered.academics.academic-plan'
const PAYMENT = 'highered.finances.payment'
const context = { subject: { id: 'stu-1' }, actor: { id: 'advising-agent', roles: [] } }

const raiseAutonomy = policy({ id: 'raise', kind: 'autonomy', effect: 'allow', appliesTo: { moduleIds: ['academics', 'finances'] } })

test('with no policies, proposal steps fail closed to recommend-only', () => {
  const decision = evaluatePolicies({ policies: [], proposal: proposalFor(PLAN), context, now: NOW })
  assert.equal(decision.outcome, 'recommend_only')
  assert.equal(decision.executable, false)
  assert.deepEqual(decision.recommendOnlySteps, [0])
})

test('an autonomy policy raises a step to approval-gated execution, never past approval', () => {
  const proposal = proposalFor(PLAN)
  const pending = evaluatePolicies({ policies: [raiseAutonomy], proposal, context, now: NOW })
  assert.equal(pending.outcome, 'require_approval')
  assert.equal(pending.executable, false)
  assert.equal(pending.requiredApprovals[0].policyId, 'default.requires_approval')

  const approved = evaluatePolicies({
    policies: [raiseAutonomy], proposal, now: NOW,
    context: { ...context, approvals: [{ actorId: 'adv-1', role: 'advisor', roles: ['advisor'] }] },
  })
  assert.equal(approved.outcome, 'require_approval')
  assert.equal(approved.approvalsSatisfied, true)
  assert.equal(approved.executable, true)
})

test('approval thresholds apply only when the action crosses them and name the approver role', () => {
  const threshold = policy({
    id: 'spend-50k', kind: 'approval_threshold', effect: 'require_approval', approverRole: 'controller',
    appliesTo: { workUnitIds: [PAYMENT] }, conditions: [{ source: { path: 'action.amount' }, operator: 'gte', value: 50000 }],
    explanation: 'Amounts of $50,000 or more need controller approval.',
  })
  const small = evaluatePolicies({ policies: [raiseAutonomy, threshold], proposal: proposalFor(PAYMENT, { amount: 1200 }), context, now: NOW })
  assert.equal(small.requiredApprovals[0].role, null)
  const large = evaluatePolicies({ policies: [raiseAutonomy, threshold], proposal: proposalFor(PAYMENT, { amount: 60000 }), context, now: NOW })
  assert.equal(large.requiredApprovals[0].role, 'controller')
  assert.ok(explainDecision(large).some((line) => line.includes('controller')))

  const wrongRole = evaluatePolicies({
    policies: [raiseAutonomy, threshold], proposal: proposalFor(PAYMENT, { amount: 60000 }), now: NOW,
    context: { ...context, approvals: [{ actorId: 'adv-1', role: 'advisor' }] },
  })
  assert.equal(wrongRole.executable, false)
})

test('a trigger with a missing fact denies, while a requirement with missing evidence is treated as unmet', () => {
  const trigger = policy({
    id: 'needs-amount', kind: 'approval_threshold', effect: 'require_approval', approverRole: 'controller',
    conditions: [{ source: { path: 'action.amount' }, operator: 'gte', value: 50000 }],
  })
  const denied = evaluatePolicies({ policies: [trigger], proposal: proposalFor(PAYMENT), context, now: NOW })
  assert.equal(denied.outcome, 'deny')
  assert.equal(denied.denials[0].code, 'FACTS_MISSING')

  const requirement = policy({
    id: 'needs-gpa', kind: 'eligibility', effect: 'deny', appliesWhen: 'conditions_unmet',
    conditions: [{ source: { path: 'student.gpa' }, operator: 'gte', value: 2 }], explanation: 'GPA of 2.0 is required.',
  })
  const unmet = evaluatePolicies({ policies: [requirement], proposal: proposalFor(PLAN), context, now: NOW })
  assert.equal(unmet.outcome, 'deny')
  assert.equal(unmet.denials[0].code, 'POLICY_DENIED')
  const met = evaluatePolicies({ policies: [requirement, raiseAutonomy], proposal: proposalFor(PLAN), context: { ...context, student: { gpa: 3.1 } }, now: NOW })
  assert.equal(met.outcome, 'require_approval')
})

test('consent is required until its scope is on record, and deny outranks other outcomes', () => {
  const consent = policy({
    id: 'ferpa-share', kind: 'consent', effect: 'require_consent', consentScope: 'ferpa:share-with-parent',
    appliesTo: { moduleIds: ['academics'] }, explanation: 'Sharing academic plans needs student consent.',
  })
  const missing = evaluatePolicies({ policies: [consent, raiseAutonomy], proposal: proposalFor(PLAN), context, now: NOW })
  assert.equal(missing.outcome, 'require_consent')
  assert.deepEqual(missing.requiredConsents, ['ferpa:share-with-parent'])
  const given = evaluatePolicies({ policies: [consent, raiseAutonomy], proposal: proposalFor(PLAN), context: { ...context, consent: { scopes: ['ferpa:share-with-parent'] } }, now: NOW })
  assert.equal(given.outcome, 'require_approval')

  const deny = policy({ id: 'freeze', kind: 'time_window', effect: 'deny', appliesTo: { moduleIds: ['academics'] }, explanation: 'Plans are frozen during grading.' })
  assert.equal(evaluatePolicies({ policies: [consent, deny], proposal: proposalFor(PLAN), context, now: NOW }).outcome, 'deny')
})

test('AI recommend-only policy overrides an autonomy raise', () => {
  const recommendOnly = policy({
    id: 'no-ai-grade-change', kind: 'autonomy', effect: 'recommend_only', appliesTo: { moduleIds: ['academics'] },
    explanation: 'AI may recommend this decision but may not execute it.',
  })
  const decision = evaluatePolicies({ policies: [raiseAutonomy, recommendOnly], proposal: proposalFor(PLAN), context, now: NOW })
  assert.equal(decision.outcome, 'recommend_only')
  assert.ok(explainDecision(decision).some((line) => line.includes('may not execute')))
})

test('separation-of-duties rejects a conflicted approver and accepts an independent one', () => {
  const noSelfApproval = policy({
    id: 'no-self-approval', kind: 'separation_of_duties', effect: 'deny',
    conditions: [{ source: { path: 'actor.id' }, operator: 'equals', valueFrom: { path: 'subject.id' } }],
    explanation: 'A subject may not approve their own request.',
  })
  const run = (approvals) => evaluatePolicies({ policies: [raiseAutonomy, noSelfApproval], proposal: proposalFor(PLAN), context: { ...context, approvals }, now: NOW })
  const self = run([{ actorId: 'stu-1', role: 'student' }])
  assert.equal(self.executable, false)
  assert.equal(self.requiredApprovals[0].rejected[0].policyId, 'no-self-approval')
  assert.equal(run([{ actorId: 'stu-1' }, { actorId: 'adv-1' }]).requiredApprovals[0].satisfiedBy, 'adv-1')
})

test('policies outside their effective dates are ignored', () => {
  const future = policy({ id: 'future', kind: 'time_window', effect: 'deny', effectiveFrom: '2027-01-01', appliesTo: { moduleIds: ['academics'] } })
  const expired = policy({ id: 'expired', kind: 'time_window', effect: 'deny', effectiveUntil: '2026-10-10', appliesTo: { moduleIds: ['academics'] } })
  const decision = evaluatePolicies({ policies: [future, expired, raiseAutonomy], proposal: proposalFor(PLAN), context, now: NOW })
  assert.equal(decision.outcome, 'require_approval')
  assert.deepEqual(decision.policyVersions.map((entry) => entry.id), ['raise'])
})

test('invalid policies and unregistered work units deny', () => {
  const broken = { ...policy({ id: 'broken', kind: 'eligibility', effect: 'deny' }), explanation: '' }
  assert.equal(evaluatePolicies({ policies: [broken], proposal: proposalFor(PLAN), context, now: NOW }).denials[0].code, 'POLICY_INVALID')
  const unknown = evaluatePolicies({ policies: [], proposal: proposalFor('highered.nope.nothing'), context, now: NOW })
  assert.equal(unknown.denials[0].code, 'UNREGISTERED_WORK_UNIT')
})

test('conditions compare numerically, by membership, and against other facts', () => {
  const facts = { a: { n: '12', term: 'fall', other: 12 } }
  assert.equal(evaluateCondition({ source: { path: 'a.n' }, operator: 'gte', value: 12 }, facts).status, 'met')
  assert.equal(evaluateCondition({ source: { path: 'a.n' }, operator: 'lte', value: 11 }, facts).status, 'unmet')
  assert.equal(evaluateCondition({ source: { path: 'a.term' }, operator: 'in', value: ['fall', 'spring'] }, facts).status, 'met')
  assert.equal(evaluateCondition({ source: { path: 'a.n' }, operator: 'equals', valueFrom: { path: 'a.other' } }, facts).status, 'met')
  assert.equal(evaluateCondition({ source: { path: 'a.none' }, operator: 'gte', value: 1 }, facts).status, 'missing')
  assert.equal(evaluateCondition({ source: { path: 'a.term' }, operator: 'gte', value: 1 }, facts).status, 'missing')
})
