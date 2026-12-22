import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createPolicy } from '../../../src/contracts/policy.js'
import { interpretPolicyRequest, numericBounds, POLICY_ASSISTANT_ACTOR } from './policy-assistant.js'
import { createHarness, TEST_POLICIES } from './test-harness.js'

// 8.20.17: a sentence becomes a proposal through the policy assistant. It never adopts, simulates, submits, reviews or publishes;
// a condition the policy does not hold is refused with a reason; the reviewers see the request's effect from a recorded simulation.
const overload = () => createPolicy({
  id: 'c.overload', title: 'Credit overload review', kind: 'approval_threshold', effect: 'require_approval', approverRole: 'advisor', effectiveFrom: '2026-01-01',
  appliesTo: { workUnitIds: ['highered.academics.academic-plan'] }, explanation: 'A load above the limit needs an advisor.', objective: 'Protect students from loads they are unlikely to finish.',
  conditions: [{ source: { path: 'payload.credits' }, operator: 'gte', value: 18 }],
})
const transfer = () => createPolicy({
  id: 'c.transfer', title: 'Transfer credit review', kind: 'approval_threshold', effect: 'require_approval', approverRole: 'registrar', effectiveFrom: '2026-01-01',
  appliesTo: { workUnitIds: ['highered.academics.academic-plan'] }, explanation: 'Transfers above the limit need review.', objective: 'Keep degree credit from entering the record unreviewed.',
  conditions: [{ source: { path: 'payload.credits' }, operator: 'gte', value: 12 }, { source: { path: 'payload.terms' }, operator: 'gte', value: 2 }],
})
const sample = () => [overload(), transfer()]

test('the reading names one policy and one number, and refuses every condition it cannot hold', () => {
  const ok = interpretPolicyRequest('raise the credit overload limit to 20', sample())
  assert.equal(ok.ok, true);assert.equal(ok.policy.id, 'c.overload');assert.equal(ok.value, 20)
  assert.equal(interpretPolicyRequest('subir el límite de sobrecarga de créditos a 20', [{ ...overload(), title: 'Revisión de sobrecarga de créditos' }]).value, 20)
  assert.equal(interpretPolicyRequest('change the overload review from 18 to 21', sample()).value, 21)
  for (const [words, cue] of [['allow 20 credits for seniors in good standing', 'standing'], ['raise overload to 20 only for seniors', 'class year'], ['raise overload review to 20 unless they are on probation', 'standing'], ['permitir 20 créditos para estudiantes de último año', 'class year'], ['overload review to 20 for athletes', 'group']]) {
    const out = interpretPolicyRequest(words, sample())
    assert.equal(out.code, 'UNSUPPORTED_CONDITION', words);assert.equal(out.cue, cue, words)
  }
  assert.equal(interpretPolicyRequest('', sample()).code, 'EMPTY')
  assert.equal(interpretPolicyRequest('make things better 20', sample()).code, 'NO_POLICY')
  assert.equal(interpretPolicyRequest('raise the overload review', sample()).code, 'NO_VALUE')
  assert.equal(interpretPolicyRequest('overload review 19 or 20', sample()).code, 'AMBIGUOUS_VALUE')
  assert.equal(interpretPolicyRequest('credit review to 20', sample()).code, 'AMBIGUOUS_POLICY')
  assert.equal(interpretPolicyRequest('transfer credit review to 20', sample()).code, 'AMBIGUOUS_CONDITION', 'a policy with two numbers is not guessed')
  assert.equal(interpretPolicyRequest('overload review to 18', sample()).code, 'NO_CHANGE')
  assert.equal(numericBounds(transfer().conditions).length, 2)
  assert.equal(numericBounds([{ operator: 'AND', conditions: [{ source: { path: 'a.b' }, operator: 'gte', value: 3 }] }]).length, 1, 'a number inside a nested group is found too')
})

const setup = async (t) => {
  const h = createHarness({ seedPolicies: [...TEST_POLICIES, ...sample()] });t.after(() => fs.rmSync(h.dir, { recursive: true, force: true }))
  return h
}
const ask = (h, who, request, extra = {}) => h.call(who, 'POST', '/v1/platform/policy-assistant/proposals', { body: { request, ...extra } })

