import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { renderWorkflowReview, workflowReviewAllows, workflowReviewBindings } from './workflow-review.js'
import { WORKFLOW_CONTRACT_VERSION } from '../../../src/contracts/workflow.js'
const review = { id: 'wfr-test', title: '<script>Title</script>', authorId: 'author', revision: 3, status: 'in_review', digest: 'exact-version', contractVersion: WORKFLOW_CONTRACT_VERSION, workspace: { title: 'Safe structure' }, changes: Array.from({ length: 120 }, (_, n) => ({ kind: 'node-added', label: `Change ${n}` })), simulation: { effectsExecuted: 0 }, submittedAt: '2026-12-04T15:00:00Z' }
test('review detail escapes server text, shows every diff and offers decisions only on a supported independently authored version', () => {
  const html = toHtml(renderWorkflowReview(review, { detail: true, actorId: 'reviewer' }))
  assert.match(html, /&lt;script&gt;Title&lt;\/script&gt;/)
  assert.match(html, /Change 119/)
  assert.match(html, /data-digest="exact-version"/)
  assert.match(html, /data-form="api-workflow-decision"/)
  assert.doesNotMatch(toHtml(renderWorkflowReview(review, { detail: true, actorId: 'author' })), /data-form=/)
  assert.doesNotMatch(toHtml(renderWorkflowReview({ ...review, contractVersion: 'unknown' }, { detail: true })), /data-form=/)
  assert.doesNotMatch(toHtml(renderWorkflowReview(review)), /data-form=/)
})
test('review controls send only the exact revision and digest to the review API; activation is not allowed here', async () => {
  let call
  await workflowReviewBindings.submit['api-workflow-decision']({ change: (...args) => { call = args } }, { dataset: { id: review.id, revision: '3', digest: review.digest }, elements: { rationale: { value: 'Examined every path.' } } }, { submitter: { value: 'approve' } })
  assert.deepEqual(call, ['/v1/platform/workflows/reviews/wfr-test/approve', { baseRevision: 3, digest: 'exact-version', rationale: 'Examined every path.' }])
  assert.equal(workflowReviewAllows('/v1/platform/workflows/reviews/wfr-test/approve', 'POST'), true)
  for (const path of ['/v1/platform/workflows/drafts/id/activate', '/v1/platform/workflows/reviews/id/execute', '/v1/platform/workflows/reviews/id/approve?other=1']) assert.equal(workflowReviewAllows(path, 'POST'), false)
})
