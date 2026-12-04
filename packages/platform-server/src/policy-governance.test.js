import test from 'node:test'
import assert from 'node:assert/strict'
import { createMemoryStorage } from '@highered/demo-state'
import { createPolicy, POLICY_METADATA_VERSION } from '../../../src/contracts/policy.js'
import { createPolicyRegistry } from './policy-lifecycle.js'

const A = { id: 'author', kind: 'person', roles: ['policy-author', 'policy-reviewer'] }
const R = { id: 'reviewer', kind: 'person', roles: ['policy-reviewer'] }
const R2 = { id: 'reviewer-2', kind: 'person', roles: ['policy-reviewer'] }
const at = () => '2026-12-04T12:00:00Z'
const base = (id = 'rule', extra = {}) => createPolicy({ id, kind: 'approval_threshold', effect: 'require_approval', approverRole: 'registrar', authority: 'institution', objective: 'Independent review.', explanation: 'A reviewer decides.', effectiveFrom: '2026-01-01', ...extra })
const metadata = (id) => ({ schemaVersion: POLICY_METADATA_VERSION, institutionId: 'north', organizationIds: ['campus'], includeDescendants: true, ownerId: 'owner', workspaceIds: ['records'], moduleIds: ['records'], categories: ['internal'], frameworks: [], jurisdictions: [], roles: [], populations: [], dataClasses: [], duration: 'ongoing', enforcement: 'mapped', reviewBy: '2027-01-01', timezone: 'UTC', sources: [{ id: 'source', reference: 'example://approved-source', section: '1', approvedBy: 'source-owner' }], ruleMappings: [{ ruleId: id, sourceId: 'source', testIds: ['expected-case'] }], relationship: { mode: 'accumulate' }, allowOverride: false })
const create = (options = {}) => createPolicyRegistry({ storage: createMemoryStorage(), now: at, ...options })
const submit = (reg, id) => { reg.simulate(id, { actor: A }); reg.submit(id, { actor: A }) }
const approve = (reg, id, both = false) => { reg.review(id, { actor: R, decision: 'approve', rationale: 'Checked exact report.' }); if (both) reg.review(id, { actor: R2, decision: 'approve', rationale: 'Independent second review.' }) }

test('draft revision clears reviews/assurance and refuses stale clients and mixed-role self-review', () => {
  const reg = create(); reg.seed([base()])
  const d = reg.draft({ actor: A, policy: base('rule', { effectiveFrom: '2026-12-05' }), changeNote: 'Revise.' })
  submit(reg, d.id)
  assert.throws(() => reg.review(d.id, { actor: A, decision: 'approve', rationale: 'I also review.' }), { code: 'SEPARATION_OF_DUTIES' })
  approve(reg, d.id)
  const revised = reg.revise(d.id, { actor: A, policy: { ...d.policy, explanation: 'New wording.' }, changeNote: 'Clarify.', expectedRevision: 1 })
  assert.equal(revised.status, 'draft'); assert.equal(revised.revision, 2)
  assert.deepEqual(revised.reviews, []); assert.equal(revised.simulation, null)
  assert.equal(revised.revisions.length, 1)
  assert.throws(() => reg.revise(d.id, { actor: A, policy: d.policy, changeNote: 'Stale.', expectedRevision: 1 }), { code: 'REVISION_CONFLICT' })
  assert.throws(() => reg.publish(d.id, { actor: A }), { code: 'NOT_APPROVED' })
})

test('scope/source mapping or unrelated baseline changes invalidate an approved review packet', () => {
  let scopeVersion = 1
  const reg = create({ scopeRevision: () => ({ version: scopeVersion }) }); reg.seed([base()])
  const d = reg.draft({ actor: A, policy: base('rule', { effectiveFrom: '2026-12-05' }), changeNote: 'Revise.' })
  submit(reg, d.id); approve(reg, d.id)
  scopeVersion++
  assert.equal(reg.getDraft(d.id).assuranceStale, true)
  assert.throws(() => reg.publish(d.id, { actor: A }), { code: 'ASSURANCE_STALE' })
  submit(reg, d.id); approve(reg, d.id)
  reg.seedMissing([base('another-rule')])
  assert.throws(() => reg.publish(d.id, { actor: A }), { code: 'ASSURANCE_STALE' })
})

