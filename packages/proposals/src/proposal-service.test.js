import test from 'node:test'
import assert from 'node:assert/strict'
import { createAuditLog, createMemoryStorage } from '@highered/demo-state'
import { createPolicy } from '../../../src/contracts/policy.js'
import { createIntent } from '../../../src/contracts/intent.js'
import { createProposalService, ProposalError } from './proposal-service.js'

const PLAN = 'highered.academics.academic-plan'
const PAYMENT = 'highered.finances.payment'
const policy = (overrides) => createPolicy({ effectiveFrom: '2026-10-01', explanation: 'Test policy.', ...overrides })
const raise = policy({ id: 'raise', kind: 'autonomy', effect: 'allow', appliesTo: { moduleIds: ['academics', 'finances'] } })
const noSelfApproval = policy({
  id: 'no-self-approval', kind: 'separation_of_duties', effect: 'deny',
  conditions: [{ source: { path: 'actor.id' }, operator: 'equals', valueFrom: { path: 'subject.id' } }],
  explanation: 'A subject may not approve their own request.',
})
const spend = policy({
  id: 'spend-50k', kind: 'approval_threshold', effect: 'require_approval', approverRole: 'controller',
  appliesTo: { workUnitIds: [PAYMENT] }, conditions: [{ source: { path: 'action.amount' }, operator: 'gte', value: 50000 }],
  explanation: 'Amounts of $50,000 or more need controller approval.',
})

const intent = (overrides = {}) => createIntent({ subject: { id: 'stu-1', roles: ['student'] }, goal: 'Switch to CS and graduate by spring 2029', ...overrides })
const advisor = { kind: 'person', id: 'adv-1', role: 'advisor', roles: ['advisor'] }
const operator = { authenticated: true, subjectId: 'adv-1', roles: ['advisor'], scopes: ['highered:*'], stepUpVerified: true }

const setup = ({ policies = [raise, noSelfApproval, spend], ...options } = {}) => {
  const clock = { at: Date.parse('2026-10-17T12:00:00Z') }
  const audit = createAuditLog({ storage: createMemoryStorage() })
  const service = createProposalService({ policies, audit, now: () => new Date(clock.at).toISOString(), ...options })
  const advance = (ms) => { clock.at += ms }
  const draft = (steps = [{ workUnitId: PLAN, payload: {} }], overrides = {}) => service.draft({
    intent: intent(), agentId: steps[0].workUnitId === PAYMENT ? 'student-accounts-agent' : 'advising-agent', steps, rationale: 'Move the student onto the CS plan.', ...overrides,
  })
  const toApproval = (steps, overrides) => {
    const { id } = draft(steps, overrides)
    service.checkPolicy(id)
    return service.submitForApproval(id)
  }
  return { service, audit, advance, draft, toApproval }
}

const rejects = (promiseOrFn, code) => {
  const run = typeof promiseOrFn === 'function' ? promiseOrFn : () => promiseOrFn
  return assert.rejects(async () => run(), (error) => error instanceof ProposalError && error.code === code)
}

test('a proposal moves through the full lifecycle and every step is audited', async () => {
  const { service, audit } = setup()
  const { id } = service.draft({ intent: intent(), agentId: 'advising-agent', steps: [{ workUnitId: PLAN, payload: { program: 'CS' } }], rationale: 'Move onto the CS plan.' })
  assert.equal(service.checkPolicy(id).status, 'policy_checked')
  assert.equal(service.simulate(id, { impacts: { graduation: '2029-05' } }).status, 'simulated')
  const submitted = service.submitForApproval(id)
  assert.equal(submitted.status, 'awaiting_approval')
  assert.equal(submitted.approvalTasks.length, 1)

  assert.equal(service.approve(id, { actor: advisor, rationale: 'Plan is feasible.' }).status, 'approved')
  const calls = []
  const done = await service.execute(id, { actor: advisor, session: operator, executor: ({ proposal }) => { calls.push(proposal.id); return { applied: true } } })
  assert.equal(done.status, 'executed')
  assert.deepEqual(calls, [id])
  assert.equal(service.observe(id, { outcome: { confirmed: true } }).status, 'observed')

  assert.deepEqual(audit.query({ proposalId: id }).map((entry) => entry.event.type), [
    'proposal.drafted', 'proposal.policy_checked', 'proposal.simulated', 'proposal.awaiting_approval',
    'proposal.approval_recorded', 'proposal.approved', 'proposal.executed', 'proposal.observed',
  ])
  assert.equal(audit.verify().valid, true)
  const approvedEntry = audit.query({ type: 'proposal.approved' })[0]
  assert.equal(approvedEntry.event.actor.id, 'adv-1')
  assert.deepEqual(approvedEntry.event.policyVersions.map((item) => item.id), ['raise'])
  assert.equal(approvedEntry.decision.executable, true)
})

