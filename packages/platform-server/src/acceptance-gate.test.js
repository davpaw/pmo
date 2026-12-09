import test from 'node:test'
import assert from 'node:assert/strict'
import { rmSync } from 'node:fs'
import { EVIDENCE_TASKS, GATED_UNITS, ONBOARDING_UNIT, createAcceptanceGate } from './acceptance-gate.js'
import { ACTORS, createHarness, TEST_POLICIES } from './test-harness.js'

// Step 8.46.4: a first-card request or a plan choice needs an accepted offer; the platform checks and supplies the verified values.

const NOW = Date.parse('2026-12-08T12:00:00Z')
const OFFERS = {}
const offerFor = (subject) => OFFERS[subject] ?? { found: false }
const accepted = (deadline = '2026-12-20T00:00:00Z') => ({ found: true, status: 'accepted', offerId: 'offer-1', deadline })
const gate = () => createAcceptanceGate({ offerFor, now: () => NOW })
const CARD = 'highered.identity.first-card', PLAN = 'highered.dining.plan-choice'

test('only the two units that depend on the offer are gated', () => {
  assert.deepEqual([...GATED_UNITS].sort(), [CARD, PLAN].sort())
})

test('an offer that is missing, open, declined or expired is refused with a code; an accepted one passes with the verified values', () => {
  const g = gate()
  const verify = (unit, subject) => { try { return g.verify(unit, subject) } catch (error) { return error.code } }
  assert.equal(verify(CARD, 'nobody'), 'ACCEPTED_OFFER_REQUIRED')
  assert.equal(verify(CARD, ''), 'ACCEPTED_OFFER_REQUIRED')
  for (const status of ['open', 'declined', 'expired']) { OFFERS.s1 = { found: true, status, offerId: 'o', deadline: '2026-12-20T00:00:00Z' }; assert.equal(verify(CARD, 's1'), 'ACCEPTED_OFFER_REQUIRED', status) }
  OFFERS.s1 = accepted()
  assert.deepEqual(verify(CARD, 's1'), { acceptedOfferRef: 'offer-1', offerDeadline: '2026-12-20T00:00:00Z' })
  OFFERS.s1 = accepted('2026-12-01T00:00:00Z')
  assert.equal(verify(PLAN, 's1'), 'OFFER_DEADLINE_PASSED', 'a plan choice needs the deadline still ahead')
  assert.equal(typeof verify(CARD, 's1'), 'object', 'a first card does not')
})

test('the client\'s offer reference and deadline are replaced by the verified ones; other fields are kept', () => {
  OFFERS.s2 = accepted()
  const guarded = gate().guardPayload(PLAN, { subject: 's2', payload: { planId: 'unlimited', acceptedOfferRef: 'forged', offerDeadline: '2099-01-01' } })
  assert.deepEqual(guarded, { planId: 'unlimited', acceptedOfferRef: 'offer-1', offerDeadline: '2026-12-20T00:00:00Z' })
})

test('execution checks again: an offer declined after approval stops the owner from running, and other handlers are untouched', async () => {
  OFFERS.s3 = accepted()
  const seen = []
  const plain = () => 'plain'
  const wrapped = gate().guardHandlers({ [CARD]: (call) => { seen.push(call.step.payload); return { ok: true } }, 'highered.other.thing': plain })
  assert.equal(wrapped['highered.other.thing'], plain)
  const call = { proposal: { intent: { subject: { id: 's3' } } }, step: { payload: { photoRef: 'photos/x.jpg', acceptedOfferRef: 'forged' } } }
  assert.deepEqual(wrapped[CARD](call), { ok: true })
  assert.deepEqual(seen[0], { photoRef: 'photos/x.jpg', acceptedOfferRef: 'offer-1', offerDeadline: '2026-12-20T00:00:00Z' })
  OFFERS.s3 = { found: true, status: 'declined', offerId: 'offer-1', deadline: '2026-12-20T00:00:00Z' }
  assert.throws(() => wrapped[CARD](call), { code: 'ACCEPTED_OFFER_REQUIRED' })
  assert.equal(seen.length, 1, 'the owner never saw the second call')
})

