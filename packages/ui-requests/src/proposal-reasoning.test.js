import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { apiRequests } from './api.js'
import { renderProposalReasoning } from './proposal-reasoning.js'

const drafted = {
  id: 'p1', status: 'awaiting_approval', revision: 'r1', agentId: 'scheduling-agent', intent: { goal: 'Approve a schedule plan' },
  rationale: 'Open more sections <b>before</b> registration. (Demonstration response written for this demo, not from a live model)',
  citations: [{ ref: 'a', label: 'Schedule scenario for 2026-fall' }, { ref: 'b', label: 'Simulation at 120% demand' }],
  steps: [{ workUnitId: 'highered.schedule-optimizer.scenario-approval', payload: { term: '2026-fall', demandPct: 120, roomOutage: null, nested: { skip: true } } }],
}
const page = (proposal, state = {}) => toHtml(apiRequests.render('inbox', { queue: [proposal], recent: [] }, state))
const before = (markup, a, b) => assert.ok(markup.indexOf(a) >= 0 && markup.indexOf(a) < markup.indexOf(b), `${a} should come before ${b}`)

test('the approver sees who drafted it, why, what it read and what it assumes, before the decision buttons', () => {
  const out = page(drafted)
  for (const text of ['scheduling-agent', 'not from a live model', 'Schedule scenario for 2026-fall', 'Simulation at 120% demand', 'term: 2026-fall', 'demandPct: 120']) assert.ok(out.includes(text), text)
  assert.ok(out.includes('Open more sections &lt;b&gt;before&lt;/b&gt;'), 'agent text is escaped')
  assert.doesNotMatch(toHtml(renderProposalReasoning(drafted)), /nested|skip/)
  before(out, 'data-reasoning-rationale', 'name="decision" value="approve"')
  before(out, 'data-reasoning-citations', 'name="decision" value="reject"')
  before(out, 'data-reasoning-assumptions', 'name="decision" value="approve"')
})

test('the decision form is unchanged: reason required, base revision carried', () => {
  const out = page(drafted)
  assert.match(out, /data-form="api-decision" data-id="p1" data-revision="r1"/)
  assert.match(out, /name="rationale" required/)
})

test('a proposal with no rationale or citations says so and still has its decision form', () => {
  const out = page({ id: 'p2', status: 'awaiting_approval', revision: 'r2', intent: { goal: 'x' }, steps: [] })
  assert.match(out, /no rationale on file/)
  assert.match(out, /cites no records/)
  assert.match(out, /states no assumptions/)
  assert.match(out, /value="approve"/)
})

test('the reasoning reads in Spanish', () => {
  const out = toHtml(renderProposalReasoning(drafted, { preferences: { language: 'es', locale: 'es' } }))
  assert.match(out, /Redactado por scheduling-agent/)
  assert.match(out, /Qué supone el plan/)
  assert.doesNotMatch(out, /How this was drafted/)
})

test('dropping the rationale or the citations from the view fails', () => {
  const out = page(drafted)
  assert.match(out, /data-reasoning-rationale>/)
  assert.match(out, /data-reasoning-citations>/)
  assert.doesNotMatch(out, /data-reasoning-rationale="none"|data-reasoning-citations="none"/)
})
