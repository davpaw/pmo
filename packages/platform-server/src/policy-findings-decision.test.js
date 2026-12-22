import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createMemoryStorage } from '@highered/demo-state'
import { createPolicy, POLICY_METADATA_VERSION } from '../../../src/contracts/policy.js'
import { POLICY_SCENARIO_VERSION } from './policy-simulation.js'
import { createPolicyFindings } from './policy-findings.js'
import { createHarness } from './test-harness.js'

// 8.20.16: the owner confirms or dismisses a finding with a reason; who and when are kept; a confirmed finding starts a linked draft.
const unit = () => {
  const storage = createMemoryStorage(), events = [], drafts = []
  let time = '2026-10-18T12:00:00Z'
  const row = { id: 'draft-test', revision: 1, status: 'draft', author: { id: 'author' }, policy: { id: 'test-policy', version: 1, metadata: { institutionId: 'north', organizationIds: ['north'] } }, simulation: { binding: { candidate: 'pinned' }, at: time, analysis: { findings: [{ id: 'warning', code: 'coverage-warning', severity: 'warning', blocking: false, message: 'Unassessed coverage.' }, { id: 'hard', code: 'hard-stop', severity: 'blocking', blocking: true, message: 'Blocked.' }] } }, assuranceStale: false }
  const policies = { listDrafts: () => [structuredClone(row)], history: () => [], draft: (input) => { const made = { id: `draft-${drafts.length + 1}`, fromFinding: input.fromFinding }; drafts.push(made); return made } }
  const catalog = { findingScope: (policy) => structuredClone(policy.metadata), can: (actor, _policy, action) => ['author', 'other-author', 'reader'].includes(actor.id) && (action !== 'write' || actor.id !== 'reader'), revision: () => 'configured', ownerAllowed: () => true }
  const findings = createPolicyFindings({ storage, policies, catalog, now: () => time, audit: (...event) => events.push(event) })
  const owner = { kind: 'person', id: 'author', roles: ['policy-author'] }
  return { findings, owner, events, drafts, setTime: (value) => { time = value }, policies: { row }, catalog }
}

test('the owner confirms or dismisses with a required reason, and who and when are recorded', () => {
  const { findings, owner, events } = unit()
  findings.ingest(owner, 'draft-test')
  const rows = findings.list(owner).rows
  const warning = rows.find((r) => r.type === 'coverage-warning'), hard = rows.find((r) => r.type === 'hard-stop')
  assert.equal(warning.canDecide, true)
  assert.throws(() => findings.decide(owner, warning.id, { decision: 'dismiss', expectedRevision: warning.revision, reason: 'short' }), { code: 'RATIONALE_REQUIRED' })
  assert.throws(() => findings.decide(owner, warning.id, { decision: 'maybe', expectedRevision: warning.revision, reason: 'A long enough reason.' }), { code: 'DECISION_INVALID' })
  assert.throws(() => findings.decide(owner, warning.id, { decision: 'dismiss', expectedRevision: warning.revision + 1, reason: 'A long enough reason.' }), { code: 'REVISION_CONFLICT' })
  assert.throws(() => findings.decide(owner, hard.id, { decision: 'dismiss', expectedRevision: hard.revision, reason: 'A blocking finding must stay.' }), { code: 'POLICY_INVALID' })
  const dismissed = findings.decide(owner, warning.id, { decision: 'dismiss', expectedRevision: warning.revision, reason: 'Coverage is tracked in another report.' })
  assert.equal(dismissed.status, 'dismissed')
  assert.deepEqual({ outcome: dismissed.decision.outcome, reason: dismissed.decision.reason, byId: dismissed.decision.byId, at: dismissed.decision.at }, { outcome: 'dismissed', reason: 'Coverage is tracked in another report.', byId: 'author', at: '2026-10-18T12:00:00.000Z'.replace('.000', '') })
  assert.equal(dismissed.history.at(-1).action, 'owner-dismissed')
  assert.equal(findings.list(owner).rows.find((r) => r.id === hard.id).status, 'open', 'a dismissal does not touch another finding')
  assert.throws(() => findings.decide(owner, warning.id, { decision: 'confirm', expectedRevision: dismissed.revision, reason: 'Already decided, reopen it first.' }), { code: 'INVALID_STATE' })
  const reopened = findings.decide(owner, warning.id, { decision: 'reopen', expectedRevision: dismissed.revision })
  assert.equal(reopened.status, 'open');assert.equal(reopened.decision, undefined);assert.equal(reopened.history.at(-1).action, 'owner-reopened')
  assert.ok(events.some(([type, , payload]) => type === 'policy.finding_decision' && payload.decision === 'dismiss' && payload.findingId === warning.id))
  assert.ok(events.some(([type, , payload]) => type === 'policy.finding_decision' && payload.decision === 'reopen'))
})

