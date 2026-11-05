import test from 'node:test'
import assert from 'node:assert/strict'
import { ACADEMIC_POLICIES } from '../../../src/contracts/academic-policies.js'
import { createHarness, TEST_POLICIES } from './test-harness.js'

// An approver adjusts a proposal that is waiting and carries out one that is approved, on the server, against the
// revision they were looking at. A planning input waits on the registrar; the scheduler who proposed it cannot decide it.
const UNIT = 'highered.schedule-optimizer.planning-input'
const FACTS = () => ({ server: { catalog: { isDraft: true, openConflicts: 0, courseDropPct: 0 }, schedule: { hardViolations: 0, unassignedPct: 0 } } })

const rig = (actionHandlers) => {
  const received = []
  const h = createHarness({
    seedPolicies: [TEST_POLICIES[0], ...ACADEMIC_POLICIES],
    apiOptions: {
      factsProvider: FACTS,
      actionHandlers: actionHandlers ?? { [UNIT]: (call) => { received.push(call); return { recordId: `record-${received.length}`, status: 'recorded' } } },
    },
  })
  return { h, received }
}

const propose = async (h) => {
  const made = await h.call('scheduler-1', 'POST', '/v1/schedule-optimizer/planning-input', { body: { summary: 'Open more sections.', payload: { sectionsToOpen: 3, seatsPerSection: 30 } } })
  assert.equal(made.status, 202)
  return made.body.proposal.id
}
const read = async (h, who, id) => (await h.call(who, 'GET', `/v1/platform/proposals/${id}`)).body.proposal
const revise = (h, who, id, body) => h.call(who, 'POST', `/v1/platform/proposals/${id}/revise`, { body })
const run = (h, who, id, body = {}) => h.call(who, 'POST', `/v1/platform/proposals/${id}/run`, { body })
const approve = (h, who, id) => h.call(who, 'POST', `/v1/platform/proposals/${id}/approve`, { body: { rationale: 'Reasonable.' } })
const CHANGE = [{ stepIndex: 0, field: 'sectionsToOpen', value: 2 }]

test('revising changes a waiting proposal in place, keeps its id, and discards the approvals it had', async () => {
  const { h } = rig()
  const id = await propose(h)
  const before = await read(h, 'registrar-1', id)
  const revised = await revise(h, 'registrar-1', id, { rationale: 'Open fewer.', changes: CHANGE, baseRevision: before.revision })
  assert.equal(revised.status, 200)
  const after = revised.body.proposal
  assert.equal(after.id, id)
  assert.equal(after.status, 'awaiting_approval')
  assert.equal(after.version, before.version + 1)
  assert.notEqual(after.revision, before.revision)
  assert.equal(after.steps[0].payload.sectionsToOpen, 2)
  assert.equal(after.steps[0].payload.seatsPerSection, 30, 'what was not changed stays')
  assert.deepEqual(after.approvals, [])
  const queue = (await h.call('registrar-1', 'GET', '/v1/platform/inbox')).body.queue
  assert.deepEqual(queue.map((item) => item.id), [id], 'it is one proposal, not a second')
})

test('revising refuses fields and values outside the limits and applies none of the changes', async () => {
  const { h } = rig()
  const id = await propose(h)
  const before = await read(h, 'registrar-1', id)
  const refuse = async (changes, code) => {
    const got = await revise(h, 'registrar-1', id, { rationale: 'Try.', changes })
    assert.equal(got.status, 400, JSON.stringify(changes))
    assert.equal(got.body.error.code, code, JSON.stringify(changes))
  }
  await refuse([{ stepIndex: 0, field: 'sectionsToOpen', value: 11 }], 'INVALID_CHANGE')
  await refuse([{ stepIndex: 0, field: 'seatsPerSection', value: 0 }], 'INVALID_CHANGE')
  await refuse([{ stepIndex: 0, field: 'seatsPerSection', value: 2.5 }], 'INVALID_CHANGE')
  await refuse([{ stepIndex: 0, field: 'sectionsToOpen', value: 'lots' }], 'INVALID_CHANGE')
  await refuse([{ stepIndex: 0, field: 'sectionsToOpen', value: null }], 'INVALID_CHANGE')
  await refuse([{ stepIndex: 0, field: 'summary', value: 'x' }], 'NOT_ADJUSTABLE')
  await refuse([{ stepIndex: 0, field: '__proto__', value: 1 }], 'NOT_ADJUSTABLE')
  await refuse([{ stepIndex: 0, field: 'constructor', value: 1 }], 'NOT_ADJUSTABLE')
  await refuse([{ stepIndex: 7, field: 'sectionsToOpen', value: 1 }], 'NOT_ADJUSTABLE')
  await refuse([{ stepIndex: 0, field: 'sectionsToOpen', value: 1 }, { stepIndex: 0, field: 'seatsPerSection', value: 500 }], 'INVALID_CHANGE')
  await refuse([], 'NO_CHANGES')
  await refuse('sectionsToOpen', 'NO_CHANGES')
  const missing = await revise(h, 'registrar-1', id, { changes: CHANGE })
  assert.equal(missing.body.error.code, 'RATIONALE_REQUIRED')
  const after = await read(h, 'registrar-1', id)
  assert.equal(after.revision, before.revision, 'nothing was applied')
  assert.equal(after.steps[0].payload.sectionsToOpen, 3)
})

