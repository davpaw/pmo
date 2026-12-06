import test from 'node:test'
import assert from 'node:assert/strict'
import { ACADEMIC_POLICIES } from '../../../src/contracts/academic-policies.js'
import { createHarness, TEST_POLICIES } from './test-harness.js'
import { createThresholdFactsProvider } from './threshold-facts.js'

const SCENARIO = 'highered.schedule-optimizer.scenario'
const SIMULATION = 'highered.schedule-optimizer.simulation'
const APPROVAL = 'highered.schedule-optimizer.scenario-approval'
const PAYLOAD = { term: '2026-fall', demandPct: 120, roomOutage: null }
const ROUTE = { connection: 'recorded', kind: 'recorded', mode: 'replay', source: 'authored-fixture', label: 'Demonstration response written for this demo, not from a live model', fallbackUsed: false }
const TRACE = { promptVersion: 'test.v1', route: ROUTE, reads: [SCENARIO, SIMULATION], tools: [], durationMs: 7 }
const readHandlers = {
  [SCENARIO]: () => ({ basis: 'observed', term: '2026-fall', sections: 723, hardViolations: 0, seatUtilisationPct: 68.2, sectionsOverCapacity: 0, seatsShort: 0 }),
  [SIMULATION]: ({ query }) => ({ basis: 'modeled', term: query.term, demandPct: Number(query.demandPct), roomOutage: query.roomOutage ?? null, sections: 723, unassigned: 0, unassignedPct: 0, hardViolations: 0, seatUtilisationPct: 80, sectionsOverCapacity: 115, seatsShort: 1067 }),
}
const draftingRunner = (calls = []) => ({
  agent: 'scheduling', agentId: 'scheduling-agent', proposes: APPROVAL, reads: [SCENARIO, SIMULATION], roles: ['registrar', 'scheduler', 'advisor'],
  ask: async ({ intent, request, readAs }) => {
    calls.push({ request, subject: intent.subject.id })
    await readAs(SCENARIO, { term: '2026-fall' })
    await readAs(SIMULATION, { term: '2026-fall', demandPct: 120, roomOutage: null })
    return {
      declined: false, reason: null, agentId: 'scheduling-agent',
      steps: [{ workUnitId: APPROVAL, payload: PAYLOAD, reversible: true, agentId: 'scheduling-agent' }],
      rationale: 'Open more sections before registration. Drafted by the scheduling agent (Demonstration response written for this demo, not from a live model); a person decides.',
      citations: [{ kind: 'record', ref: 'schedule-optimizer:scenario:2026-fall', label: 'Schedule scenario for 2026-fall' }, { kind: 'record', ref: 'schedule-optimizer:simulation:2026-fall:120', label: 'Schedule what-if at 120% demand' }],
      trace: TRACE,
    }
  },
})
const setup = (runner = draftingRunner(), extra = {}) => {
  const h = createHarness({ seedPolicies: [TEST_POLICIES[0], ...ACADEMIC_POLICIES], apiOptions: { readHandlers, factsProvider: createThresholdFactsProvider({ readHandlers: extra.readHandlers || readHandlers, services: {} }), agentRunners: { scheduling: runner }, ...extra } })
  const ask = (who, request = 'Plan fall for a 20 percent rise in demand', name = 'scheduling') => h.call(who, 'POST', `/v1/platform/agents/${name}/ask`, { body: { request } })
  return { h, ask }
}
const agentEvents = (h) => h.api.audit.entries().filter((entry) => entry.event.type === 'agent.asked')

test('an ask that is not for a known agent, or has no request, is refused', async () => {
  const { ask } = setup()
  assert.equal((await ask('advisor-1', 'plan', 'nobody')).status, 404)
  assert.equal((await ask('advisor-1', 'plan', '__proto__')).status, 404)
  assert.equal((await ask('advisor-1', '   ')).status, 400)
  assert.equal((await ask('advisor-1', '')).body.error.code, 'REQUEST_REQUIRED')
})

test('a person who may not propose what the agent proposes is refused before any model is asked', async () => {
  const calls = []
  const { h, ask } = setup(draftingRunner(calls))
  const refused = await ask('student-1')
  assert.equal(refused.status, 403)
  assert.deepEqual(calls, [], 'the agent was never run')
  assert.deepEqual(agentEvents(h), [])
})

