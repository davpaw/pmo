import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { createRegistrarApi } from './api.js'

const item = {
  id: 'p1', status: 'awaiting_approval', revision: 'r1', agentId: 'scheduling-agent', workUnitIds: ['highered.schedule-optimizer.scenario-approval'],
  intent: { goal: 'Approve a schedule plan' }, rationale: 'Open more sections. A person decides.', citations: [{ ref: 'a', label: 'Schedule scenario for 2026-fall' }],
  steps: [{ workUnitId: 'highered.schedule-optimizer.scenario-approval', payload: { term: '2026-fall', demandPct: 120 } }],
}
const gate = (proposal, state = {}) => toHtml(createRegistrarApi().render('scenario-gate', { queue: [proposal], recent: [] }, state))

test("the registrar's scenario gate shows the agent's reasoning before approve and reject", () => {
  const out = gate(item)
  for (const text of ['Open more sections. A person decides.', 'Schedule scenario for 2026-fall', 'demandPct: 120', 'scheduling-agent']) assert.ok(out.includes(text), text)
  assert.ok(out.indexOf('data-reasoning-rationale') < out.indexOf('value="approve"'))
  assert.ok(out.indexOf('data-reasoning-citations') < out.indexOf('value="reject"'))
  assert.match(out, /data-form="scenario-decision" data-id="p1" data-revision="r1"/)
  assert.match(out, /name="rationale" required minlength="3"/)
})

test('a proposal with no reasoning says so and can still be decided', () => {
  const out = gate({ ...item, rationale: undefined, citations: undefined, steps: [], agentId: undefined })
  assert.match(out, /no rationale on file/)
  assert.match(out, /value="approve"/)
})

test('the gate reads in Spanish', () => {
  assert.match(gate(item, { preferences: { language: 'es', locale: 'es' } }), /Cómo se redactó/)
})

test('the gate card opens with a designed header and keeps the full record one click away', () => {
  const out = gate(item)
  assert.match(out, /data-decision-header/); assert.match(out, /Waiting for a decision/)
  assert.match(out, /<details><summary>Record details<\/summary>/)
  assert.doesNotMatch(out, /<p>Status: <strong>/)
})
