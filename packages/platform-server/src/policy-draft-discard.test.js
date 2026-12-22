import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createPolicy } from '../../../src/contracts/policy.js'
import { createHarness, TEST_POLICIES } from './test-harness.js'

// 8.20.19: an author discards or duplicates their own draft over the API. Discard keeps the record; duplicate starts clean.
const overload = () => createPolicy({
  id: 'c.overload', title: 'Credit overload review', kind: 'approval_threshold', effect: 'require_approval', approverRole: 'advisor', effectiveFrom: '2026-01-01',
  appliesTo: { workUnitIds: ['highered.academics.academic-plan'] }, explanation: 'A load above the limit needs an advisor.', objective: 'Protect students from loads they are unlikely to finish.',
  conditions: [{ source: { path: 'payload.credits' }, operator: 'gte', value: 18 }],
})
const setup = (t) => { const h = createHarness({ seedPolicies: [...TEST_POLICIES, overload()] }); t.after(() => fs.rmSync(h.dir, { recursive: true, force: true })); return h }
const base = '/v1/platform/policies/drafts'
const list = async (h, who) => (await h.call(who, 'GET', base)).body.drafts
const make = async (h, note = 'Reword it') => {
  const made = await h.call('author-1', 'POST', base, { body: { policy: { ...overload(), explanation: `A load above the limit needs an advisor. (${note})` }, changeNote: note } })
  assert.equal(made.status, 201, JSON.stringify(made.body)); return made.body.draft
}

test('discard and duplicate are offered only to the author of the draft, and only in the right state', async (t) => {
  const h = setup(t)
  const draft = await make(h)
  const mine = (await list(h, 'author-1')).find((d) => d.id === draft.id)
  assert.ok(mine.capabilities.actions.includes('discard'))
  assert.equal(mine.capabilities.actions.includes('duplicate'), false, 'the policy already has this open draft')
  const reviewerView = (await list(h, 'reviewer-1')).find((d) => d.id === draft.id)
  assert.equal(reviewerView.capabilities.actions.includes('discard') || reviewerView.capabilities.actions.includes('duplicate'), false)
  for (const op of ['discard', 'duplicate']) {
    assert.equal((await h.call('reviewer-1', 'POST', `${base}/${draft.id}/${op}`, { body: {} })).status, 403, `reviewer ${op}`)
    assert.equal((await h.call('student-1', 'POST', `${base}/${draft.id}/${op}`, { body: {} })).status, 403, `student ${op}`)
    assert.equal((await h.call('author-1', 'POST', `${base}/${draft.id}x/${op}`, { body: {} })).status, 404, `${op} on a missing draft`)
  }
})

test('a draft in review cannot be discarded until a reviewer returns it; the discarded draft stays listed and in the ledger', async (t) => {
  const h = setup(t)
  const asked = await h.call('author-1', 'POST', '/v1/platform/policy-assistant/proposals', { body: { request: 'raise the credit overload limit to 20' } })
  const draft = asked.body.draft
  assert.equal((await h.call('author-1', 'POST', `${base}/${draft.id}/adopt`, { body: {} })).status, 200)
  assert.equal((await h.call('author-1', 'POST', `${base}/${draft.id}/simulate`, { body: { scenarios: [] } })).status, 200)
  const sub = await h.call('author-1', 'POST', `${base}/${draft.id}/submit`, { body: {} })
  assert.equal(sub.status, 200, JSON.stringify(sub.body))
  const inReview = (await list(h, 'author-1')).find((d) => d.id === draft.id)
  assert.equal(inReview.capabilities.actions.includes('discard'), false)
  const refused = await h.call('author-1', 'POST', `${base}/${draft.id}/discard`, { body: {} })
  assert.equal(refused.status, 409);assert.equal(refused.body.error.code, 'IN_REVIEW')
  assert.equal((await h.call('reviewer-1', 'POST', `${base}/${draft.id}/review`, { body: { decision: 'changes', rationale: 'Name the offices.' } })).status, 200)
  assert.ok((await list(h, 'author-1')).find((d) => d.id === draft.id).capabilities.actions.includes('discard'), 'offered again once it is returned')
  const done = await h.call('author-1', 'POST', `${base}/${draft.id}/discard`, { body: { reason: 'Not needed any more' } })
  assert.equal(done.status, 200, JSON.stringify(done.body));assert.equal(done.body.draft.status, 'discarded')
  const row = (await list(h, 'author-1')).find((d) => d.id === draft.id)
  assert.equal(row.status, 'discarded');assert.equal(row.discard.reason, 'Not needed any more');assert.equal(row.reviewHistory.at(-1).decision, 'changes')
  assert.deepEqual(row.capabilities.actions, ['duplicate'], 'nothing but duplicate is left on a discarded draft')
  assert.equal(h.api.audit.entries().some((e) => e.event.type === 'policy.draft_discarded' && e.event.payload.draftId === draft.id && e.event.payload.from === 'draft'), true)
  assert.equal((await h.call('author-1', 'POST', `${base}/${draft.id}/submit`, { body: {} })).status, 409)
})

