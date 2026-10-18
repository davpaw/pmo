import test from 'node:test'
import assert from 'node:assert/strict'
import { createAuditLog, createMemoryStorage } from '@highered/demo-state'
import { createProposalService } from '@highered/proposals'
import { createPolicy } from '../../../src/contracts/policy.js'
import { createIntent } from '../../../src/contracts/intent.js'
import { getAgentForWorkUnit } from '../../../src/contracts/agent.js'
import { createPolicyRegistry } from './policy-lifecycle.js'

const AUTHOR = { id: 'author-1', roles: ['policy-author'] }
const R1 = { id: 'reviewer-1', roles: ['policy-reviewer'] }
const R2 = { id: 'reviewer-2', roles: ['policy-reviewer'] }
const PLAN = 'highered.academics.academic-plan'

const setup = () => {
  const clock = { time: Date.parse('2026-10-18T12:00:00.000Z') }
  const now = () => new Date(clock.time).toISOString()
  const audit = createAuditLog({ storage: createMemoryStorage(), key: 'audit-v1' })
  const registry = createPolicyRegistry({ storage: createMemoryStorage(), audit, now })
  const base = createPolicy({
    id: 't.advisor', title: 'Advisor approves plan changes', kind: 'approval_threshold', effect: 'require_approval', approverRole: 'advisor',
    effectiveFrom: '2026-01-01', appliesTo: { workUnitIds: [PLAN] }, explanation: 'Plan changes need an advisor.',
  })
  registry.seed([base, createPolicy({
    id: 't.ai-may-prepare', title: 'AI may prepare', kind: 'autonomy', effect: 'allow', effectiveFrom: '2026-01-01',
    appliesTo: { effects: ['propose', 'write'] }, explanation: 'AI may prepare; a person approves.',
  })])
  const proposals = createProposalService({ policies: () => registry.active(), now })
  const propose = (studentId) => {
    const draft = proposals.draft({
      intent: createIntent({ subject: { id: studentId, roles: ['student'] }, goal: 'Change plan', createdAt: now() }),
      agentId: getAgentForWorkUnit(PLAN).id,
      steps: [{ workUnitId: PLAN, payload: {} }],
      rationale: 'Student asked to change plan.',
    })
    return proposals.checkPolicy(draft.id)
  }
  const edit = (overrides = {}) => ({
    id: 't.advisor', title: 'Advisor approves plan changes', kind: 'approval_threshold', effect: 'require_approval', approverRole: 'advisor',
    effectiveFrom: '2026-10-19T00:00:00.000Z', appliesTo: { workUnitIds: [PLAN] }, explanation: 'Plan changes need an advisor.', ...overrides,
  })
  return { clock, now, audit, registry, proposals, propose, edit }
}

const approveAndPublish = (registry, draftId, reviewers = [R1]) => {
  registry.simulate(draftId, { actor: AUTHOR, proposals: [] })
  registry.submit(draftId, { actor: AUTHOR })
  for (const reviewer of reviewers) registry.review(draftId, { actor: reviewer, decision: 'approve', rationale: 'Checked the replay.' })
  return registry.publish(draftId, { actor: AUTHOR })
}

test('only an author drafts, and a change note is required', () => {
  const { registry, edit } = setup()
  assert.throws(() => registry.draft({ actor: R1, policy: edit(), changeNote: 'x' }), { code: 'ROLE_REQUIRED' })
  assert.throws(() => registry.draft({ actor: AUTHOR, policy: edit(), changeNote: '  ' }), { code: 'CHANGE_NOTE_REQUIRED' })
  assert.throws(() => registry.draft({ actor: AUTHOR, policy: edit({ explanation: '' }), changeNote: 'x' }), { code: 'POLICY_INVALID' })
  const draft = registry.draft({ actor: AUTHOR, policy: edit(), changeNote: 'Clarify wording' })
  assert.equal(draft.policy.version, 2)
  assert.equal(draft.status, 'draft')
})

test('a draft cannot be submitted until it has been simulated against history', () => {
  const { registry, edit } = setup()
  const { id } = registry.draft({ actor: AUTHOR, policy: edit(), changeNote: 'Clarify wording' })
  assert.throws(() => registry.submit(id, { actor: AUTHOR }), { code: 'SIMULATION_REQUIRED' })
  registry.simulate(id, { actor: AUTHOR, proposals: [] })
  assert.equal(registry.submit(id, { actor: AUTHOR }).status, 'in_review')
})