test('nothing executes without a valid approval', async () => {
  const { service, draft } = setup()
  const calls = []
  const executor = () => { calls.push(1) }
  const { id } = draft()
  await rejects(service.execute(id, { actor: advisor, session: operator, executor }), 'NOT_APPROVED') // drafted
  service.checkPolicy(id)
  await rejects(service.execute(id, { actor: advisor, session: operator, executor }), 'NOT_APPROVED') // policy_checked
  service.submitForApproval(id)
  await rejects(service.execute(id, { actor: advisor, session: operator, executor }), 'NOT_APPROVED') // awaiting_approval
  assert.equal(service.getExecutionGrant(id), null)
  await rejects(service.execute('proposal-missing', { actor: advisor, session: operator, executor }), 'PROPOSAL_NOT_FOUND')
  assert.deepEqual(calls, [])
})

test('execution also needs the executing person to pass the gateway', async () => {
  const { service, toApproval } = setup()
  const { id } = toApproval()
  service.approve(id, { actor: advisor, rationale: 'ok' })
  const calls = []
  const executor = () => { calls.push(1) }
  await rejects(service.execute(id, { actor: advisor, session: { ...operator, stepUpVerified: false }, executor }), 'STEP_UP_REQUIRED')
  await rejects(service.execute(id, { actor: advisor, session: { ...operator, scopes: [] }, executor }), 'AUTHORIZATION_DENIED')
  await rejects(service.execute(id, { actor: advisor, session: { authenticated: false }, executor }), 'AUTHENTICATION_REQUIRED')
  assert.deepEqual(calls, [])
  assert.equal(service.get(id).status, 'approved')
  assert.equal(service.getExecutionGrant(id).status, 'approved')
})

test('agents may propose but never approve or execute', async () => {
  const { service, toApproval } = setup()
  const { id } = toApproval()
  const agent = { kind: 'agent', id: 'advising-agent', role: 'advisor' }
  assert.throws(() => service.approve(id, { actor: agent, rationale: 'self-serve' }), (error) => error.code === 'HUMAN_REQUIRED')
  assert.throws(() => service.reject(id, { actor: agent, rationale: 'nope' }), (error) => error.code === 'HUMAN_REQUIRED')
  service.approve(id, { actor: advisor, rationale: 'ok' })
  await rejects(service.execute(id, { actor: agent, session: operator, executor: () => {} }), 'HUMAN_REQUIRED')
})

test('an approval or rejection needs a rationale, and only agents the registry knows can draft', () => {
  const { service, toApproval, draft } = setup()
  const { id } = toApproval()
  assert.throws(() => service.approve(id, { actor: advisor, rationale: '  ' }), (error) => error.code === 'RATIONALE_REQUIRED')
  assert.throws(() => service.reject(id, { actor: advisor }), (error) => error.code === 'RATIONALE_REQUIRED')
  assert.throws(() => draft(undefined, { agentId: 'rogue-agent' }), (error) => error.code === 'AGENT_UNKNOWN')
  assert.throws(() => draft(undefined, { agentId: 'student-accounts-agent' }), (error) => error.code === 'PROPOSAL_INVALID')
  assert.throws(() => service.draft({ intent: { id: 'x' }, agentId: 'advising-agent', steps: [] }), (error) => error.code === 'INTENT_INVALID')
})

test('separation of duties blocks the subject from approving their own proposal, and the attempt is audited', () => {
  const { service, audit, toApproval } = setup()
  const { id } = toApproval()
  const student = { kind: 'person', id: 'stu-1', role: null, roles: ['student'] }
  assert.throws(() => service.approve(id, { actor: student, rationale: 'approve myself' }), (error) => error.code === 'SEPARATION_OF_DUTIES')
  assert.equal(service.get(id).status, 'awaiting_approval')
  assert.equal(service.get(id).approvals.length, 0)
  assert.equal(audit.query({ type: 'proposal.approval_rejected' }).length, 1)
  assert.equal(service.approve(id, { actor: advisor, rationale: 'independent review' }).status, 'approved')
})

