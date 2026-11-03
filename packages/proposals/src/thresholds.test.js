import test from 'node:test'
import assert from 'node:assert/strict'
import { createAuditLog, createMemoryStorage } from '@highered/demo-state'
import { createIntent } from '../../../src/contracts/intent.js'
import { createPolicy } from '../../../src/contracts/policy.js'
import { createProposalService } from './proposal-service.js'

const PLAN = 'highered.academics.academic-plan'
const policy = (input) => createPolicy({ effectiveFrom: '2026-01-01', explanation: 'Reviewed policy.', ...input })
const setup = (options = {}) => {
  const service = createProposalService({ audit: createAuditLog({ storage: createMemoryStorage() }), policies: [
    policy({ id: 'allow-proposal', kind: 'autonomy', effect: 'allow' }),
    policy({ id: 'both-offices', kind: 'approval_threshold', effect: 'require_approval', approverRoles: ['advisor', 'registrar'] }),
    policy({ id: 'live-gate', kind: 'eligibility', effect: 'deny', appliesWhen: 'conditions_unmet', conditions: [{ source: { path: 'server.count' }, operator: 'lte', value: 2 }] }),
  ], ...options })
  const draft = service.draft({ intent: createIntent({ subject: { id: 'student', roles: ['student'] }, goal: 'Review my plan' }), agentId: 'advising-agent', rationale: 'A plan review.', steps: [{ workUnitId: PLAN }], facts: { server: { count: 1 } } })
  service.checkPolicy(draft.id)
  service.submitForApproval(draft.id)
  return { service, id: draft.id }
}
const person = (id, role) => ({ id, kind: 'person', role, roles: ['advisor', 'registrar'] })

test('one person cannot fill two approval roles, and independent approvals remain visible in the task history', () => {
  const { service, id } = setup()
  assert.equal(service.approve(id, { actor: person('dual', 'advisor'), rationale: 'Advising review.' }).status, 'awaiting_approval')
  assert.throws(() => service.approve(id, { actor: person('dual', 'registrar'), rationale: 'Also me.' }), (error) => error.code === 'SEPARATION_OF_DUTIES')
  const complete = service.approve(id, { actor: person('independent', 'registrar'), rationale: 'Registrar review.' })
  assert.equal(complete.status, 'approved')
  assert.deepEqual(complete.approvalTasks.map((task) => task.satisfiedBy), ['dual', 'independent'])
})

test('automated actors cannot provide an approval even when they carry an allowed role', () => {
  const { service, id } = setup()
  for (const kind of ['agent', 'system', 'service', 'robot']) assert.throws(() => service.approve(id, { actor: { ...person('automation', 'advisor'), kind }, rationale: 'Automated.' }), (error) => error.code === 'HUMAN_REQUIRED')
})

test('a source change before execution invalidates previous approvals and never calls the executor', async () => {
  const { service, id } = setup({ factsProvider: () => ({ server: { count: 3 } }) })
  service.approve(id, { actor: person('advisor', 'advisor'), rationale: 'Reviewed.' })
  service.approve(id, { actor: person('registrar', 'registrar'), rationale: 'Reviewed.' })
  let calls = 0
  await assert.rejects(service.execute(id, { actor: person('registrar', 'registrar'), executor: () => { calls++ }, session: {} }), (error) => error.code === 'POLICY_CHANGED')
  assert.equal(calls, 0)
  assert.equal(service.get(id).status, 'rejected')
  assert.deepEqual(service.get(id).approvals, [])
})

test('unchanged evidence preserves approval task deadlines and escalation state', () => {
  const { service, id } = setup()
  const before = service.get(id).approvalTasks
  service.refreshFacts(id, { server: { count: 1 } })
  assert.deepEqual(service.get(id).approvalTasks, before)
})