test('only an approver on the task revises, and only while the proposal waits', async () => {
  const { h } = rig()
  const id = await propose(h)
  for (const who of ['scheduler-1', 'student-1', 'advisor-1', 'admin-1']) {
    const refused = await revise(h, who, id, { rationale: 'Mine.', changes: CHANGE })
    assert.ok([403, 404].includes(refused.status), who)
  }
  assert.equal((await approve(h, 'registrar-1', id)).status, 200)
  const late = await revise(h, 'registrar-1', id, { rationale: 'Too late.', changes: CHANGE })
  assert.equal(late.status, 409)
  assert.equal(late.body.error.code, 'NOT_REVISABLE')
})

test('running executes only an approved proposal, once, and records who ran it', async () => {
  const { h, received } = rig()
  const id = await propose(h)
  const waiting = await run(h, 'scheduler-1', id)
  assert.equal(waiting.status, 409)
  assert.equal(waiting.body.error.code, 'NOT_APPROVED')
  assert.equal(received.length, 0, 'nothing ran')

  assert.equal((await approve(h, 'registrar-1', id)).status, 200)
  for (const who of ['student-1', 'advisor-1']) {
    const refused = await run(h, who, id)
    assert.ok([403, 404].includes(refused.status), who)
  }
  const done = await run(h, 'scheduler-1', id)
  assert.equal(done.status, 200)
  assert.equal(done.body.proposal.status, 'executed')
  assert.equal(done.body.proposal.execution.actor.id, 'scheduler-1')
  assert.equal(received.length, 1)
  assert.equal(received[0].step.payload.sectionsToOpen, 3)
  const ledger = h.api.audit.entries().map((entry) => entry.event).filter((event) => event.type === 'platform.action_executed')
  assert.equal(ledger.length, 1)

  const again = await run(h, 'scheduler-1', id)
  assert.equal(again.status, 409)
  assert.equal(received.length, 1, 'it does not run twice')
})

test('an adjusted proposal needs a new approval before it runs, and runs with the adjusted value', async () => {
  const { h, received } = rig()
  const second = await propose(h)
  assert.equal((await revise(h, 'registrar-1', second, { rationale: 'Open fewer.', changes: CHANGE })).status, 200)
  assert.equal((await run(h, 'scheduler-1', second)).body.error.code, 'NOT_APPROVED')
  assert.equal((await approve(h, 'registrar-1', second)).status, 200)
  const done = await run(h, 'registrar-1', second)
  assert.equal(done.status, 200)
  assert.equal(done.body.proposal.execution.actor.id, 'registrar-1', 'the approver can carry it out too')
  assert.equal(received[0].step.payload.sectionsToOpen, 2)
})

test('a stale revision is refused with the current state by both routes, and nothing is applied', async () => {
  const { h, received } = rig()
  const id = await propose(h)
  const seen = await read(h, 'registrar-1', id)
  assert.equal((await revise(h, 'registrar-1', id, { rationale: 'Open fewer.', changes: CHANGE, baseRevision: seen.revision })).status, 200)

  const staleRevise = await revise(h, 'registrar-1', id, { rationale: 'Open even fewer.', changes: [{ stepIndex: 0, field: 'sectionsToOpen', value: 1 }], baseRevision: seen.revision })
  assert.equal(staleRevise.status, 409)
  assert.equal(staleRevise.body.error.code, 'PROPOSAL_CHANGED')
  assert.equal(staleRevise.body.error.details.current.steps[0].payload.sectionsToOpen, 2)

  const current = await read(h, 'registrar-1', id)
  assert.equal((await approve(h, 'registrar-1', id)).status, 200)
  const staleRun = await run(h, 'scheduler-1', id, { baseRevision: current.revision })
  assert.equal(staleRun.status, 409)
  assert.equal(staleRun.body.error.code, 'PROPOSAL_CHANGED')
  assert.equal(staleRun.body.error.details.current.status, 'approved')
  assert.equal(received.length, 0)
  assert.equal((await read(h, 'registrar-1', id)).status, 'approved', 'it did not run')

  const bad = await run(h, 'scheduler-1', id, { baseRevision: 7 })
  assert.equal(bad.status, 400)
  assert.equal(bad.body.error.code, 'BASE_REVISION_INVALID')
  const fresh = await read(h, 'registrar-1', id)
  assert.equal((await run(h, 'scheduler-1', id, { baseRevision: fresh.revision })).status, 200)
})

test('running with nothing connected to carry it out is a clear refusal, not a server error', async () => {
  const { h } = rig({})
  const id = await propose(h)
  assert.equal((await approve(h, 'registrar-1', id)).status, 200)
  const got = await run(h, 'scheduler-1', id)
  assert.equal(got.status, 501)
  assert.equal(got.body.error.code, 'ACTION_HANDLER_MISSING')
})

test('revising and running need a signed-in caller', async () => {
  const { h } = rig()
  const id = await propose(h)
  assert.equal((await revise(h, null, id, { rationale: 'x', changes: CHANGE })).status, 401)
  assert.equal((await run(h, null, id)).status, 401)
})

test('only the web session stands as the step-up for running; a message channel is refused and nothing runs', async () => {
  const { h, received } = rig()
  const id = await propose(h)
  assert.equal((await approve(h, 'registrar-1', id)).status, 200)
  const sms = await h.call('scheduler-1', 'POST', `/v1/platform/proposals/${id}/run`, { body: {}, headers: { 'x-channel': 'sms' } })
  assert.equal(sms.status, 403)
  assert.equal(received.length, 0)
  assert.equal((await read(h, 'scheduler-1', id)).status, 'approved')
})
