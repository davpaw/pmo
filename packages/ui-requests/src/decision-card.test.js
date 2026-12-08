import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { apiRequests } from './api.js'
import { requestsPart, seedProposals } from './index.js'
import { renderDecisionInbox } from './ui.js'

// Step 8.1.13: the screens are built from decisionCard. What a decision sends must not change.
const actionsOf = (markup) => [...markup.matchAll(/<button type="submit"[^>]*name="decision" value="([a-z]+)"/g)].map((match) => match[1])
const live = (extra = {}) => ({ id: 'p1', status: 'awaiting_approval', revision: 'r1', intent: { goal: 'Approve a schedule plan' }, steps: [], ...extra })
const inbox = (proposal) => toHtml(apiRequests.render('inbox', { queue: [proposal], recent: [] }, {}))

test('the live decision card sends the same decision values to the same form, with the reason required', () => {
  const out = inbox(live())
  assert.deepEqual(actionsOf(out), ['approve', 'reject'])
  assert.match(out, /<form class="ds-decision__form" data-form="api-decision" data-id="p1" data-revision="r1">/)
  assert.match(out, /<textarea class="ds-decision__reason" id="reason-p1" name="rationale" required rows="3" maxlength="2000">/)
  assert.match(out, /<label class="ds-decision__reason-label" for="reason-p1">Reason<\/label>/)
  assert.match(out, /ds-button--approve/); assert.match(out, /ds-button--decline/)
  assert.deepEqual(actionsOf(inbox(live({ status: 'approved' }))), ['execute'])
  assert.deepEqual(actionsOf(inbox(live({ status: 'rejected' }))), [])
})

test('a proposal that cannot be decided has no form, and a card has no chip, button or card markup of its own', () => {
  const out = inbox(live({ revision: undefined }))
  assert.doesNotMatch(out, /<form|<textarea/)
  assert.doesNotMatch(inbox(live()), /class="btn|class="chip|class="card"/)
})

test('the local decision card keeps its form, reason and decisions', async () => {
  const proposal = seedProposals().find((item) => item.status === 'pending')
  const state = { proposals: [proposal], role: proposal.approverRole, selectedProposalId: proposal.id, consent: {}, platform: { mode: 'live' } }
  const out = toHtml(renderDecisionInbox(state))
  assert.deepEqual(actionsOf(out), ['approve', 'reject'])
  assert.match(out, new RegExp(`data-form="decide" data-id="${proposal.id}"`))
  assert.match(out, /<textarea class="ds-decision__reason" id="reason" name="reason" required rows="3" maxlength="500">/)
  assert.match(out, /data-action="open-drawer" data-topic="proposal" data-ref/)
  assert.doesNotMatch(out, /class="btn/)
  const calls = []
  const form = { dataset: { id: proposal.id }, elements: { reason: { value: 'Checked the policy.' } } }
  requestsPart.bindings.submit.decide({ decide: (...args) => calls.push(args) }, form, { submitter: { value: 'reject' } })
  assert.deepEqual(calls, [[proposal.id, 'reject', 'Checked the policy.']])
})