test('a reader, another role or a service actor cannot decide', () => {
  const { findings, owner } = unit()
  findings.ingest(owner, 'draft-test')
  const warning = findings.list(owner).rows.find((r) => r.type === 'coverage-warning')
  const reader = { kind: 'person', id: 'reader', roles: ['policy-author'] }, reviewer = { kind: 'person', id: 'other-author', roles: ['policy-reviewer'] }
  const input = { decision: 'dismiss', expectedRevision: warning.revision, reason: 'A long enough reason.' }
  assert.equal(findings.list(reader).rows[0].canDecide, false)
  assert.throws(() => findings.decide(reader, warning.id, input), { code: 'ROLE_REQUIRED' }, 'a reader without write scope')
  assert.throws(() => findings.decide(reviewer, warning.id, input), { code: 'ROLE_REQUIRED' }, 'a reviewer who does not hold the author role')
  assert.throws(() => findings.decide({ kind: 'system', id: 'monitor', roles: ['policy-author'] }, warning.id, input), { code: 'POLICY_SCOPE_REQUIRED' }, 'a service actor is outside every scope')
})

test('an assigned owner is the only one who decides; others in scope are refused', () => {
  const { findings, owner } = unit()
  findings.ingest(owner, 'draft-test')
  const warning = findings.list(owner).rows.find((r) => r.type === 'coverage-warning')
  const assigned = findings.act({ kind: 'person', id: 'author', roles: ['policy-author'] }, warning.id, { action: 'assign', expectedRevision: warning.revision, ownerId: 'other-author', dueAt: '2026-10-30' })
  assert.equal(assigned.canDecide, false, 'the author is no longer the assigned owner')
  assert.throws(() => findings.decide(owner, warning.id, { decision: 'dismiss', expectedRevision: assigned.revision, reason: 'A long enough reason.' }), { code: 'ROLE_REQUIRED' })
  const second = { kind: 'person', id: 'other-author', roles: ['policy-author'] }
  assert.equal(findings.decide(second, warning.id, { decision: 'confirm', expectedRevision: assigned.revision, reason: 'The assigned owner agrees.' }).decision.byId, 'other-author')
})

test('a confirmed finding starts one draft that links back to it', () => {
  const { findings, owner, drafts, events } = unit()
  findings.ingest(owner, 'draft-test')
  const hard = findings.list(owner).rows.find((r) => r.type === 'hard-stop')
  assert.throws(() => findings.startDraft(owner, hard.id, { expectedRevision: hard.revision }), { code: 'INVALID_STATE' }, 'confirm first')
  const confirmed = findings.decide(owner, hard.id, { decision: 'confirm', expectedRevision: hard.revision, reason: 'The owner agrees this is a real gap.' })
  assert.equal(confirmed.decision.outcome, 'confirmed');assert.equal(confirmed.status, 'open')
  const started = findings.startDraft(owner, hard.id, { expectedRevision: confirmed.revision, changeNote: 'Fix the gap.' })
  assert.equal(started.finding.correctiveDraftId, started.draft.id);assert.deepEqual(drafts[0].fromFinding, { id: hard.id, draftId: 'draft-test' })
  assert.throws(() => findings.startDraft(owner, hard.id, { expectedRevision: started.finding.revision }), { code: 'INVALID_STATE' })
  assert.throws(() => findings.decide(owner, hard.id, { decision: 'reopen', expectedRevision: started.finding.revision }), { code: 'INVALID_STATE' }, 'not once a draft is under way')
  assert.ok(events.some(([type]) => type === 'policy.finding_draft_started'))
})