test('duplicate copies the proposed value only: no reviews, simulation or finding link, and one open draft per policy', async (t) => {
  const h = setup(t)
  const draft = await make(h)
  await h.call('author-1', 'POST', `${base}/${draft.id}/simulate`, { body: { scenarios: [] } })
  const open = await h.call('author-1', 'POST', `${base}/${draft.id}/duplicate`, { body: {} })
  assert.equal(open.status, 409);assert.equal(open.body.error.code, 'DRAFT_EXISTS')
  assert.equal((await h.call('author-1', 'POST', `${base}/${draft.id}/discard`, { body: {} })).status, 200)
  const copy = await h.call('author-1', 'POST', `${base}/${draft.id}/duplicate`, { body: { changeNote: 'Second attempt' } })
  assert.equal(copy.status, 201, JSON.stringify(copy.body))
  const row = (await list(h, 'author-1')).find((d) => d.id === copy.body.draft.id)
  assert.notEqual(row.id, draft.id);assert.equal(row.status, 'draft');assert.equal(row.simulation, null);assert.deepEqual(row.reviews, [])
  assert.equal(row.changeNote, 'Second attempt');assert.equal(row.duplicatedFrom.id, draft.id);assert.equal(row.fromFinding, undefined)
  assert.equal(row.policy.explanation, '\u0041 load above the limit needs an advisor. (Reword it)')
  assert.equal(h.api.audit.entries().some((e) => e.event.type === 'policy.draft_duplicated' && e.event.payload.duplicatedFrom === draft.id), true)
  assert.equal((await h.call('author-1', 'POST', `${base}/${draft.id}/duplicate`, { body: {} })).status, 409, 'the copy is now the open draft')
})

test('the assistant\'s draft keeps its two-reviewer rule when duplicated, and a taken proposal is the only one that can be', async (t) => {
  const h = setup(t)
  const made = await h.call('author-1', 'POST', '/v1/platform/policy-assistant/proposals', { body: { request: 'raise the credit overload limit to 20' } })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const id = made.body.draft.id
  assert.equal((await h.call('author-1', 'POST', `${base}/${id}/discard`, { body: {} })).status, 403, 'a proposal is the assistant\'s until the author takes it')
  assert.equal((await h.call('author-1', 'POST', `${base}/${id}/duplicate`, { body: {} })).status, 409)
  assert.equal((await h.call('author-1', 'POST', `${base}/${id}/adopt`, { body: {} })).status, 200)
  assert.equal((await h.call('author-1', 'POST', `${base}/${id}/discard`, { body: {} })).status, 200)
  const copy = await h.call('author-1', 'POST', `${base}/${id}/duplicate`, { body: {} })
  assert.equal(copy.status, 201, JSON.stringify(copy.body))
  assert.equal(copy.body.draft.requiredReviews, 2);assert.equal(copy.body.draft.assistant, undefined)
})