test('through the platform: refused before it is drafted without an accepted offer; with one the owner receives the verified values, and a later decline stops it', async (t) => {
  let student1 = accepted('2099-01-01T00:00:00Z')
  const g = createAcceptanceGate({ offerFor: (subject) => (subject === 'student-1' ? student1 : { found: false }) })
  let ran = null
  const h = createHarness({ seedPolicies: [TEST_POLICIES[0]], apiOptions: { payloadGuards: g.payloadGuards, actionHandlers: g.guardHandlers({ [CARD]: (call) => { ran = call.step.payload; return { recordId: 'card' } } }) } })
  t.after(() => rmSync(h.dir, { recursive: true, force: true }))
  const send = (who, payload) => h.call(who, 'POST', '/v1/identity/first-card', { body: { payload } })
  const refused = await send('student-2', { photoRef: 'photos/x.jpg' })
  assert.equal(refused.status, 409, JSON.stringify(refused.body))
  assert.equal(refused.body.error.code, 'ACCEPTED_OFFER_REQUIRED')
  const approveAndRun = async (id) => {
    await h.call('admin-1', 'POST', `/v1/platform/proposals/${id}/approve`, { body: { rationale: 'Independent review' } })
    return h.api.executeApprovedProposal(id, { actor: { id: 'admin-1', kind: 'person', roles: ACTORS.find((actor) => actor.id === 'admin-1').roles }, session: { authenticated: true, subjectId: 'admin-1', scopes: ['highered:*'], stepUpVerified: true } })
  }
  const made = await send('student-1', { photoRef: 'photos/x.jpg', acceptedOfferRef: 'forged', offerDeadline: '2000-01-01' })
  assert.equal(made.status, 202, JSON.stringify(made.body))
  assert.equal(ran, null, 'nothing runs before approval')
  const done = await approveAndRun(made.body.proposal.id)
  assert.equal(done.status, 'executed', JSON.stringify(done))
  assert.deepEqual(ran, { photoRef: 'photos/x.jpg', acceptedOfferRef: 'offer-1', offerDeadline: '2099-01-01T00:00:00Z' })
  ran = null
  const second = await send('student-1', { photoRef: 'photos/y.jpg' })
  student1 = { found: true, status: 'declined', offerId: 'offer-1', deadline: '2099-01-01T00:00:00Z' }
  const stopped = await approveAndRun(second.body.proposal.id).catch((error) => ({ status: 'error', code: error.code }))
  assert.notEqual(stopped.status, 'executed', JSON.stringify(stopped))
  assert.equal(ran, null, 'the owner never ran after the offer was declined')
})

test('8.46.5 finishing a task another office owns uses that office\'s own reference and the current offer revision, never the request\'s', () => {
  OFFERS.t1 = { ...accepted(), revision: 'rev-9' }
  const refs = { housing: 'housing-preference:t1:2026-12-08T10:00:00.000Z' }
  const g = createAcceptanceGate({ offerFor, now: () => NOW, evidenceFor: (task, subject) => subject === 't1' ? refs[task] ?? null : null })
  assert.deepEqual([...EVIDENCE_TASKS].sort(), ['housing', 'meal-plan', 'student-id'])
  const run = (subject, payload) => { try { return g.guardPayload(ONBOARDING_UNIT, { subject, payload }) } catch (error) { return error.code } }
  assert.deepEqual(run('t1', { taskId: 'housing', evidenceRef: 'housing-preference:forged', expectedRevision: 'stale' }), { taskId: 'housing', evidenceRef: refs.housing, expectedRevision: 'rev-9' })
  assert.equal(run('t1', { taskId: 'student-id', evidenceRef: 'student-id-request:t1:x' }), 'TASK_EVIDENCE_NOT_FOUND', 'the owner has not recorded it')
  assert.equal(run('t2', { taskId: 'housing' }), 'ACCEPTED_OFFER_REQUIRED')
  // Tasks the owners do not hold pass through unchanged.
  const other = { taskId: 'sms-stop', evidenceRef: 'sms-stop:request', expectedRevision: 'rev-9' }
  assert.deepEqual(run('t1', other), other)
})
