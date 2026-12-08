import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { apiRequests } from './api.js'
import { decisionTitle, renderDecisionHeader } from './decision-header.js'

// Step 7.10.57: a decision card opens with what is being decided and its state, from the fields the server sends.

const proposal = (extra = {}) => ({
  id: 'p1', status: 'awaiting_approval', revision: 'r1', agentId: 'scheduling-agent', workUnitIds: ['highered.schedule-optimizer.scenario-approval'],
  intent: { goal: 'Approve a schedule plan' }, createdAt: '2026-12-01T15:30:00Z', expiresAt: '2026-12-15T15:30:00Z',
  decision: { outcome: 'needs_approval', requiredApprovals: [{ role: 'registrar', policyId: 'a' }, { role: 'department-chair', policyId: 'b' }] },
  rationale: 'Open more sections. A person decides.', citations: [{ ref: 'a', label: 'Schedule scenario' }], steps: [], ...extra,
})
const EN = { preferences: { language: 'en-US', locale: 'en-US', timeZone: 'UTC' } }
const ES = { preferences: { language: 'es-US', locale: 'es-US', timeZone: 'UTC' } }
const inbox = (item, state = EN) => toHtml(apiRequests.render('inbox', { queue: [item], recent: [] }, state))

test('the state is a chip in words, with when it was asked and when it lapses, and whose approval it needs', () => {
  const out = toHtml(renderDecisionHeader(proposal(), EN, {}))
  assert.match(out, /ds-pill ds-pill--warn" data-decision-status="awaiting_approval">Waiting for a decision/)
  assert.match(out, /Requested Dec 1, 2026, 3:30 PM/); assert.match(out, /Expires Dec 15, 2026, 3:30 PM/)
  assert.match(out, /Needs approval from: <span class="ds-pill ds-pill--neutral">Registrar<\/span> <span class="ds-pill ds-pill--neutral">Department chair<\/span>/)
})

test('a decided proposal shows its outcome and no expiry; an unknown state is named, not hidden', () => {
  const approved = toHtml(renderDecisionHeader(proposal({ status: 'approved' }), EN, {}))
  assert.match(approved, /ds-pill--ok" data-decision-status="approved">Approved/); assert.doesNotMatch(approved, /Expires/)
  assert.match(toHtml(renderDecisionHeader(proposal({ status: 'rejected' }), EN, {})), /ds-pill--danger[^>]*>Declined/)
  assert.match(toHtml(renderDecisionHeader(proposal({ status: 'somethingnew' }), EN, {})), /Status: somethingnew/)
})

test('it reads in Spanish and escapes what the server sends', () => {
  assert.match(toHtml(renderDecisionHeader(proposal(), ES, {})), /Esperando una decisión/)
  assert.match(toHtml(renderDecisionHeader(proposal(), ES, {})), /Solicitada 1 dic 2026|Solicitada 1 de dic/)
  const out = toHtml(renderDecisionHeader(proposal({ status: '<img src=x onerror=alert(1)>', decision: { requiredApprovals: [{ role: '<b>x</b>' }] } }), EN, { note: '<script>x</script>' }))
  assert.doesNotMatch(out, /<img|<b>x|<script/)
})

test('the inbox card opens with the title in words and the state as a chip, keeps its form, and no longer shows the raw id or status', () => {
  const out = inbox(proposal({ intent: { goal: '' } }))
  assert.match(out, /<h3 id="p1-title">Scenario approval<\/h3>/)
  assert.doesNotMatch(out, /<h3>p1<\/h3>|<p>Status: <strong>/)
  assert.ok(out.indexOf('data-decision-header') < out.indexOf('data-proposal-reasoning') && out.indexOf('data-proposal-reasoning') < out.indexOf('value="approve"'))
  assert.match(out, /data-form="api-decision" data-id="p1" data-revision="r1"/)
  assert.equal(decisionTitle(proposal()), 'Approve a schedule plan')
  assert.equal(decisionTitle({ id: 'x' }), 'x')
})
