import test from 'node:test'
import assert from 'node:assert/strict'
import { createHarness, ACTORS, TEST_POLICIES, START } from './test-harness.js'
import { withAuthContext, credentialHash } from './auth-context.js'
import { ACADEMIC_POLICIES } from '../../../src/contracts/academic-policies.js'

const UNIT = 'highered.schedule-optimizer.planning-input'
const rig = ({ fail = false } = {}) => {
  let h, evidence = START, runs = 0
  h = createHarness({ seedPolicies: [TEST_POLICIES[0], ...ACADEMIC_POLICIES], apiOptions: {
    authenticator: { authenticate(headers) {
      const id = Object.keys(h.tokens).find(id => headers.authorization === `Bearer ${h.tokens[id]}`)
      if (!id) return null
      const actor = ACTORS.find(actor => actor.id === id)
      return withAuthContext({ ...actor, kind: 'person' }, { key: credentialHash('bearer', headers.authorization.slice(7)), kind: 'session', issuedAt: new Date(h.clock.time).toISOString(), stepUpAt: evidence })
    } },
    factsProvider: () => ({ server: { catalog: { isDraft: true, openConflicts: 0, courseDropPct: 0 }, schedule: { hardViolations: 0, unassignedPct: 0 } } }),
    actionHandlers: { [UNIT]: () => { if (fail) throw Object.assign(new Error('unavailable'), { code: 'EXECUTOR_UNAVAILABLE' }); runs++; return { recordId: 'scenario-1' } } },
  } })
  return { h, runs: () => runs, setEvidence: value => { evidence = value }, recover: () => { fail = false } }
}
const proposal = async (h, approved = true) => {
  const made = await h.call('scheduler-1', 'POST', '/v1/schedule-optimizer/planning-input', { body: { summary: 'Open sections', payload: { sectionsToOpen: 3, seatsPerSection: 30 } } })
  assert.equal(made.status, 202)
  const id = made.body.proposal.id
  if (approved) assert.equal((await h.call('registrar-1', 'POST', `/v1/platform/proposals/${id}/approve`, { body: { rationale: 'Approved after review.' } })).status, 200)
  return id
}
const execute = (h, id, actor = 'registrar-1', extras = {}) => h.call(actor, 'POST', `/v1/platform/proposals/${id}/execute`, { body: {}, ...extras })

test('execute runs the owning handler once and persists the result with approvers and policy audit', async () => {
  const r = rig(); const id = await proposal(r.h)
  const session = await r.h.call('registrar-1', 'GET', '/v1/platform/auth/session')
  assert.equal(session.body.stepUpVerified, true)
  assert.equal(session.body.actor.id, 'registrar-1')
  for (const actor of ['scheduler-1', 'student-1', 'admin-1']) assert.ok([403, 404].includes((await execute(r.h, id, actor)).status))
  const attempts = await Promise.all([execute(r.h, id), execute(r.h, id)])
  assert.equal(attempts.filter(result => result.status === 200).length, 1)
  const done = attempts.find(result => result.status === 200)
  assert.equal(done.status, 200, JSON.stringify(done.body))
  assert.equal(done.body.proposal.status, 'executed')
  assert.ok(JSON.stringify(done.body).includes('scenario-1'))
  assert.equal(r.runs(), 1)
  assert.notEqual((await execute(r.h, id)).status, 200)
  r.h.restart()
  assert.notEqual((await execute(r.h, id)).status, 200)
  assert.equal(r.runs(), 1)
  const event = r.h.api.audit.entries().find(e => e.event.type === 'platform.action_executed').event
  assert.equal(event.payload.recordId, 'scenario-1')
  assert.equal(event.payload.approvedBy[0].actorId, 'registrar-1')
  assert.ok(event.policyVersions.length)
})

test('missing, expired or future MFA evidence cannot be forged through headers, channel or body', async () => {
  const r = rig(); const id = await proposal(r.h)
  for (const value of [null, 'not-a-date', '2026-10-18T11:54:59.000Z', '2026-10-18T12:00:01.000Z']) {
    r.setEvidence(value)
    const answer = await execute(r.h, id, 'registrar-1', { body: { stepUpVerified: true, session: { stepUpVerified: true } }, headers: { 'x-channel': 'web', 'x-step-up-verified': 'true' } })
    assert.equal(answer.status, 403)
    assert.equal(answer.body.error.code, 'STEP_UP_REQUIRED')
  }
  const legacy = await r.h.call('registrar-1', 'POST', `/v1/platform/proposals/${id}/run`, { body: {} })
  assert.equal(legacy.body.error.code, 'STEP_UP_REQUIRED')
  assert.equal(r.runs(), 0)
})

test('unapproved and expired proposals do not execute; failure retains approval for a safe retry', async () => {
  const r = rig({ fail: true }); const waiting = await proposal(r.h, false)
  assert.notEqual((await execute(r.h, waiting)).status, 200)
  const id = await proposal(r.h)
  const failed = await execute(r.h, id)
  assert.equal(failed.status, 409)
  assert.equal(failed.body.error.details.code, 'EXECUTOR_UNAVAILABLE')
  assert.equal(r.h.api.proposals.get(id).status, 'approved')
  assert.equal(r.runs(), 0)
  r.recover()
  assert.equal((await execute(r.h, id)).status, 200)
  const expired = await proposal(r.h)
  r.h.advance(2 * 24 * 60 * 60 * 1000)
  r.h.renewTokens(); r.setEvidence(new Date(r.h.clock.time).toISOString())
  assert.notEqual((await execute(r.h, expired)).status, 200)
  assert.equal(r.runs(), 1)
})
