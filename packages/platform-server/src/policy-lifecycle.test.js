import test from 'node:test'
import assert from 'node:assert/strict'
import { createAuditLog, createMemoryStorage } from '@highered/demo-state'
import { createProposalService } from '@highered/proposals'
import { createPolicy } from '../../../src/contracts/policy.js'
import { createIntent } from '../../../src/contracts/intent.js'
import { getAgentForWorkUnit } from '../../../src/contracts/agent.js'
import { REVIEW_DUE_DAYS, createPolicyRegistry, requiredReviewsFor } from './policy-lifecycle.js'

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
  const report = registry.simulate(a.id, { actor: AUTHOR })
  assert.ok(report.analysis.findings.some((f) => f.code === 'overlapping-versions'))
  assert.throws(() => registry.submit(a.id, { actor: AUTHOR }), { code: 'SIMULATION_BLOCKED' })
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
  const deny = registry.draft({ actor: AUTHOR, policy: edit({ effect: 'deny', approverRole: null, explanation: 'Plan changes are frozen.', objective: 'Protect records during grading.' }), changeNote: 'Freeze' })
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
  // Dropping the consent requirement outright is also an invariant regression, so it cannot be submitted.
  assert.throws(() => registry2.submit(loosen.id, { actor: AUTHOR }), { code: 'INVARIANT_VIOLATION' })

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

// ---- invariants, authority, requalification, proposal-only revision ----

const CONSENT = (overrides = {}) => createPolicy({
  id: 't.consent', title: 'Needs consent', kind: 'consent', effect: 'require_consent', consentScope: 'records-release',
  effectiveFrom: '2026-01-01', appliesTo: { workUnitIds: [PLAN] }, explanation: 'Consent first.', objective: 'Stop disclosure without consent.', ...overrides,
})
const NO_SELF = () => createPolicy({
  id: 't.no-self', title: 'No self-approval', kind: 'separation_of_duties', effect: 'deny', effectiveFrom: '2026-01-01',
  conditions: [{ source: { path: 'actor.id' }, operator: 'equals', valueFrom: { path: 'subject.id' } }],
  explanation: 'The subject cannot approve.', objective: 'Prevent self-dealing.',
})
const registryWith = (policies) => {
  const registry = createPolicyRegistry({ storage: createMemoryStorage(), now: () => '2026-10-18T12:00:00.000Z' })
  registry.seed(policies)
  return registry
}
const advisorPolicy = () => createPolicy({ id: 't.advisor', title: 'Advisor', kind: 'approval_threshold', effect: 'require_approval', approverRole: 'advisor', effectiveFrom: '2026-01-01', appliesTo: { workUnitIds: [PLAN] }, explanation: 'Advisor.' })

test('retiring the self-approval rule is blocked; a reworded one passes', () => {
  const registry = registryWith([advisorPolicy(), NO_SELF()])
  const retire = registry.draft({ actor: AUTHOR, changeNote: 'Drop it', policy: { ...NO_SELF(), effectiveFrom: '2026-10-19T00:00:00.000Z', effect: 'require_approval', kind: 'approval_threshold', approverRole: 'advisor', conditions: [], explanation: 'Now just approval.' } })
  const simulation = registry.simulate(retire.id, { actor: AUTHOR })
  assert.equal(simulation.invariants.blocking, true)
  assert.ok(simulation.invariants.results.find((item) => item.id === 'no-self-approval').regressions > 0)
  assert.doesNotMatch(JSON.stringify(simulation.invariants), /student/i)
  assert.throws(() => registry.submit(retire.id, { actor: AUTHOR }), { code: 'INVARIANT_VIOLATION' })

  const reword = registry.draft({ actor: AUTHOR, changeNote: 'Reword', policy: { ...NO_SELF(), effectiveFrom: '2026-10-19T00:00:00.000Z', explanation: 'Reworded.' } })
  const ok = registry.simulate(reword.id, { actor: AUTHOR })
  assert.equal(ok.invariants.blocking, false)
  assert.ok(ok.invariants.states > 0)
  assert.equal(registry.submit(reword.id, { actor: AUTHOR }).status, 'in_review')
})

