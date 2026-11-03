import test from 'node:test'
import assert from 'node:assert/strict'
import { ACADEMIC_POLICIES } from '../../../src/contracts/academic-policies.js'
import { createHarness, TEST_POLICIES } from './test-harness.js'

const harness = () => createHarness({
  seedPolicies: [TEST_POLICIES[0], ...ACADEMIC_POLICIES],
  apiOptions: { factsProvider: () => ({ server: { catalog: { isDraft: true, openConflicts: 0, courseDropPct: 0 } } }) },
})

// A catalog release waits for the registrar: the catalog manager who proposed it cannot decide it.
const propose = async (h) => {
  const made = await h.call('catalog-1', 'POST', '/v1/catalog/release-publication', { body: { summary: 'Publish the reviewed draft.' } })
  assert.equal(made.status, 202)
  return made.body.proposal.id
}

test('two sessions of the same approver read the same queue, and it survives a restart', async () => {
  const h = harness()
  const id = await propose(h)
  const first = await h.call('registrar-1', 'GET', '/v1/platform/inbox')
  const second = await h.call('registrar-1', 'GET', '/v1/platform/inbox')
  assert.equal(first.status, 200)
  assert.deepEqual(first.body.queue.map((item) => item.id), [id])
  assert.deepEqual(second.body, first.body)
  assert.equal(typeof first.body.queue[0].revision, 'string')
  assert.ok(Array.isArray(first.body.queue[0].steps), 'an approver reads the detail, not a summary')

  h.restart()
  const after = await h.call('registrar-1', 'GET', '/v1/platform/inbox')
  assert.deepEqual(after.body.queue.map((item) => [item.id, item.revision]), [[id, first.body.queue[0].revision]])
})

test('the queue holds only what is waiting on the caller\'s role', async () => {
  const h = harness()
  await propose(h)
  for (const who of ['catalog-1', 'student-1', 'advisor-1']) {
    const inbox = await h.call(who, 'GET', '/v1/platform/inbox')
    assert.equal(inbox.status, 200, who)
    assert.deepEqual(inbox.body.queue, [], who)
  }
  assert.equal((await h.call(null, 'GET', '/v1/platform/inbox')).status, 401)
})

test('a decision made on an out-of-date screen is refused with the current state, not applied', async () => {
  const h = harness()
  const id = await propose(h)
  const seen = (await h.call('registrar-1', 'GET', '/v1/platform/inbox')).body.queue[0]
  const url = `/v1/platform/proposals/${id}`

  const approved = await h.call('registrar-1', 'POST', `${url}/approve`, { body: { rationale: 'Conflicts resolved.', baseRevision: seen.revision } })
  assert.equal(approved.status, 200)
  assert.equal(approved.body.proposal.status, 'approved')
  assert.notEqual(approved.body.proposal.revision, seen.revision)

  // The second session still holds the old revision.
  const late = await h.call('registrar-1', 'POST', `${url}/reject`, { body: { rationale: 'Not yet.', baseRevision: seen.revision } })
  assert.equal(late.status, 409)
  assert.equal(late.body.error.code, 'PROPOSAL_CHANGED')
  assert.equal(late.body.error.details.current.status, 'approved')
  assert.equal(late.body.error.details.current.revision, approved.body.proposal.revision)
  assert.equal((await h.call('registrar-1', 'GET', `${url}`)).body.proposal.status, 'approved', 'the earlier decision stands')

  const after = await h.call('registrar-1', 'GET', '/v1/platform/inbox')
  assert.deepEqual(after.body.queue, [])
  assert.deepEqual(after.body.recent.map((item) => [item.id, item.status]), [[id, 'approved']])
})

test('a current revision decides; a malformed one is a bad request; leaving it out keeps old callers working', async () => {
  const h = harness()
  const id = await propose(h)
  const url = `/v1/platform/proposals/${id}`
  const bad = await h.call('registrar-1', 'POST', `${url}/approve`, { body: { rationale: 'Fine.', baseRevision: 7 } })
  assert.equal(bad.status, 400)
  assert.equal(bad.body.error.code, 'BASE_REVISION_INVALID')
  const seen = (await h.call('registrar-1', 'GET', `${url}`)).body.proposal
  const declined = await h.call('registrar-1', 'POST', `${url}/reject`, { body: { rationale: 'Wrong draft.', baseRevision: seen.revision } })
  assert.equal(declined.body.proposal.status, 'rejected')

  const other = await propose(h)
  assert.equal((await h.call('registrar-1', 'POST', `/v1/platform/proposals/${other}/approve`, { body: { rationale: 'Conflicts resolved.' } })).status, 200)
})

test('someone who is not an approver gets no conflict detail either', async () => {
  const h = harness()
  const id = await propose(h)
  const refused = await h.call('student-1', 'POST', `/v1/platform/proposals/${id}/approve`, { body: { rationale: 'Me.', baseRevision: 'stale' } })
  assert.ok([403, 404].includes(refused.status))
  assert.equal(refused.body.error.details, undefined)
})