test('over the API: a sentence becomes a proposal held for a person; the assistant cannot move it further', async (t) => {
  const h = await setup(t)
  const made = await ask(h, 'author-1', 'raise the credit overload limit to 20')
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const { draft, interpretation } = made.body
  assert.equal(draft.status, 'proposed');assert.equal(draft.origin.kind, 'automated');assert.equal(draft.author.id, POLICY_ASSISTANT_ACTOR.id)
  assert.equal(draft.assistant.requestedBy, 'author-1');assert.equal(draft.assistant.workUnit, 'policy-draft-proposal')
  assert.deepEqual({ from: interpretation.from, to: interpretation.to, policyId: interpretation.policyId }, { from: 18, to: 20, policyId: 'c.overload' })
  assert.equal(draft.policy.conditions[0].value, 20)
  assert.equal(draft.requiredReviews, 2, 'an automated origin always needs two reviewers')
  assert.equal(h.api.audit.entries().some((row) => row.event.type === 'policy.proposed' && row.event.actor.id === 'policy-assistant' && row.event.payload.requestedBy === 'author-1'), true)
  assert.equal(h.api.audit.entries().some((row) => row.event.type === 'policy.assistant_proposed' && row.event.payload.to === 20), true)
  const active = (await h.call('author-1', 'GET', '/v1/platform/policies')).body.active.find((p) => p.id === 'c.overload')
  assert.equal(active.conditions[0].value, 18, 'nothing is published')

  const listed = (await h.call('author-1', 'GET', '/v1/platform/policies/drafts')).body.drafts.find((d) => d.id === draft.id)
  assert.deepEqual(listed.capabilities.actions, ['adopt'], 'the author may only take it')
  // The assistant has no route of its own beyond proposing, and a reviewer or a student cannot take or ask.
  const refusedStatus = async (who, op, body) => (await h.call(who, 'POST', `/v1/platform/policies/drafts/${draft.id}/${op}`, { body: body || {} })).status
  for (const [who, op, body] of [['author-1', 'simulate', { scenarios: [] }], ['author-1', 'submit'], ['reviewer-1', 'review', { decision: 'approve', rationale: 'ok' }], ['author-1', 'publish']]) {
    const got = await refusedStatus(who, op, body); assert.ok([403, 409].includes(got), `${got} ${op} on a proposal is refused until a person takes it`)
  }
  assert.equal((await h.call('reviewer-1', 'POST', `/v1/platform/policies/drafts/${draft.id}/adopt`, { body: {} })).status, 403)
  assert.equal((await ask(h, 'reviewer-1', 'raise the credit overload limit to 20')).status, 403)
  assert.equal((await ask(h, 'student-1', 'raise the credit overload limit to 20')).status, 403)
  const reviewerList = (await h.call('reviewer-1', 'GET', '/v1/platform/policies/drafts')).body.drafts.find((d) => d.id === draft.id)
  assert.equal(reviewerList.capabilities.actions.includes('adopt'), false)

  const adopted = await h.call('author-1', 'POST', `/v1/platform/policies/drafts/${draft.id}/adopt`, { body: {} })
  assert.equal(adopted.status, 200, JSON.stringify(adopted.body));assert.equal(adopted.body.draft.status, 'draft');assert.equal(adopted.body.draft.author.id, 'author-1')
  assert.equal(adopted.body.draft.assistant.interpretation.to, 20, 'the assistant record stays with the draft for the reviewers')
  const simulated = await h.call('author-1', 'POST', `/v1/platform/policies/drafts/${draft.id}/simulate`, { body: { scenarios: [] } })
  assert.equal(simulated.status, 200, JSON.stringify(simulated.body))
  const submitted = await h.call('author-1', 'POST', `/v1/platform/policies/drafts/${draft.id}/submit`, { body: {} })
  assert.equal(submitted.status, 200, JSON.stringify(submitted.body));assert.equal(submitted.body.draft.status, 'in_review')
  const inbox = (await h.call('reviewer-1', 'GET', '/v1/platform/policies/drafts')).body.drafts.find((d) => d.id === draft.id)
  assert.equal(inbox.status, 'in_review');assert.ok(inbox.simulation.summary, 'the reviewer sees the simulation the effect cites')
  assert.equal(inbox.assistant.interpretation.from, 18)
  assert.equal((await h.call('author-1', 'POST', `/v1/platform/policies/drafts/${draft.id}/review`, { body: { decision: 'approve', rationale: 'mine' } })).status, 403)
})

test('over the API: an unsupported condition is refused with a reason and records the code, never the words', async (t) => {
  const h = await setup(t)
  const refused = await ask(h, 'author-1', 'allow 20 credits for seniors in good standing')
  assert.equal(refused.status, 422);assert.equal(refused.body.error.code, 'ASSISTANT_REFUSED')
  assert.equal(refused.body.error.details.code, 'UNSUPPORTED_CONDITION');assert.equal(refused.body.error.details.cue, 'standing')
  assert.equal((await h.call('author-1', 'GET', '/v1/platform/policies/drafts')).body.drafts.length, 0, 'nothing was drafted, and nothing was applied without the condition')
  const events = h.api.audit.entries().filter((row) => row.event.type === 'policy.assistant_refused')
  assert.equal(events.length, 1);assert.doesNotMatch(JSON.stringify(events[0].event), /seniors|standing/)
  assert.equal((await ask(h, 'author-1', 'raise the overload to nineteen')).body.error.details.code, 'NO_VALUE')
  assert.equal((await ask(h, 'author-1', '')).body.error.details.code, 'EMPTY')
  assert.equal((await h.call('author-1', 'GET', '/v1/platform/policy-assurance')).body.canPropose, true)
  assert.equal((await h.call('reviewer-1', 'GET', '/v1/platform/policy-assurance')).body.canPropose, false)
})