test('a gap that already existed is reported but does not block unrelated changes', () => {
  const registry = registryWith([advisorPolicy()]) // no self-approval rule in force
  const { id } = registry.draft({ actor: AUTHOR, changeNote: 'Reword', policy: { ...advisorPolicy(), effectiveFrom: '2026-10-19T00:00:00.000Z', explanation: 'Reworded.' } })
  const { invariants } = registry.simulate(id, { actor: AUTHOR })
  assert.equal(invariants.blocking, false)
  assert.ok(invariants.preexisting > 0)
  assert.ok(invariants.examples.every((example) => example.kind === 'preexisting'))
})

test('changing a threshold is checked across fact combinations, not just recorded history', () => {
  const sap = createPolicy({
    id: 't.gpa', title: 'GPA floor', kind: 'eligibility', effect: 'deny', appliesWhen: 'conditions_unmet', effectiveFrom: '2026-01-01',
    conditions: [{ source: { path: 'student.gpa' }, operator: 'gte', value: 2 }], appliesTo: { workUnitIds: [PLAN] }, explanation: 'GPA 2.0 needed.', objective: 'Keep aid compliant.',
  })
  const registry = registryWith([advisorPolicy(), NO_SELF(), sap])
  const { id } = registry.draft({ actor: AUTHOR, changeNote: 'Raise floor', policy: { ...sap, effectiveFrom: '2026-10-19T00:00:00.000Z', conditions: [{ source: { path: 'student.gpa' }, operator: 'gte', value: 2.5 }], explanation: 'GPA 2.5 needed.' } })
  const { invariants } = registry.simulate(id, { actor: AUTHOR })
  assert.equal(invariants.blocking, false)
  assert.equal(invariants.exhaustive, true)
  assert.ok(invariants.states > 0)
})

test('a guard policy states its objective and cannot rest on custom alone', () => {
  const registry = registryWith([advisorPolicy()])
  const guard = { ...CONSENT({ id: 't.new-consent' }), effectiveFrom: '2026-10-19T00:00:00.000Z' }
  assert.throws(() => registry.draft({ actor: AUTHOR, changeNote: 'x', policy: { ...guard, objective: '  ' } }), { code: 'OBJECTIVE_REQUIRED' })
  assert.throws(() => registry.draft({ actor: AUTHOR, changeNote: 'x', policy: { ...guard, authority: 'practice' } }), { code: 'AUTHORITY_TOO_WEAK' })
  assert.equal(registry.draft({ actor: AUTHOR, changeNote: 'x', policy: guard }).policy.authority, 'institution')
  assert.throws(() => registry.draft({ actor: AUTHOR, changeNote: 'x', policy: { ...guard, authority: 'sovereign' } }), { code: 'POLICY_INVALID' })
})

test('authority cannot be lowered, and statute-level changes need two reviewers', () => {
  const statute = createPolicy({ ...advisorPolicy(), id: 't.law', authority: 'statute', objective: 'Required by regulation.' })
  const registry = registryWith([statute])
  const edit = (overrides) => ({ ...statute, effectiveFrom: '2026-10-19T00:00:00.000Z', ...overrides })
  assert.throws(() => registry.draft({ actor: AUTHOR, changeNote: 'x', policy: edit({ authority: 'unit' }) }), { code: 'AUTHORITY_DOWNGRADE' })
  assert.equal(registry.draft({ actor: AUTHOR, changeNote: 'Reword', policy: edit({ explanation: 'Reworded.' }) }).requiredReviews, 2)
  assert.equal(requiredReviewsFor(createPolicy({ ...advisorPolicy(), authority: 'statute' })), 2)
})

test('the requalification report lists what depends on the change, with no student ids', () => {
  const { registry, edit, propose, proposals } = setup()
  propose('student-secret-9')
  const artifacts = [
    { id: 'notice.plan-change', type: 'notification', title: 'Plan change notice', dependsOn: [{ type: 'policy', id: 't.advisor' }] },
    { id: 'queue.registrar', type: 'queue', title: 'Registrar queue', dependsOn: [{ type: 'role', id: 'registrar' }] },
  ]
  const dependent = createPolicy({ id: 't.follows-advisor', title: 'Follows', kind: 'eligibility', effect: 'allow', effectiveFrom: '2026-01-01', explanation: 'Follows.', dependsOn: [{ type: 'policy', id: 't.advisor' }], appliesTo: { workUnitIds: ['highered.records.disclosure'] } })
  const seeded = createPolicyRegistry({ storage: createMemoryStorage(), now: () => '2026-10-18T12:00:00.000Z', artifacts })
  seeded.seed([...registry.active(), dependent])
  const { id } = seeded.draft({ actor: AUTHOR, changeNote: 'Change approver', policy: edit({ approverRole: 'registrar' }) })
  const { requalification } = seeded.simulate(id, { actor: AUTHOR, proposals: proposals.list() })
  assert.deepEqual(requalification.approverRoles.sort(), ['advisor', 'registrar'])
  assert.deepEqual(requalification.workUnits.ids, [PLAN])
  assert.equal(requalification.openRequests.count, 1)
  assert.deepEqual(requalification.artifacts.map((item) => item.id).sort(), ['notice.plan-change', 'queue.registrar'])
  assert.ok(requalification.policies.some((item) => item.id === 't.follows-advisor' && item.relation === 'depends-on-this'))
  assert.ok(requalification.steps.length >= 3)
  assert.doesNotMatch(JSON.stringify(requalification), /student-secret/)
})