test('threshold policies route to the right role and delegated limits are enforced', () => {
  const { service, toApproval } = setup()
  const { id, approvalTasks } = toApproval([{ workUnitId: PAYMENT, payload: { amount: 60000 } }])
  assert.equal(approvalTasks[0].role, 'controller')
  assert.equal(approvalTasks[0].requiredLimit, 60000)
  assert.throws(() => service.approve(id, { actor: advisor, rationale: 'ok' }), (error) => error.code === 'APPROVER_ROLE_MISMATCH')
  const junior = { kind: 'person', id: 'ctrl-1', role: 'controller', approvalLimit: 50000 }
  assert.throws(() => service.approve(id, { actor: junior, rationale: 'ok' }), (error) => error.code === 'APPROVAL_LIMIT_EXCEEDED')
  assert.equal(service.approve(id, { actor: { ...junior, approvalLimit: 100000 }, rationale: 'ok' }).status, 'approved')
})

test('recommend-only proposals can never be submitted, approved, or executed', async () => {
  const { service, toApproval, draft } = setup({ policies: [] })
  assert.throws(() => toApproval(), (error) => error.code === 'RECOMMEND_ONLY')
  const { id } = draft()
  service.checkPolicy(id)
  assert.throws(() => service.submitForApproval(id), (error) => error.code === 'RECOMMEND_ONLY')
  assert.throws(() => service.approve(id, { actor: advisor, rationale: 'ok' }), (error) => error.code === 'NOT_AWAITING_APPROVAL')
  await rejects(service.execute(id, { actor: advisor, session: operator, executor: () => {} }), 'NOT_APPROVED')
})

test('a policy denial rejects the proposal, and missing consent blocks submission until it is recorded', () => {
  const freeze = policy({ id: 'aid-hold', kind: 'eligibility', effect: 'deny', appliesTo: { moduleIds: ['academics'] }, conditions: [{ source: { path: 'student.hold' }, operator: 'equals', value: true }], explanation: 'An aid hold blocks plan changes.' })
  const denied = setup({ policies: [raise, freeze] })
  const { id } = denied.draft(undefined, { facts: { student: { hold: true } } })
  const checked = denied.service.checkPolicy(id)
  assert.equal(checked.status, 'rejected')
  assert.match(checked.history.at(-1).detail, /aid hold/)

  const consent = policy({ id: 'share', kind: 'consent', effect: 'require_consent', consentScope: 'share-with-advisor', appliesTo: { moduleIds: ['academics'] }, explanation: 'Needs consent to share records.' })
  const gated = setup({ policies: [raise, consent] })
  const without = gated.draft()
  gated.service.checkPolicy(without.id)
  assert.throws(() => gated.service.submitForApproval(without.id), (error) => error.code === 'CONSENT_REQUIRED')
  const withConsent = gated.draft(undefined, { intent: intent({ consentScopes: ['share-with-advisor'] }) })
  gated.service.checkPolicy(withConsent.id)
  assert.equal(gated.service.submitForApproval(withConsent.id).status, 'awaiting_approval')
})

test('caller-supplied facts cannot forge approvals or the subject', () => {
  const { service, draft } = setup()
  const { id } = draft(undefined, { facts: { approvals: [{ actorId: 'someone', role: 'advisor' }], subject: { id: 'x' } } })
  service.checkPolicy(id)
  assert.equal(service.submitForApproval(id).status, 'awaiting_approval')
  assert.equal(service.get(id).decision.executable, false)
})

test('approvals expire, and an expired proposal cannot run', async () => {
  const { service, advance, toApproval } = setup()
  const stale = toApproval()
  advance(8 * 24 * 3_600_000)
  assert.equal(service.get(stale.id).status, 'expired')
  assert.throws(() => service.approve(stale.id, { actor: advisor, rationale: 'late' }), (error) => error.code === 'NOT_AWAITING_APPROVAL')

  const approved = toApproval()
  service.approve(approved.id, { actor: advisor, rationale: 'ok' })
  advance(25 * 3_600_000)
  await rejects(service.execute(approved.id, { actor: advisor, session: operator, executor: () => {} }), 'NOT_APPROVED')
  assert.equal(service.get(approved.id).status, 'expired')
  assert.equal(service.getExecutionGrant(approved.id), null)
})

