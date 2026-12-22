import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createPolicy } from '../../../src/contracts/policy.js'
import { createHarness, TEST_POLICIES } from './test-harness.js'

// 8.20.20: a submitted draft records a due target; overdue is computed at read time from the server clock; a decided review is
// readable with its reviewer id, reason and time by the people who may read the draft, and by nobody else.
const overload = () => createPolicy({
  id: 'c.overload', title: 'Credit overload review', kind: 'approval_threshold', effect: 'require_approval', approverRole: 'advisor', effectiveFrom: '2026-01-01',
  appliesTo: { workUnitIds: ['highered.academics.academic-plan'] }, explanation: 'A load above the limit needs an advisor.', objective: 'Protect students from loads they are unlikely to finish.',
  conditions: [{ source: { path: 'payload.credits' }, operator: 'gte', value: 18 }],
})
const DAY = 86400000
const listed = async (h, who, id) => (await h.call(who, 'GET', '/v1/platform/policies/drafts')).body.drafts.find((d) => d.id === id)

test('over the API: submission stores a five-day due target, overdue follows the server clock, and the assurance read counts it apart from the policy review-by count', async (t) => {
  const h = createHarness({ seedPolicies: [...TEST_POLICIES, overload()] }); t.after(() => fs.rmSync(h.dir, { recursive: true, force: true }))
  const made = await h.call('author-1', 'POST', '/v1/platform/policy-assistant/proposals', { body: { request: 'raise the credit overload limit to 20' } })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const id = made.body.draft.id
  assert.equal((await h.call('author-1', 'POST', `/v1/platform/policies/drafts/${id}/adopt`, { body: {} })).status, 200)
  assert.equal((await h.call('author-1', 'POST', `/v1/platform/policies/drafts/${id}/simulate`, { body: { scenarios: [] } })).status, 200)
  assert.equal((await listed(h, 'author-1', id)).dueAt, undefined, 'no due time before submission')
  const sent = await h.call('author-1', 'POST', `/v1/platform/policies/drafts/${id}/submit`, { body: {} })
  assert.equal(sent.status, 200, JSON.stringify(sent.body))
  const { submittedAt, dueAt } = sent.body.draft
  assert.equal(dueAt, new Date(Date.parse(submittedAt) + 5 * DAY).toISOString())
  let seen = await listed(h, 'reviewer-1', id)
  assert.deepEqual({ dueAt: seen.dueAt, overdue: seen.overdue }, { dueAt, overdue: false })
  h.advance(5 * DAY + 3600_000); h.renewTokens()
  seen = await listed(h, 'reviewer-1', id)
  assert.deepEqual({ dueAt: seen.dueAt, overdue: seen.overdue }, { dueAt, overdue: true })
  assert.equal((await listed(h, 'author-1', id)).overdue, true)
  // The existing overdueReviews count is for policies past their own review-by date and is unchanged; overdue draft reviews are counted apart.
  const counts = (await h.call('author-1', 'GET', '/v1/platform/policy-assurance')).body.counts
  assert.equal(counts.overdueDraftReviews, 1); assert.equal(counts.overdueReviews, 0)
})

test('over the API: a decided review is listed with the reviewer id, reason and time, and a person without a policy role reads nothing', async (t) => {
  const h = createHarness({ seedPolicies: [...TEST_POLICIES, overload()] }); t.after(() => fs.rmSync(h.dir, { recursive: true, force: true }))
  const made = await h.call('author-1', 'POST', '/v1/platform/policy-assistant/proposals', { body: { request: 'raise the credit overload limit to 20' } })
  const id = made.body.draft.id
  await h.call('author-1', 'POST', `/v1/platform/policies/drafts/${id}/adopt`, { body: {} })
  await h.call('author-1', 'POST', `/v1/platform/policies/drafts/${id}/simulate`, { body: { scenarios: [] } })
  assert.equal((await h.call('author-1', 'POST', `/v1/platform/policies/drafts/${id}/submit`, { body: {} })).status, 200)
  const decided = await h.call('reviewer-1', 'POST', `/v1/platform/policies/drafts/${id}/review`, { body: { decision: 'changes', rationale: 'Name the offices that are covered.' } })
  assert.equal(decided.status, 200, JSON.stringify(decided.body))
  const seen = await listed(h, 'reviewer-1', id)
  assert.equal(seen.overdue, false)
  const entry = seen.reviewHistory.at(-1)
  assert.deepEqual({ actorId: entry.actorId, decision: entry.decision, rationale: entry.rationale, at: entry.at }, { actorId: 'reviewer-1', decision: 'changes', rationale: 'Name the offices that are covered.', at: new Date(h.clock.time).toISOString() })
  assert.equal((await h.call('student-1', 'GET', '/v1/platform/policies/drafts')).status, 403, 'a person with no policy role reads no decided reviews')
})
