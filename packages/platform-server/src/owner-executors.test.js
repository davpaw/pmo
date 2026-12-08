import test from 'node:test'
import assert from 'node:assert/strict'
import { ACADEMIC_POLICIES } from '../../../src/contracts/academic-policies.js'
import { createHarness, TEST_POLICIES, ACTORS } from './test-harness.js'

// The owning packages' own executors are tested beside their code; here a stand-in with the same contract shows what the
// platform does around any executor: it is reached only through the proposal gate, and every executed step is in the ledger.

const FACTS = () => ({ server: { catalog: { isDraft: true, openConflicts: 0, courseDropPct: 0 }, schedule: { hardViolations: 0, unassignedPct: 0 } } })

const UNITS = {
  'highered.registration.override-request': { path: '/v1/registration/override-request', proposer: 'student-1', approver: 'advisor-1' },
  'highered.academics.academic-plan': { path: '/v1/academics/academic-plan', proposer: 'student-1', approver: 'advisor-1' },
  'highered.catalog.release-publication': { path: '/v1/catalog/release-publication', proposer: 'catalog-1', approver: 'registrar-1' },
}

const rig = (actionHandlers) => {
  const received = []
  const handler = (workUnitId) => (call) => {
    received.push({ workUnitId, ...call })
    return { recordId: `record-${received.length}`, status: 'recorded', workUnitId }
  }
  const h = createHarness({
    seedPolicies: [TEST_POLICIES[0], ...ACADEMIC_POLICIES],
    apiOptions: { factsProvider: FACTS, actionHandlers: actionHandlers ?? Object.fromEntries(Object.keys(UNITS).map((unit) => [unit, handler(unit)])) },
  })
  return { h, received }
}

const propose = async (h, who, path) => (await h.call(who, 'POST', path, { body: { summary: 'Please review.', payload: { sectionId: 'SEC-1' } } })).body.proposal.id
const approve = (h, who, id) => h.call(who, 'POST', `/v1/platform/proposals/${id}/approve`, { body: { rationale: 'Reasonable.' } })
const run = (h, who, id) => h.api.executeApprovedProposal(id, { actor: { id: who, kind: 'person', roles:ACTORS.find(actor=>actor.id===who).roles }, session: { authenticated: true, subjectId: who, scopes: ['highered:*'], stepUpVerified: true } })
const executions = (h) => h.api.audit.entries().map((entry) => entry.event).filter((event) => event.type === 'platform.action_executed')

for (const [unit, { path, proposer, approver }] of Object.entries(UNITS)) {
  test(`${unit}: an approved proposal reaches its owner once and the ledger names the policy versions and approvers`, async () => {
    const { h, received } = rig()
    const id = await propose(h, proposer, path)
    assert.equal((await approve(h, approver, id)).body.proposal.status, 'approved')
    const done = await run(h, approver, id)
    assert.equal(done.status, 'executed')
    assert.equal(received.length, 1)
    assert.equal(received[0].workUnitId, unit)
    assert.equal(received[0].proposal.steps.indexOf(received[0].step), 0, 'the owner is given the step as it appears in the proposal')
    assert.equal(received[0].grant.approvedBy[0], approver)
    assert.equal(executions(h).length, 1)
    const [event] = executions(h)
    assert.deepEqual([event.causedBy.proposalId, event.payload.workUnitId, event.payload.stepIndex, event.payload.recordId], [id, unit, 0, 'record-1'])
    assert.ok(event.policyVersions.length > 0)
    assert.equal(event.payload.approvedBy[0].actorId, approver)
    await assert.rejects(run(h, approver, id), (error) => error.code === 'NOT_APPROVED')
    assert.equal(received.length, 1)
    assert.equal(executions(h).length, 1)
  })
}

test('a proposal that is not approved, or whose approval has run out, never reaches an owner or the ledger', async () => {
  const { h, received } = rig()
  const waiting = await propose(h, 'student-1', '/v1/academics/academic-plan')
  await assert.rejects(run(h, 'advisor-1', waiting), (error) => error.code === 'NOT_APPROVED')
  const lapsed = await propose(h, 'student-1', '/v1/registration/override-request')
  await approve(h, 'advisor-1', lapsed)
  h.advance(25 * 60 * 60 * 1000)
  await assert.rejects(run(h, 'advisor-1', lapsed), (error) => error.code === 'NOT_APPROVED')
  assert.equal(received.length, 0)
  assert.equal(executions(h).length, 0)
})

test('an owner that refuses leaves the proposal approved and writes no execution event', async () => {
  const { h } = rig({ 'highered.academics.academic-plan': () => { throw Object.assign(new Error('Already executed.'), { code: 'ALREADY_EXECUTED' }) } })
  const id = await propose(h, 'student-1', '/v1/academics/academic-plan')
  await approve(h, 'advisor-1', id)
  await assert.rejects(run(h, 'advisor-1', id), (error) => error.code === 'ALREADY_EXECUTED')
  assert.equal((await h.call('advisor-1', 'GET', `/v1/platform/proposals/${id}`)).body.proposal.status, 'approved')
  assert.equal(executions(h).length, 0)
})