test('what the agent drafts is an ordinary proposal: waiting for approval, with its rationale and citations kept', async () => {
  const calls = []
  const { h, ask } = setup(draftingRunner(calls))
  const response = await ask('advisor-1', 'Plan fall for a 20 percent rise in demand')
  assert.equal(response.status, 202)
  assert.equal(response.body.proposal.status, 'awaiting_approval')
  assert.deepEqual(response.body.proposal.decision.requiredApprovals.map((item) => item.role), ['registrar'])
  assert.deepEqual(response.body.agent, { agent: 'scheduling', mode: 'replay', label: ROUTE.label, reads: [SCENARIO, SIMULATION], promptVersion: 'test.v1', durationMs: 7 })
  assert.deepEqual(calls, [{ request: 'Plan fall for a 20 percent rise in demand', subject: 'advisor-1' }], 'the agent ran for the person who asked')
  const stored = await h.call('advisor-1', 'GET', `/v1/platform/proposals/${response.body.proposal.id}`)
  assert.equal(stored.status, 200)
  assert.match(stored.body.proposal.rationale, /Open more sections before registration\..*not from a live model\); a person decides\./)
  assert.deepEqual(stored.body.proposal.citations.map((c) => c.ref), ['schedule-optimizer:scenario:2026-fall', 'schedule-optimizer:simulation:2026-fall:120'])
  assert.deepEqual(stored.body.proposal.steps.map((s) => s.workUnitId), [APPROVAL])
})

test('the approval rules are unchanged: the person who asked cannot approve, the registrar can, and nothing runs without a person', async () => {
  const { h, ask } = setup()
  const drafted = (await ask('advisor-1')).body.proposal
  const own = await h.call('advisor-1', 'POST', `/v1/platform/proposals/${drafted.id}/approve`, { body: { rationale: 'Approving my own request.' } })
  assert.equal(own.status, 403)
  assert.equal(own.body.error.code, 'NOT_AN_APPROVER')
  const noReason = await h.call('registrar-1', 'POST', `/v1/platform/proposals/${drafted.id}/approve`, { body: {} })
  assert.equal(noReason.status, 400)
  const approved = await h.call('registrar-1', 'POST', `/v1/platform/proposals/${drafted.id}/approve`, { body: { rationale: 'Approved: capacity plan.' } })
  assert.equal(approved.status, 200)
  assert.equal(approved.body.proposal.status, 'approved')
  const executed = await h.call('advisor-1', 'POST', `/v1/platform/proposals/${drafted.id}/execute`, { body: { baseRevision: approved.body.proposal.revision } })
  assert.ok(executed.status >= 400, 'approval alone executes nothing: execution still needs a recent multi-factor sign-in')
})

test('the agent reads as the person who asked, so a read that person may not make stops it', async () => {
  const restricted = { ...readHandlers, [SIMULATION]: { roles: ['registrar'], run: readHandlers[SIMULATION] } }
  const { h, ask } = setup(draftingRunner(), { readHandlers: restricted })
  const refused = await ask('advisor-1')
  assert.equal(refused.status, 403)
  assert.equal(refused.body.error.code, 'ROLE_REQUIRED')
  assert.deepEqual(agentEvents(h).map((entry) => [entry.event.payload.outcome, entry.event.payload.code]), [['read_refused', 'ROLE_REQUIRED']])
  assert.equal((await h.call('advisor-1', 'GET', '/v1/platform/proposals')).body.proposals.length, 0)
})

test('a read outside the agent\'s declared reads is refused by the server even if the agent asks for it', async () => {
  const greedy = { ...draftingRunner(), ask: async ({ readAs }) => { await readAs('highered.records.transcript', {}); return { declined: true, reason: 'x', trace: TRACE } } }
  const { h, ask } = setup(greedy)
  const refused = await ask('advisor-1')
  assert.equal(refused.status, 403)
  assert.equal(refused.body.error.code, 'READ_NOT_ALLOWED')
  assert.equal(agentEvents(h)[0].event.payload.outcome, 'read_refused')
})