test('the author cannot review their own change, even holding both roles', () => {
  const { registry, edit } = setup()
  const both = { id: 'author-1', roles: ['policy-author', 'policy-reviewer'] }
  const { id } = registry.draft({ actor: both, policy: edit(), changeNote: 'Clarify wording' })
  registry.simulate(id, { actor: both })
  registry.submit(id, { actor: both })
  assert.throws(() => registry.review(id, { actor: both, decision: 'approve', rationale: 'Looks fine.' }), { code: 'SEPARATION_OF_DUTIES' })
})

test('a review needs a rationale, a valid decision, and one review per person', () => {
  const { registry, edit } = setup()
  const { id } = registry.draft({ actor: AUTHOR, policy: edit(), changeNote: 'Clarify wording' })
  registry.simulate(id, { actor: AUTHOR })
  registry.submit(id, { actor: AUTHOR })
  assert.throws(() => registry.review(id, { actor: R1, decision: 'approve', rationale: '' }), { code: 'RATIONALE_REQUIRED' })
  assert.throws(() => registry.review(id, { actor: R1, decision: 'maybe', rationale: 'x' }), { code: 'DECISION_INVALID' })
  assert.throws(() => registry.review(id, { actor: AUTHOR, decision: 'approve', rationale: 'x' }), { code: 'ROLE_REQUIRED' })
  assert.equal(registry.review(id, { actor: R1, decision: 'approve', rationale: 'Checked.' }).status, 'approved')
  assert.throws(() => registry.review(id, { actor: R1, decision: 'approve', rationale: 'again' }), { code: 'INVALID_STATE' })
})

test('raising AI autonomy needs two different reviewers', () => {
  const { registry, edit } = setup()
  const { id, requiredReviews } = registry.draft({
    actor: AUTHOR, changeNote: 'Let AI act on its own',
    policy: edit({ id: 't.ai-autonomy', kind: 'autonomy', effect: 'allow', approverRole: null, appliesTo: { effects: ['propose'] } }),
  })
  assert.equal(requiredReviews, 2)
  registry.simulate(id, { actor: AUTHOR })
  registry.submit(id, { actor: AUTHOR })
  assert.equal(registry.review(id, { actor: R1, decision: 'approve', rationale: 'One.' }).status, 'in_review')
  assert.throws(() => registry.review(id, { actor: R1, decision: 'approve', rationale: 'Again.' }), { code: 'ALREADY_REVIEWED' })
  assert.equal(registry.review(id, { actor: R2, decision: 'approve', rationale: 'Two.' }).status, 'approved')
})

test('a rejection is final and an unapproved draft cannot be published', () => {
  const { registry, edit } = setup()
  const { id } = registry.draft({ actor: AUTHOR, policy: edit(), changeNote: 'Clarify wording' })
  assert.throws(() => registry.publish(id, { actor: AUTHOR }), { code: 'NOT_APPROVED' })
  registry.simulate(id, { actor: AUTHOR })
  registry.submit(id, { actor: AUTHOR })
  assert.equal(registry.review(id, { actor: R1, decision: 'reject', rationale: 'Too broad.' }).status, 'rejected')
  assert.throws(() => registry.publish(id, { actor: AUTHOR }), { code: 'NOT_APPROVED' })
})

test('publishing cannot backdate, and the old version stays in force until the new one starts', () => {
  const { registry, edit, clock, now } = setup()
  const past = registry.draft({ actor: AUTHOR, policy: edit({ effectiveFrom: '2026-10-01T00:00:00.000Z' }), changeNote: 'Backdate me' })
  registry.simulate(past.id, { actor: AUTHOR })
  registry.submit(past.id, { actor: AUTHOR })
  registry.review(past.id, { actor: R1, decision: 'approve', rationale: 'Fine.' })
  assert.throws(() => registry.publish(past.id, { actor: AUTHOR }), { code: 'BACKDATING_NOT_ALLOWED' })

  const future = registry.draft({ actor: AUTHOR, policy: edit({ effectiveFrom: '2026-10-19T00:00:00.000Z', explanation: 'Reworded.' }), changeNote: 'Reword' })
  const published = approveAndPublish(registry, future.id)
  assert.equal(published.version, 3)

  const before = registry.active(now()).find((policy) => policy.id === 't.advisor')
  assert.equal(before.version, 1)
  assert.equal(before.effectiveUntil, '2026-10-19T00:00:00.000Z')
  clock.time = Date.parse('2026-10-19T00:00:01.000Z')
  assert.equal(registry.active(now()).find((policy) => policy.id === 't.advisor').version, 3)
  assert.deepEqual(registry.history('t.advisor').map((policy) => policy.version), [1, 3])
})