test('automated actors can only propose; a person adopts, and the change needs two reviewers', () => {
  const { registry, edit, audit } = setup()
  const bot = { id: 'learning-loop', kind: 'agent', roles: ['policy-author', 'policy-reviewer'] }
  assert.throws(() => registry.draft({ actor: bot, policy: edit(), changeNote: 'x' }), { code: 'HUMAN_REQUIRED' })
  assert.throws(() => registry.propose({ actor: AUTHOR, policy: edit(), changeNote: 'x' }), { code: 'AUTOMATED_ACTOR_REQUIRED' })

  const proposed = registry.propose({ actor: bot, policy: edit({ explanation: 'Suggested rewording.' }), changeNote: 'Pattern in overrides', basis: '14 overrides last term' })
  assert.equal(proposed.status, 'proposed')
  assert.equal(proposed.requiredReviews, 2)
  assert.equal(registry.active().find((policy) => policy.id === 't.advisor').version, 1)
  assert.throws(() => registry.simulate(proposed.id, { actor: AUTHOR }), { code: 'INVALID_STATE' })
  assert.throws(() => registry.adopt(proposed.id, { actor: bot }), { code: 'HUMAN_REQUIRED' })

  const adopted = registry.adopt(proposed.id, { actor: AUTHOR })
  assert.equal(adopted.status, 'draft')
  assert.equal(adopted.origin.adoptedBy, AUTHOR.id)
  registry.simulate(proposed.id, { actor: AUTHOR })
  registry.submit(proposed.id, { actor: AUTHOR })
  assert.throws(() => registry.review(proposed.id, { actor: bot, decision: 'approve', rationale: 'self' }), { code: 'HUMAN_REQUIRED' })
  assert.throws(() => registry.review(proposed.id, { actor: AUTHOR, decision: 'approve', rationale: 'mine' }), { code: 'ROLE_REQUIRED' })
  assert.equal(registry.review(proposed.id, { actor: R1, decision: 'approve', rationale: 'One.' }).status, 'in_review')
  assert.equal(registry.review(proposed.id, { actor: R2, decision: 'approve', rationale: 'Two.' }).status, 'approved')
  assert.ok(audit.entries().some((entry) => entry.event.type === 'policy.proposed' && entry.event.actor.kind === 'agent'))
})

test('a draft reports the time of its latest recorded event so a list can show how long it has waited', () => {
  const { registry, edit, clock } = setup()
  const { id, createdAt } = registry.draft({ actor: AUTHOR, policy: edit(), changeNote: 'Clarify wording' })
  assert.equal(registry.getDraft(id).updatedAt, createdAt)
  clock.time += 3600_000
  registry.simulate(id, { actor: AUTHOR, proposals: [] })
  assert.equal(registry.getDraft(id).updatedAt, new Date(clock.time).toISOString())
  clock.time += 3600_000
  registry.submit(id, { actor: AUTHOR })
  assert.equal(registry.getDraft(id).updatedAt, new Date(clock.time).toISOString())
  assert.equal(registry.getDraft(id).submittedAt, registry.getDraft(id).updatedAt)
  assert.equal(registry.listDrafts()[0].updatedAt, registry.getDraft(id).updatedAt)
})