test('temporary policies need an expiry plan and source/test mappings; approval records stay version bound', () => {
  const reg = create({ scopeForPolicy: () => ({ institutionId: 'north', organizationId: 'campus' }) })
  reg.seed([createPolicy({ id: 'no-self', kind: 'separation_of_duties', effect: 'deny', effectiveFrom: '2026-01-01', objective: 'Independent decisions.', explanation: 'The subject cannot approve their own work.', conditions: [{ source: { path: 'actor.id' }, operator: 'equals', valueFrom: { path: 'subject.id' } }] })])
  const p = base('temporary', { effectiveFrom: '2026-12-05', metadata: { ...metadata('temporary'), duration: 'temporary' } })
  assert.throws(() => reg.draft({ actor: A, policy: p, changeNote: 'Temporary.' }), { code: 'POLICY_INVALID' })
  p.effectiveUntil = '2026-12-06'; p.metadata.expiryPlan = 'Resume remaining institutional controls.'
  const missing = structuredClone(p); missing.metadata.ruleMappings = []
  assert.throws(() => reg.draft({ actor: A, policy: missing, changeNote: 'Missing tests.' }), { code: 'POLICY_INVALID' })
  const d = reg.draft({ actor: A, policy: p, changeNote: 'Finite change.' })
  submit(reg, d.id); approve(reg, d.id, true)
  const packet = reg.getDraft(d.id)
  assert.ok(packet.reviews.every((r) => r.binding.candidate === packet.simulation.binding.candidate))
  reg.publish(d.id, { actor: A })
  assert.equal(reg.getDraft(d.id).displayState, 'scheduled')
  assert.equal(reg.getDraft(d.id).assuranceStale, false)
  assert.equal(reg.history('temporary')[0].publication.reviewers.length, 2)
  assert.deepEqual(reg.history('temporary')[0].publication.sourceInterpretations[0].approvedBy, ['reviewer', 'reviewer-2'])
})

test('two registry instances reload durable state before publishing and rollback stays a new reviewed successor', () => {
  const storage = createMemoryStorage(); let locks = 0
  storage.withLock = (_key, run) => { locks++; return run() }
  const one = create({ storage }), two = create({ storage })
  one.seed([base()])
  const first = one.draft({ actor: A, policy: base('rule', { effectiveFrom: '2026-12-05' }), changeNote: 'First.' })
  const second = two.draft({ actor: A, policy: base('rule', { effectiveFrom: '2026-12-06' }), changeNote: 'Second.' })
  submit(one, first.id); approve(one, first.id)
  submit(two, second.id); approve(two, second.id)
  two.publish(second.id, { actor: A })
  assert.throws(() => one.publish(first.id, { actor: A }), { code: 'VERSION_CONFLICT' })
  const before = one.history()
  const rollback = one.rollback('rule', { actor: A, version: 1, effectiveFrom: '2026-12-07', changeNote: 'Restore prior behavior through review.' })
  assert.ok(rollback.policy.version > second.policy.version)
  assert.equal(rollback.status, 'draft'); assert.deepEqual(one.history(), before)
  assert.ok(locks > 0)
})

test('publication rechecks independent reviewer authority without accepting a stored role claim as proof', () => {
  let authorized = true
  const reg = create({ reviewerAuthorized: () => authorized }); reg.seed([base()])
  const d = reg.draft({ actor: A, policy: base('rule', { effectiveFrom: '2026-12-05' }), changeNote: 'Change.' })
  submit(reg, d.id); approve(reg, d.id)
  authorized = false
  assert.throws(() => reg.publish(d.id, { actor: A }), { code: 'ASSURANCE_STALE' })
  assert.equal(reg.history().length, 1)
})