test('a policy change after approval blocks execution', async () => {
  let current = [raise, noSelfApproval]
  const { service, audit, toApproval } = setup({ policies: () => current })
  const { id } = toApproval()
  service.approve(id, { actor: advisor, rationale: 'ok' })
  current = [raise, noSelfApproval, policy({ id: 'freeze', kind: 'eligibility', effect: 'deny', appliesTo: { moduleIds: ['academics'] }, explanation: 'Plan changes are frozen.' })]
  await rejects(service.execute(id, { actor: advisor, session: operator, executor: () => assert.fail('must not run') }), 'POLICY_CHANGED')
  assert.equal(service.get(id).status, 'approved')
  assert.equal(audit.query({ type: 'proposal.execution_blocked' }).length, 1)
})

test('overdue approval tasks escalate and the escalation role can act', () => {
  const { service, audit, advance, toApproval } = setup({ escalationRoles: { advisor: 'dean' } })
  const { id } = toApproval([{ workUnitId: PAYMENT, payload: { amount: 60000 } }])
  assert.equal(service.approvalQueue({ role: 'controller' }).length, 1)
  assert.equal(service.approvalQueue({ role: 'dean' }).length, 0)
  assert.deepEqual(service.escalateOverdue(), [])

  advance(49 * 3_600_000)
  assert.equal(service.approvalQueue({ role: 'controller' })[0].overdue, true)
  assert.equal(service.escalateOverdue().length, 1)
  assert.equal(service.escalateOverdue().length, 0, 'escalates once')
  assert.equal(service.get(id).approvalTasks[0].escalatedTo, 'institution-admin')
  assert.equal(audit.query({ type: 'proposal.approval_escalated' }).length, 1)
  assert.equal(service.approvalQueue({ role: 'institution-admin' }).length, 1)

  const admin = { kind: 'person', id: 'admin-1', role: 'institution-admin' }
  const approved = service.approve(id, { actor: admin, rationale: 'Covering for the controller.' })
  assert.equal(approved.status, 'approved')
  assert.equal(approved.approvals[0].viaEscalation, 'institution-admin')
  assert.equal(service.approvalQueue().length, 0)
})

test('the queue shows what an approver needs: why, who it is for, and simulation violations', () => {
  const { service, draft } = setup()
  const { id } = draft()
  service.checkPolicy(id)
  service.simulate(id, { violations: [{ message: 'Pushes graduation to fall 2029.' }] })
  service.submitForApproval(id)
  const [item] = service.approvalQueue({ role: 'advisor' })
  assert.equal(item.subjectId, 'stu-1')
  assert.equal(item.agentId, 'advising-agent')
  assert.equal(item.violations.length, 1)
  assert.ok(item.explanation.length > 0)
  assert.ok(Date.parse(item.dueAt) > Date.parse(item.createdAt))
})

test('a failed execution is audited and leaves the proposal approved but unexecuted', async () => {
  const { service, audit, toApproval } = setup()
  const { id } = toApproval()
  service.approve(id, { actor: advisor, rationale: 'ok' })
  await assert.rejects(service.execute(id, { actor: advisor, session: operator, executor: () => { throw new Error('registrar system down') } }), /registrar system down/)
  assert.equal(service.get(id).status, 'approved')
  assert.equal(audit.query({ type: 'proposal.execution_failed' }).length, 1)
  assert.equal((await service.execute(id, { actor: advisor, session: operator, executor: () => 'retry ok' })).status, 'executed')
  await rejects(service.execute(id, { actor: advisor, session: operator, executor: () => assert.fail('no double run') }), 'NOT_APPROVED')
})