// Step 8.20.10: a reviewer can ask for changes. The draft goes back to its author, the earlier reviews are kept as history and it needs a fresh simulation.
test('asking for changes needs a rationale, returns the draft to its author and clears the simulation and the open reviews', () => {
  const { registry, edit } = setup()
  const { id } = registry.draft({ actor: AUTHOR, policy: edit(), changeNote: 'Clarify wording' })
  registry.simulate(id, { actor: AUTHOR })
  registry.submit(id, { actor: AUTHOR })
  assert.throws(() => registry.review(id, { actor: R1, decision: 'changes', rationale: '' }), { code: 'RATIONALE_REQUIRED' })
  assert.throws(() => registry.review(id, { actor: AUTHOR, decision: 'changes', rationale: 'x' }), { code: 'ROLE_REQUIRED' })
  const back = registry.review(id, { actor: R1, decision: 'changes', rationale: 'Say which offices are covered.' })
  assert.equal(back.status, 'draft')
  assert.equal(back.simulation, null)
  assert.deepEqual(back.reviews, [])
  assert.equal(back.reviewHistory.at(-1).decision, 'changes')
  assert.equal(back.reviewHistory.at(-1).rationale, 'Say which offices are covered.')
  assert.throws(() => registry.submit(id, { actor: AUTHOR }), { code: 'SIMULATION_REQUIRED' })
  registry.simulate(id, { actor: AUTHOR })
  assert.equal(registry.submit(id, { actor: AUTHOR }).status, 'in_review')
  assert.equal(registry.review(id, { actor: R1, decision: 'approve', rationale: 'Now clear.' }).status, 'approved')
})

// Step 8.20.19: an author discards or duplicates their own draft. A discard keeps the record; a duplicate starts clean.
test('discard marks the author\'s own unfinished draft, keeps its record and writes a ledger event', () => {
  const { registry, edit, audit } = setup()
  const { id } = registry.draft({ actor: AUTHOR, policy: edit(), changeNote: 'Clarify wording' })
  registry.simulate(id, { actor: AUTHOR })
  assert.throws(() => registry.discard(id, { actor: R1 }), { code: 'ROLE_REQUIRED' })
  assert.throws(() => registry.discard(id, { actor: { id: 'author-2', roles: ['policy-author'] } }), { code: 'AUTHOR_ONLY' })
  assert.throws(() => registry.discard(id, { actor: { id: 'bot', kind: 'agent', roles: ['policy-author'] } }), { code: 'HUMAN_REQUIRED' })
  const gone = registry.discard(id, { actor: AUTHOR, reason: 'Superseded by a new plan' })
  assert.equal(gone.status, 'discarded')
  assert.equal(gone.displayState, 'discarded')
  assert.deepEqual({ from: gone.discard.from, by: gone.discard.by, reason: gone.discard.reason }, { from: 'draft', by: 'author-1', reason: 'Superseded by a new plan' })
  assert.ok(gone.simulation, 'the simulation stays in the record')
  assert.equal(registry.listDrafts().length, 1, 'it is still listed')
  assert.ok(audit.entries().some((entry) => entry.event.type === 'policy.draft_discarded' && entry.event.payload.draftId === id))
  assert.throws(() => registry.discard(id, { actor: AUTHOR }), { code: 'INVALID_STATE' })
  assert.throws(() => registry.revise(id, { actor: AUTHOR, policy: edit(), changeNote: 'x', expectedRevision: 1 }), { code: 'INVALID_STATE' })
  assert.throws(() => registry.submit(id, { actor: AUTHOR }), { code: 'INVALID_STATE' })
  assert.equal(registry.draft({ actor: AUTHOR, policy: edit(), changeNote: 'Again' }).policy.version, 2, 'a discarded version number is free again')
})

test('a draft in review cannot be discarded until it is returned; approved and published drafts are never discarded', () => {
  const { registry, edit } = setup()
  const { id } = registry.draft({ actor: AUTHOR, policy: edit(), changeNote: 'Clarify wording' })
  registry.simulate(id, { actor: AUTHOR })
  registry.submit(id, { actor: AUTHOR })
  assert.throws(() => registry.discard(id, { actor: AUTHOR }), { code: 'IN_REVIEW' })
  registry.review(id, { actor: R1, decision: 'changes', rationale: 'Say which offices are covered.' })
  const gone = registry.discard(id, { actor: AUTHOR })
  assert.equal(gone.status, 'discarded')
  assert.equal(gone.reviewHistory.at(-1).decision, 'changes', 'earlier reviews stay on the record')
  const next = registry.draft({ actor: AUTHOR, policy: edit(), changeNote: 'Second try' })
  registry.simulate(next.id, { actor: AUTHOR }); registry.submit(next.id, { actor: AUTHOR })
  registry.review(next.id, { actor: R1, decision: 'approve', rationale: 'Checked.' })
  assert.throws(() => registry.discard(next.id, { actor: AUTHOR }), { code: 'INVALID_STATE' }, 'approved')
  registry.publish(next.id, { actor: AUTHOR })
  assert.throws(() => registry.discard(next.id, { actor: AUTHOR }), { code: 'INVALID_STATE' }, 'published')
})

