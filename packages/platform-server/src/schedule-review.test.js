import test from 'node:test'
import assert from 'node:assert/strict'
import { ACADEMIC_POLICIES } from '../../../src/contracts/academic-policies.js'
import { scheduleReviewFor } from '../../../src/contracts/contextual-read.js'
import { createHarness, TEST_POLICIES } from './test-harness.js'
import { createThresholdFactsProvider } from './threshold-facts.js'

const rig = ({ missingGate = false } = {}) => {
  let pct = 1
  const readHandlers = { 'highered.schedule-optimizer.scenario': { roles: ['scheduler', 'registrar'], run: () => ({ rooms: [{ id: 'room-1', building: 'North', capacity: 40 }] }) }, 'highered.schedule-optimizer.simulation': ({ query }) => ({ basis: 'modeled', term: query.term, demandPct: query.demandPct ?? 100, roomOutage: query.roomOutage ?? null, sections: 100, unassignedPct: pct, hardViolations: 0 }) }
  const h = createHarness({ seedPolicies: [TEST_POLICIES[0], ...(missingGate ? [] : ACADEMIC_POLICIES)], apiOptions: { readHandlers, factsProvider: createThresholdFactsProvider({ readHandlers }) } })
  return { ...h, setPct: value => { pct = value } }
}

test('the applicable gate and owning-service room list are authorized reads, with no default gate when policy is absent', async () => {
  const h = rig()
  for (const view of ['gate', 'rooms']) {
    assert.equal((await h.call('student-1', 'GET', '/v1/schedule-optimizer/scenario', { query: { view } })).status, 403)
    assert.equal((await h.call(null, 'GET', '/v1/schedule-optimizer/scenario', { query: { view } })).status, 401)
  }
  const gate = await h.call('scheduler-1', 'GET', '/v1/schedule-optimizer/scenario', { query: { view: 'gate' } })
  assert.equal(gate.status, 200)
  assert.deepEqual(gate.body.data.gate, { maxHardViolations: 0, maxUnassignedPct: 2 })
  assert.equal(gate.body.data.policyVersions[0].id, 'schedule-optimizer.scenario-gate')
  const rooms = await h.call('registrar-1', 'GET', '/v1/schedule-optimizer/scenario', { query: { view: 'rooms' } })
  assert.ok(rooms.body.data.rooms.length > 0)
  assert.ok(rooms.body.data.rooms.every(room => typeof room.building === 'string' && Number.isFinite(room.capacity)))
  assert.equal((await h.call('scheduler-1', 'GET', '/v1/schedule-optimizer/scenario', { query: { view: 'rooms', private: 'ignored?' } })).status, 400)
  const absent = rig({ missingGate: true })
  assert.equal((await absent.call('scheduler-1', 'GET', '/v1/schedule-optimizer/scenario', { query: { view: 'gate' } })).body.data.notLoaded, true)
})

test('submission records measured evidence and the applicable policy; forged measurements cannot replace it and later reads preserve it', async () => {
  const h = rig()
  const made = await h.call('scheduler-1', 'POST', '/v1/schedule-optimizer/scenario-approval', { body: { rationale: 'Review this measured scenario.', payload: { term: 'college-term', demandPct: 130, roomOutage: 'room-1', hardViolations: 900, unassignedPct: 99, scheduleReview: { gate: { maxUnassignedPct: 99 } } } } })
  assert.equal(made.status, 202, JSON.stringify(made.body))
  const detail = await h.call('registrar-1', 'GET', `/v1/platform/proposals/${made.body.proposal.id}`)
  const evidence = scheduleReviewFor(detail.body.proposal)
  assert.ok(evidence)
  assert.equal(evidence.unassignedPct, 1)
  assert.equal(evidence.hardViolations, 0)
  assert.equal(evidence.gate.maxUnassignedPct, 2)
  assert.equal(evidence.demandPct, 130)
  assert.equal(evidence.roomOutage, 'room-1')
  h.setPct(4)
  await h.call('registrar-1', 'POST', `/v1/platform/proposals/${made.body.proposal.id}/approve`, { body: { baseRevision: detail.body.proposal.revision, rationale: 'Read the latest source.' } })
  const changed = await h.call('registrar-1', 'GET', `/v1/platform/proposals/${made.body.proposal.id}`)
  assert.deepEqual(changed.body.proposal.facts.scheduleReview, evidence, 'the original submission check is historical evidence, never replaced by a fresh model')
  assert.equal(scheduleReviewFor({ ...detail.body.proposal, version: 2 }), null, 'a revised proposal cannot claim the previous version evidence')
  const altered = structuredClone(detail.body.proposal); altered.steps[0].payload.demandPct = 140
  assert.equal(scheduleReviewFor(altered), null)
})