test('rollback needs reversible steps, a person, and a rationale', async () => {
  const { service, toApproval } = setup()
  const reversible = toApproval()
  service.approve(reversible.id, { actor: advisor, rationale: 'ok' })
  await service.execute(reversible.id, { actor: advisor, session: operator, executor: () => {} })
  await rejects(service.rollback(reversible.id, { actor: advisor }), 'RATIONALE_REQUIRED')
  assert.equal((await service.rollback(reversible.id, { actor: advisor, rationale: 'Student changed their mind.' })).status, 'rolled_back')

  const permanent = toApproval([{ workUnitId: PLAN, payload: {}, reversible: false }])
  service.approve(permanent.id, { actor: advisor, rationale: 'ok' })
  await service.execute(permanent.id, { actor: advisor, session: operator, executor: () => {} })
  await rejects(service.rollback(permanent.id, { actor: advisor, rationale: 'undo' }), 'NOT_REVERSIBLE')
})

test('snapshot and restore carry proposals to a new service instance', () => {
  const { service, toApproval } = setup()
  const { id } = toApproval()
  const other = setup().service
  other.restore(service.snapshot())
  assert.equal(other.get(id).status, 'awaiting_approval')
  assert.equal(other.approvalQueue().length, 1)
})

test('revise replaces an open proposal: linked, re-checked, audited, with no approvals carried over', () => {
  const { service, audit, toApproval } = setup()
  const first = toApproval([{ workUnitId: PAYMENT, payload: { amount: 60000 } }])
  assert.equal(first.status, 'awaiting_approval')

  const { original, revised } = service.revise(first.id, { actor: advisor, rationale: 'Bring it under the limit.', steps: [{ workUnitId: PAYMENT, payload: { amount: 30000 } }] })
  assert.equal(original.status, 'rejected')
  assert.equal(original.replacedBy, revised.id)
  assert.equal(revised.replaces, original.id)
  assert.deepEqual(revised.approvals, [])
  assert.equal(revised.steps[0].payload.amount, 30000)
  assert.equal(revised.agentId, first.agentId)
  assert.match(original.history.at(-1).detail, /^Revised: replaced by /)
  assert.notEqual(revised.status, 'rejected')
  assert.equal(revised.decision.requiredApprovals.some((item) => item.role === 'controller'), false, 'the smaller amount no longer needs the controller')
  assert.equal(first.decision.requiredApprovals.some((item) => item.role === 'controller'), true)

  const types = audit.query({ proposalId: revised.id }).map((entry) => entry.event.type)
  assert.ok(types.includes('proposal.revision_drafted'))
  assert.equal(audit.query({ proposalId: original.id }).at(-1).event.payload.replacedBy, revised.id)
  assert.equal(audit.verify().valid, true)
})

test('revise sends a still-large revision back to approval and attaches a simulation', () => {
  const { service, toApproval } = setup()
  const first = toApproval([{ workUnitId: PAYMENT, payload: { amount: 60000 } }])
  const { revised } = service.revise(first.id, {
    actor: advisor, rationale: 'Smaller, still large.', steps: [{ workUnitId: PAYMENT, payload: { amount: 55000 } }],
    simulate: () => ({ impacts: { cost: 55000 } }),
  })
  assert.equal(revised.status, 'awaiting_approval')
  assert.equal(revised.simulation.impacts.cost, 55000)
  assert.equal(revised.approvalTasks.length, 1)
})

test('revise is for people, needs a reason and steps, and only works while the proposal is open', async () => {
  const { service, toApproval } = setup()
  const first = toApproval([{ workUnitId: PAYMENT, payload: { amount: 60000 } }])
  const steps = [{ workUnitId: PAYMENT, payload: { amount: 1 } }]
  await rejects(() => service.revise(first.id, { actor: { kind: 'agent', id: 'advising-agent' }, rationale: 'x', steps }), 'HUMAN_REQUIRED')
  await rejects(() => service.revise(first.id, { actor: advisor, rationale: ' ', steps }), 'RATIONALE_REQUIRED')
  await rejects(() => service.revise(first.id, { actor: advisor, rationale: 'x', steps: [] }), 'NO_CHANGES')
  // An invalid replacement changes nothing: the original is still open.
  await rejects(() => service.revise(first.id, { actor: advisor, rationale: 'x', steps: [{ workUnitId: 'no.such.unit', payload: {} }] }), 'PROPOSAL_INVALID')
  assert.equal(service.get(first.id).status, 'awaiting_approval')
  assert.equal(service.list().length, 1, 'a replacement that cannot be drafted leaves nothing behind')
})