test('a rejected draft can be discarded', () => {
  const { registry, edit } = setup()
  const { id } = registry.draft({ actor: AUTHOR, policy: edit(), changeNote: 'Clarify wording' })
  registry.simulate(id, { actor: AUTHOR }); registry.submit(id, { actor: AUTHOR })
  registry.review(id, { actor: R1, decision: 'reject', rationale: 'No.' })
  assert.equal(registry.discard(id, { actor: AUTHOR }).discard.from, 'rejected')
})

test('duplicate makes a fresh draft with no reviews, simulation or report, and only the author may do it', () => {
  const { registry, edit, audit } = setup()
  const { id } = registry.draft({ actor: AUTHOR, policy: edit(), changeNote: 'Clarify wording' })
  registry.simulate(id, { actor: AUTHOR }); registry.submit(id, { actor: AUTHOR })
  registry.review(id, { actor: R1, decision: 'reject', rationale: 'Not yet.' })
  assert.throws(() => registry.duplicate(id, { actor: R1 }), { code: 'ROLE_REQUIRED' })
  assert.throws(() => registry.duplicate(id, { actor: { id: 'author-2', roles: ['policy-author'] } }), { code: 'AUTHOR_ONLY' })
  const copy = registry.duplicate(id, { actor: AUTHOR })
  assert.notEqual(copy.id, id)
  assert.equal(copy.status, 'draft')
  assert.equal(copy.policy.id, 't.advisor')
  assert.equal(copy.policy.title, registry.getDraft(id).policy.title)
  assert.equal(copy.policy.version, 2)
  assert.equal(copy.simulation, null)
  assert.deepEqual(copy.reviews, [])
  assert.equal(copy.reviewHistory, undefined)
  assert.equal(copy.fromFinding, undefined)
  assert.deepEqual(copy.duplicatedFrom, { id })
  assert.equal(copy.revision, 1)
  assert.equal(registry.getDraft(id).status, 'rejected', 'the source is untouched')
  assert.ok(audit.entries().some((entry) => entry.event.type === 'policy.draft_duplicated' && entry.event.payload.duplicatedFrom === id))
})

test('duplicate follows the one-open-draft rule and is refused while the policy has an open draft', () => {
  const { registry, edit } = setup()
  const { id } = registry.draft({ actor: AUTHOR, policy: edit(), changeNote: 'Clarify wording' })
  assert.throws(() => registry.duplicate(id, { actor: AUTHOR }), { code: 'DRAFT_EXISTS' }, 'the source is itself open')
  registry.discard(id, { actor: AUTHOR })
  const copy = registry.duplicate(id, { actor: AUTHOR })
  assert.throws(() => registry.duplicate(id, { actor: AUTHOR }), { code: 'DRAFT_EXISTS' }, 'the copy is now the open draft')
  assert.equal(copy.status, 'draft')
})

test('a duplicate of an assistant-originated draft keeps the automated origin, so two reviewers are still required', () => {
  const { registry, edit } = setup()
  const bot = { id: 'policy-assistant', kind: 'agent', roles: ['policy-author'] }
  const proposed = registry.propose({ actor: bot, policy: edit(), changeNote: 'Assistant proposal', basis: 'asked', onBehalfOf: AUTHOR, assistant: { id: 'policy-assistant', request: 'x' } })
  assert.throws(() => registry.duplicate(proposed.id, { actor: AUTHOR }), { code: 'INVALID_STATE' }, 'a proposal is taken first')
  registry.adopt(proposed.id, { actor: AUTHOR })
  registry.discard(proposed.id, { actor: AUTHOR })
  const copy = registry.duplicate(proposed.id, { actor: AUTHOR })
  assert.equal(copy.origin.kind, 'automated')
  assert.equal(copy.assistant, undefined, 'the assistant request is not copied')
  assert.equal(copy.requiredReviews, 2)
})