test('a request the agent declines drafts nothing', async () => {
  const declining = { ...draftingRunner(), ask: async () => ({ declined: true, reason: 'That is not a schedule plan.', steps: [], trace: TRACE }) }
  const { h, ask } = setup(declining)
  const response = await ask('advisor-1', 'What is the weather?')
  assert.equal(response.status, 200)
  assert.equal(response.body.declined, true)
  assert.equal(response.body.reason, 'That is not a schedule plan.')
  assert.equal((await h.call('advisor-1', 'GET', '/v1/platform/proposals')).body.proposals.length, 0)
  assert.equal(agentEvents(h)[0].event.payload.outcome, 'declined')
})

test('an answer the agent\'s own rules refused, or a model that could not answer, drafts nothing and says why', async () => {
  const failing = (code, details = {}) => ({ ...draftingRunner(), ask: async () => { throw Object.assign(new Error(`rule ${code}`), { name: 'AgentRuntimeError', code, details }) } })
  for (const code of ['UNSUPPORTED_PROPOSAL', 'ARGS_INVALID', 'READ_NOT_ALLOWED', 'MODEL_ACTION_UNKNOWN', 'READ_LIMIT']) {
    const { h, ask } = setup(failing(code))
    const response = await ask('advisor-1')
    assert.equal(response.status, 422, code)
    assert.equal(response.body.error.code, 'AGENT_OUTPUT_REFUSED')
    assert.equal(response.body.error.details.code, code)
    assert.deepEqual(agentEvents(h).map((entry) => [entry.event.payload.outcome, entry.event.payload.code]), [['refused', code]])
    assert.equal((await h.call('advisor-1', 'GET', '/v1/platform/proposals')).body.proposals.length, 0)
  }
  const { h, ask } = setup(failing('MODEL_UNAVAILABLE', { code: 'RECORDING_MISSING' }))
  const unavailable = await ask('advisor-1')
  assert.equal(unavailable.status, 503)
  assert.equal(unavailable.body.error.code, 'AGENT_UNAVAILABLE')
  assert.equal(agentEvents(h)[0].event.payload.outcome, 'model_unavailable')
  const { ask: askOther } = setup({ ...draftingRunner(), ask: async () => { throw new Error('a bug') } })
  assert.equal((await askOther('advisor-1')).status, 500, 'an unexpected error is not turned into a refusal')
})

test('the audit record names the route, prompt version, reads and mode, and holds neither the request nor any prompt', async () => {
  const { h, ask } = setup()
  const request = 'DISTINCTIVE-REQUEST-WORDS plan fall'
  const response = await ask('advisor-1', request)
  const events = agentEvents(h)
  assert.equal(events.length, 1)
  const payload = events[0].event.payload
  assert.deepEqual(payload, { agent: 'scheduling', outcome: 'drafted', mode: 'replay', source: 'authored-fixture', connection: 'recorded', fallbackUsed: false, promptVersion: 'test.v1', reads: [SCENARIO, SIMULATION], durationMs: 7 })
  assert.ok(events[0].event.entityRefs.some((ref) => ref.type === 'proposal' && ref.id === response.body.proposal.id))
  assert.ok(!JSON.stringify(h.api.audit.entries().filter((e) => e.event.type === 'agent.asked')).includes('DISTINCTIVE-REQUEST-WORDS'))
})

test('an agent that proposes a work unit it does not own is not set up, and the route says so', async () => {
  const wrong = { ...draftingRunner(), proposes: 'highered.student-aid.package-release' }
  const { ask } = setup(wrong)
  const response = await ask('registrar-1')
  assert.equal(response.status, 500)
  assert.equal(response.body.error.code, 'AGENT_MISCONFIGURED')
})

test('an agent that does not say who may ask it cannot be asked by anyone', async () => {
  const { h, ask } = setup({ ...draftingRunner(), roles: undefined })
  const response = await ask('registrar-1')
  assert.equal(response.status, 500)
  assert.equal(response.body.error.code, 'AGENT_MISCONFIGURED')
  assert.deepEqual(agentEvents(h), [])
})

test('a person whose role is not on the agent\'s list is refused before any model is asked, whatever else they may do', async () => {
  const calls = []
  const { h, ask } = setup(draftingRunner(calls))
  for (const who of ['student-1', 'exec-1']) {
    const response = await ask(who)
    assert.equal(response.status, 403, who)
    assert.equal(response.body.error.code, 'ROLE_REQUIRED', who)
  }
  assert.deepEqual(calls, [])
  assert.deepEqual(agentEvents(h), [])
})
