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