test('a draft made before another version was published is refused as stale', () => {
  const { registry, edit } = setup()
  const a = registry.draft({ actor: AUTHOR, policy: edit({ explanation: 'A' }), changeNote: 'A' })
  const b = registry.draft({ actor: AUTHOR, policy: edit({ explanation: 'B' }), changeNote: 'B' })
  assert.equal(b.policy.version, 3)
  approveAndPublish(registry, b.id)
  registry.simulate(a.id, { actor: AUTHOR })
  registry.submit(a.id, { actor: AUTHOR })
  registry.review(a.id, { actor: R1, decision: 'approve', rationale: 'Ok.' })
  assert.throws(() => registry.publish(a.id, { actor: AUTHOR }), { code: 'VERSION_CONFLICT' })
})

test('simulation replays recorded proposals, reports what would change, and names no student', () => {
  const { registry, edit, propose, proposals } = setup()
  propose('student-secret-1')
  propose('student-secret-2')
  // Candidate drops the advisor requirement: the engine falls back to its default approver, so the outcome holds but who approves changes.
  const { id } = registry.draft({ actor: AUTHOR, policy: edit({ effect: 'allow', approverRole: null }), changeNote: 'Remove advisor review' })
  const simulation = registry.simulate(id, { actor: AUTHOR, proposals: proposals.list() })
  assert.equal(simulation.summary.replayed, 2)
  assert.equal(simulation.summary.other, 2)
  assert.deepEqual(simulation.changed[0].before.approverRoles, ['advisor'])
  assert.notDeepEqual(simulation.changed[0].after.approverRoles, ['advisor'])
  assert.deepEqual(simulation.changed[0].workUnitIds, [PLAN])
  assert.doesNotMatch(JSON.stringify(simulation), /student-secret/)

  // A deny rule would have blocked both.
  const deny = registry.draft({ actor: AUTHOR, policy: edit({ effect: 'deny', approverRole: null, explanation: 'Plan changes are frozen.' }), changeNote: 'Freeze' })
  const frozen = registry.simulate(deny.id, { actor: AUTHOR, proposals: proposals.list() })
  assert.equal(frozen.summary.stricter, 2)
  assert.equal(frozen.changed[0].after.outcome, 'deny')

  const same = registry.draft({ actor: AUTHOR, policy: edit({ explanation: 'Reworded only.' }), changeNote: 'Reword' })
  assert.equal(registry.simulate(same.id, { actor: AUTHOR, proposals: proposals.list() }).summary.unchanged, 2)
})

test('every transition is written to the audit chain and the registry persists', () => {
  const clock = { time: Date.parse('2026-10-18T12:00:00.000Z') }
  const now = () => new Date(clock.time).toISOString()
  const storage = createMemoryStorage()
  const audit = createAuditLog({ storage: createMemoryStorage(), key: 'audit-v1' })
  const registry = createPolicyRegistry({ storage, audit, now })
  registry.seed([createPolicy({ id: 't.x', title: 'x', kind: 'eligibility', effect: 'allow', effectiveFrom: '2026-01-01', explanation: 'x', appliesTo: { effects: ['propose'] } })])
  const { id } = registry.draft({ actor: AUTHOR, policy: { id: 't.x', title: 'x2', kind: 'eligibility', effect: 'allow', effectiveFrom: '2026-10-19T00:00:00.000Z', explanation: 'x2', appliesTo: { effects: ['propose'] } }, changeNote: 'n' })
  approveAndPublish(registry, id)
  const types = audit.entries().map((entry) => entry.event.type)
  assert.deepEqual(types, ['policy.published', 'policy.drafted', 'policy.simulated', 'policy.submitted', 'policy.reviewed', 'policy.published'])
  assert.equal(audit.verify().valid, true)
  assert.equal(createPolicyRegistry({ storage, now }).history('t.x').length, 2)
})