const metadata = { schemaVersion: POLICY_METADATA_VERSION, institutionId: 'north', organizationIds: ['north'], includeDescendants: true, ownerId: 'author-1', workspaceIds: ['records'], moduleIds: ['records'], categories: ['privacy'], frameworks: ['ferpa'], jurisdictions: [], roles: [], populations: [], dataClasses: [], duration: 'ongoing', enforcement: 'mapped', reviewBy: '2031-01-01', timezone: 'UTC', sources: [{ id: 'source', reference: 'example://source', section: '1', approvedBy: 'admin-1' }], relationship: { mode: 'accumulate' }, allowOverride: false, ruleMappings: [{ ruleId: 'release', sourceId: 'source', testIds: ['consent-case'] }] }
const policy = () => createPolicy({ id: 'release', title: 'Consent for release', kind: 'consent', effect: 'require_consent', consentScope: 'records-release', effectiveFrom: '2030-01-01', objective: 'Respect consent', explanation: 'Get consent before release.', appliesTo: { workUnitIds: ['highered.records.transcript'] }, metadata })
const scenario = (outcome) => ({ schemaVersion: POLICY_SCENARIO_VERSION, id: 'consent-case', at: '2030-01-01T00:00:00Z', proposal: { steps: [{ workUnitId: 'highered.records.transcript', payload: {} }] }, context: { actor: { id: 'synthetic-author', roles: ['student'] }, subject: { id: 'synthetic-student' }, policyScope: { institutionId: 'north', organizationId: 'north', ancestorIds: [] }, consent: { scopes: [] } }, expected: { outcome } })

test('over the API: the decision route, its ledger events and the linked draft', async (t) => {
  const h = createHarness({ seedPolicies: [] });t.after(() => fs.rmSync(h.dir, { recursive: true, force: true }))
  const configuration = { ownerId: 'author-1', requirementsOwnerId: 'author-1', organizations: [{ id: 'north', institutionId: 'north', parentId: null }], assignments: [{ actorId: 'author-1', institutionId: 'north', organizationIds: ['north'], actions: ['read', 'write'] }, { actorId: 'reviewer-1', institutionId: 'north', organizationIds: ['north'], actions: ['read', 'review'] }], requirements: [] }
  assert.equal((await h.call('admin-1', 'POST', '/v1/platform/policy-catalog/configuration', { body: { configuration } })).status, 200)
  const made = await h.call('author-1', 'POST', '/v1/platform/policies/drafts', { body: { policy: policy(), changeNote: 'Test consent policy.' } })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  assert.equal((await h.call('author-1', 'POST', `/v1/platform/policies/drafts/${made.body.draft.id}/simulate`, { body: { scenarios: [scenario('allow')] } })).status, 200)
  const finding = (await h.call('author-1', 'GET', '/v1/platform/policy-findings')).body.rows.find((r) => r.type === 'expected-decision-mismatch')
  assert.ok(finding);assert.equal(finding.canDecide, true)
  const path = `/v1/platform/policy-findings/${finding.id}`
  const body = { decision: 'confirm', expectedRevision: finding.revision, reason: 'The owner confirms this gap is real.' }
  // A reader (reviewer scope, no author role), a person outside the scope and a person with no policy role are all refused.
  assert.equal((await h.call('reviewer-1', 'POST', `${path}/decision`, { body })).status, 403)
  assert.equal((await h.call('reviewer-2', 'POST', `${path}/decision`, { body })).status, 403)
  assert.equal((await h.call('student-1', 'POST', `${path}/decision`, { body })).status, 403)
  assert.equal((await h.call('author-1', 'POST', `${path}/decision`, { body: { ...body, reason: '' } })).body.error.code, 'RATIONALE_REQUIRED')
  assert.equal((await h.call('author-1', 'POST', `${path}/draft`, { body: { expectedRevision: finding.revision } })).body.error.code, 'INVALID_STATE', 'confirm first')
  assert.equal((await h.call('reviewer-1', 'GET', '/v1/platform/policy-findings')).body.rows.find((r) => r.id === finding.id).canDecide, false)
  const confirmed = await h.call('author-1', 'POST', `${path}/decision`, { body })
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));assert.equal(confirmed.body.finding.decision.outcome, 'confirmed');assert.equal(confirmed.body.finding.decision.byId, 'author-1')
  const stale = await h.call('author-1', 'POST', `${path}/decision`, { body })
  assert.equal(stale.status, 409, 'the revision moved on')
  const started = await h.call('author-1', 'POST', `${path}/draft`, { body: { expectedRevision: confirmed.body.finding.revision } })
  assert.equal(started.status, 201, JSON.stringify(started.body))
  assert.equal(started.body.draft.fromFinding.id, finding.id);assert.equal(started.body.finding.correctiveDraftId, started.body.draft.id)
  const listed = (await h.call('author-1', 'GET', '/v1/platform/policies/drafts')).body.drafts.find((d) => d.id === started.body.draft.id)
  assert.equal(listed.fromFinding.id, finding.id, 'the draft list carries the link back')
  const types = h.api.audit.entries().map((row) => row.event.type)
  assert.ok(types.includes('policy.finding_decision') && types.includes('policy.finding_draft_started'))
  assert.ok(h.api.audit.entries().some((row) => row.event.type === 'policy.drafted' && row.event.payload.findingId === finding.id))
})