// Step 8.20.20: a submitted draft records a target due time; overdue is read against the server clock and is not an enforced deadline.
test('submission records a due time five days later and overdue is computed at read time from the clock', () => {
  const { registry, edit, clock } = setup()
  const { id } = registry.draft({ actor: AUTHOR, policy: edit({ effectiveFrom: '2027-03-01T00:00:00.000Z' }), changeNote: 'Clarify wording' })
  assert.equal(registry.getDraft(id).dueAt, undefined)
  assert.equal(registry.getDraft(id).overdue, false)
  registry.simulate(id, { actor: AUTHOR, proposals: [] })
  const sent = registry.submit(id, { actor: AUTHOR })
  assert.equal(REVIEW_DUE_DAYS, 5)
  assert.equal(sent.dueAt, new Date(Date.parse(sent.submittedAt) + 5 * 86400000).toISOString())
  assert.equal(registry.getDraft(id).overdue, false)
  clock.time += 5 * 86400000
  assert.equal(registry.getDraft(id).overdue, false, 'exactly at the target is not yet overdue')
  clock.time += 1000
  const late = registry.getDraft(id)
  assert.equal(late.overdue, true)
  assert.equal(late.dueAt, sent.dueAt)
  assert.equal(registry.listDrafts().find((d) => d.id === id).overdue, true)
  // Not enforced: a late review is still accepted, and a decided draft is no longer overdue.
  assert.equal(registry.review(id, { actor: R1, decision: 'approve', rationale: 'Late but checked.' }).status, 'approved')
  assert.equal(registry.getDraft(id).overdue, false)
})

test('asking for changes clears overdue and a resubmission records a new due time', () => {
  const { registry, edit, clock } = setup()
  const { id } = registry.draft({ actor: AUTHOR, policy: edit({ effectiveFrom: '2027-03-01T00:00:00.000Z' }), changeNote: 'Clarify wording' })
  registry.simulate(id, { actor: AUTHOR, proposals: [] })
  const first = registry.submit(id, { actor: AUTHOR })
  clock.time += 6 * 86400000
  assert.equal(registry.getDraft(id).overdue, true)
  assert.equal(registry.review(id, { actor: R1, decision: 'changes', rationale: 'Name the offices.' }).status, 'draft')
  assert.equal(registry.getDraft(id).overdue, false)
  registry.simulate(id, { actor: AUTHOR, proposals: [] })
  const second = registry.submit(id, { actor: AUTHOR })
  assert.ok(Date.parse(second.dueAt) > Date.parse(first.dueAt))
  assert.equal(registry.getDraft(id).overdue, false)
})
// Step 8.20.21: before and after counts, a bounded minimised list of flipped cases, and an append-only versioned run history.
test('a run carries before and after counts and flipped cases without identifiers, and each run is kept with a version (8.20.21)', () => {
  const { registry, edit, propose, proposals } = setup()
  for (let n = 1; n <= 25; n++) propose(`student-secret-${n}`)
  const { id } = registry.draft({ actor: AUTHOR, policy: edit({ effect: 'deny', approverRole: null, explanation: 'Plan changes are frozen.', objective: 'Protect records during grading.' }), changeNote: 'Freeze' })
  const first = registry.simulate(id, { actor: AUTHOR, proposals: proposals.list(), caseSet: 'history' })
  const { comparison, version, runId, caseSet } = first.run
  assert.equal(version, 1)
  assert.equal(runId, `${id}-run-1`)
  assert.equal(caseSet, 'history')
  assert.equal(comparison.before.require_approval, 25)
  assert.equal(comparison.after.deny, 25)
  assert.equal(comparison.flippedTotal, 25)
  assert.equal(comparison.flipped.length, comparison.flippedLimit)
  assert.equal(comparison.flipped.length, 20)
  assert.deepEqual(Object.keys(comparison.flipped[0]).sort(), ['after', 'before', 'caseRef', 'direction', 'reason', 'workUnitIds'])
  assert.equal(comparison.flipped[0].direction, 'stricter')
  assert.equal(comparison.flipped[0].reason, 'outcome')
  assert.doesNotMatch(JSON.stringify(first), /student-secret|proposalId/)
  const second = registry.simulate(id, { actor: AUTHOR, proposals: [] })
  assert.equal(second.run.version, 2)
  assert.equal(second.run.caseSet, 'synthetic')
  const draft = registry.listDrafts().find((d) => d.id === id)
  assert.deepEqual(draft.runs.map((r) => r.version), [1, 2])
  assert.equal(draft.simulation.run.runId, `${id}-run-2`)
  assert.equal(draft.runs[0].comparison.flippedTotal, 25, 'the earlier run is kept, not overwritten')
})
