import test from 'node:test'
import assert from 'node:assert/strict'
import { decisionCard, toHtml } from '@highered/shared-ui'
import { renderStudio } from './views.js'
import { POLICIES } from './policies.js'

// Step 8.1.15: the studio review is a shared decision card; the decision it sends does not change.
const policy = POLICIES[0]
const draft = (extra = {}) => ({ id: 'd1', policyId: policy.id, currentValue: policy.param.min, newValue: policy.param.min + 1, status: 'in-review', approvals: [], required: 1, timeline: [], simulation: null, assessment: null, ...extra })
const state = (drafts, role = 'reviewer') => ({ role, drafts, policies: POLICIES.map((entry) => ({ id: entry.id, version: 1, value: entry.param.min })), platform: { mode: 'live' } })
const meta = { grants: { reviewer: ['policy.review'], author: ['policy.author'] } }

test('a reviewer sees the review as a decision card with the same form, field and decisions', () => {
  const out = toHtml(renderStudio(state([draft()]), meta))
  assert.match(out, /<form class="ds-decision__form" data-form="review" data-id="d1">/)
  assert.match(out, /id="note-d1" name="note" required/)
  assert.deepEqual([...out.matchAll(/name="decision" value="([a-z]+)"/g)].map((match) => match[1]), ['approve', 'reject'])
})

test('an author, or someone who already reviewed, gets no review form', () => {
  assert.doesNotMatch(toHtml(renderStudio(state([draft()], 'author'), meta)), /data-form="review"/)
  assert.doesNotMatch(toHtml(renderStudio(state([draft({ approvals: [{ role: 'reviewer', by: 'R', note: 'ok' }] })]), meta)), /data-form="review"/)
})

test('the shared card is what renders it', () => {
  assert.equal(typeof decisionCard, 'function')
  assert.doesNotMatch(toHtml(renderStudio(state([draft()]), meta)), /class="chip|class="card" aria-labelledby="draft-/)
})

// Step 8.1.19: the server policy review is a decision card too.
import { createGovernanceApi } from './api.js'
const drafts = { drafts: [{ id: 'd1', policy: { title: 'Review high amounts' }, status: 'in_review' }] }

test('the server policy review keeps its form, reason and decision values', () => {
  const out = toHtml(createGovernanceApi({ reviewer: true }).render('policy-drafts', drafts, { actor: { id: 'a' } }))
  assert.match(out, /data-form="api-policy-review" data-id="d1"/)
  assert.match(out, /name="rationale" required/)
  assert.deepEqual([...out.matchAll(/name="decision" value="([a-z]+)"/g)].map((match) => match[1]), ['approve', 'reject'])
  assert.doesNotMatch(out, /<select name="decision"/)
  assert.doesNotMatch(toHtml(createGovernanceApi({}).render('policy-drafts', drafts, {})), /<form|<textarea/)
})

test('the review sends the pressed button, falling back to a select', async () => {
  const api = createGovernanceApi({ reviewer: true })
  const calls = []
  const store = { getState: () => ({ actor: { id: 'a' } }), change: async (...args) => { calls.push(args); return { status: 200 } }, load: async () => {} }
  const form = { dataset: { id: 'd1' }, elements: { namedItem: (name) => ({ rationale: { value: ' Checked. ' }, decision: { value: 'approve' } })[name] } }
  await api.bindings.submit['api-policy-review'](store, form, { submitter: { value: 'reject' } })
  await api.bindings.submit['api-policy-review'](store, form, {})
  assert.deepEqual(calls.map((call) => call[1].decision), ['reject', 'approve'])
  assert.deepEqual(calls[0][1], { decision: 'reject', rationale: 'Checked.' })
})