test('an unreadable date is refused instead of silently switching policies off', () => {
  const { registry, edit } = setup()
  for (const bad of ['next tuesday', '2026-13-45', '', null, 20261019]) {
    assert.throws(() => registry.draft({ actor: AUTHOR, policy: edit({ effectiveFrom: bad }), changeNote: 'x' }), { code: /POLICY_(DATE_)?INVALID/ }, String(bad))
  }
  assert.throws(() => registry.draft({ actor: AUTHOR, policy: edit({ effectiveUntil: 'whenever' }), changeNote: 'x' }), { code: 'POLICY_DATE_INVALID' })
  assert.throws(() => registry.draft({ actor: AUTHOR, policy: edit({ effectiveUntil: '2026-10-01' }), changeNote: 'x' }), { code: /POLICY_(DATE_)?INVALID/ })
})

test('weakening a safeguard needs two reviewers: retiring, or changing a consent, deny, or separation rule', () => {
  const { registry, edit, now } = setup()
  // retiring a policy by giving it an end date
  const retire = registry.draft({ actor: AUTHOR, policy: edit({ effectiveUntil: '2027-01-01' }), changeNote: 'Retire' })
  assert.equal(retire.requiredReviews, 2)

  // changing a guard policy, even to a version that looks harmless
  const guard = createPolicy({ id: 't.consent', title: 'Needs consent', kind: 'consent', effect: 'require_consent', consentScope: 'records-release', effectiveFrom: '2026-01-01', appliesTo: { workUnitIds: [PLAN] }, explanation: 'Consent first.' })
  const registry2 = createPolicyRegistry({ storage: createMemoryStorage(), now })
  registry2.seed([guard])
  const loosen = registry2.draft({ actor: AUTHOR, policy: { ...guard, effectiveFrom: '2026-10-19T00:00:00.000Z', kind: 'approval_threshold', effect: 'require_approval', approverRole: 'advisor', consentScope: undefined, explanation: 'Now approval only.' }, changeNote: 'Drop consent' })
  assert.equal(loosen.requiredReviews, 2)
  registry2.simulate(loosen.id, { actor: AUTHOR, proposals: [] })
  registry2.submit(loosen.id, { actor: AUTHOR })
  assert.equal(registry2.review(loosen.id, { actor: R1, decision: 'approve', rationale: 'ok' }).status, 'in_review')

  // an ordinary wording change still needs one
  assert.equal(registry.draft({ actor: AUTHOR, policy: edit(), changeNote: 'Reword' }).requiredReviews, 1)
})

test('a failed save leaves the registry as it was', () => {
  const memory = createMemoryStorage()
  let broken = false
  const storage = { getItem: (key) => memory.getItem(key), setItem: (key, value) => { if (broken) throw new Error('EIO'); memory.setItem(key, value) } }
  const registry = createPolicyRegistry({ storage, now: () => '2026-10-18T12:00:00.000Z' })
  const base = createPolicy({ id: 't.a', title: 'A', kind: 'approval_threshold', effect: 'require_approval', approverRole: 'advisor', effectiveFrom: '2026-01-01', appliesTo: { workUnitIds: [PLAN] }, explanation: 'A.' })
  registry.seed([base])
  broken = true
  assert.throws(() => registry.draft({ actor: AUTHOR, policy: { ...base, effectiveFrom: '2026-10-19', explanation: 'B.' }, changeNote: 'x' }), /EIO/)
  assert.deepEqual(registry.listDrafts(), [])
  broken = false
  assert.equal(registry.draft({ actor: AUTHOR, policy: { ...base, effectiveFrom: '2026-10-19', explanation: 'B.' }, changeNote: 'x' }).policy.version, 2)
})

test('a registry that cannot be read refuses to start rather than start empty', () => {
  const storage = createMemoryStorage()
  storage.setItem('policy-registry-v1', '{not json')
  assert.throws(() => createPolicyRegistry({ storage }), { code: 'POLICY_STORE_CORRUPT' })
  storage.setItem('policy-registry-v1', JSON.stringify({ published: 'nope' }))
  assert.throws(() => createPolicyRegistry({ storage }), { code: 'POLICY_STORE_CORRUPT' })
})
