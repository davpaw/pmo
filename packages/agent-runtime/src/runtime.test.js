import test from 'node:test'
import assert from 'node:assert/strict'
import { createAuditLog, createMemoryStorage } from '@highered/demo-state'
import { createProposalService, ProposalError } from '@highered/proposals'
import { createIntent } from '../../../src/contracts/intent.js'
import {
  AgentRuntimeError, COMPLIANCE_AGENT_POLICIES, DEMO_AGENTS, createAgentRuntime, createDemoServices, defineAgent, mergeFragment, prepareProposal,
  proposeFromFragment, readTool, stepTool, validateAgentDefinitions,
} from './index.js'

const ACADEMIC_PLAN = 'highered.academics.academic-plan'
const DEGREE_PROGRESS = 'highered.academics.degree-progress'
const SCHEDULE_PLAN = 'highered.registration.schedule-plan'
const COURSE_SEARCH = 'highered.registration.course-search'

const intent = () => createIntent({ subject: { id: 'stu-1', roles: ['student'] }, goal: 'Switch to CS', targetEntities: [{ type: 'student', id: 'stu-1' }] })
const cite = { kind: 'record', ref: 'r1', label: 'Evidence' }

const advising = (capabilities = {}, tools = [readTool(DEGREE_PROGRESS, () => ({ data: { ok: true }, citations: [cite] })), stepTool(ACADEMIC_PLAN)]) => defineAgent({ id: 'advising-agent', tools, capabilities })
const registrar = (capabilities = {}) => defineAgent({ id: 'registrar-agent', tools: [readTool(COURSE_SEARCH, () => ({ data: [] })), stepTool(SCHEDULE_PLAN)], capabilities })

const refused = (promise, code) => assert.rejects(promise, (error) => error instanceof AgentRuntimeError && error.code === code)

/* ------------------------------------------------------------ definitions */

test('definitions are checked against the registry before a runtime exists', () => {
  const messages = validateAgentDefinitions([
    defineAgent({ id: 'not-an-agent' }),
    defineAgent({ id: 'advising-agent', tools: [readTool('highered.finances.account-balance', () => ({}))] }),
    defineAgent({ id: 'registrar-agent', tools: [{ workUnitId: SCHEDULE_PLAN, run: () => ({}) }, readTool(COURSE_SEARCH)] }),
    defineAgent({ id: 'scheduling-agent', capabilities: { go: { run: () => ({}), handoffs: [{ agentId: 'financial-aid-agent', capability: 'x' }] } } }),
  ])
  assert.ok(messages.some((m) => m.includes('not-an-agent is not a registered agent')))
  assert.ok(messages.some((m) => m.includes('does not own')), 'tool on a module the agent does not own')
  assert.ok(messages.some((m) => m.includes('may be proposed but never run')), 'a record-changing tool must not run')
  assert.ok(messages.some((m) => m.includes('needs a run function')))
  assert.ok(messages.some((m) => m.includes('has no registered hand-off to financial-aid-agent')))
  assert.throws(() => createAgentRuntime({ agents: [defineAgent({ id: 'not-an-agent' })] }), (error) => error.code === 'DEFINITIONS_INVALID')
})

test('a declared hand-off must name a capability that exists', () => {
  const messages = validateAgentDefinitions([
    registrar({ plan: { run: () => ({}), handoffs: [{ agentId: 'advising-agent', capability: 'missing' }] } }),
    advising(),
  ])
  assert.ok(messages.some((m) => m.includes('no such capability')))
})

/* ------------------------------------------------------------ boundaries */

test('an agent can only read or propose work units of modules it owns', async () => {
  const runtime = createAgentRuntime({
    agents: [advising({
      reads: async (ctx) => ctx.read(COURSE_SEARCH, {}),
      steps: async (ctx) => ctx.step(SCHEDULE_PLAN, { courseIds: ['X'] }),
    })],
  })
  await refused(runtime.run({ intent: intent(), agentId: 'advising-agent', capability: 'reads' }), 'AGENT_SCOPE')
  await refused(runtime.run({ intent: intent(), agentId: 'advising-agent', capability: 'steps' }), 'AGENT_SCOPE')
})

test('reading and proposing are separate: a change can be a step, never a read', async () => {
  const runtime = createAgentRuntime({
    agents: [advising({
      readsChange: async (ctx) => ctx.read(ACADEMIC_PLAN, {}),
      stepsRead: async (ctx) => ctx.step(DEGREE_PROGRESS, {}),
      unbound: async (ctx) => ctx.step('highered.academics.advisor-appointment', {}),
      badPayload: async (ctx) => ctx.step(ACADEMIC_PLAN, {}),
    }, [readTool(DEGREE_PROGRESS, () => ({ data: 1 })), stepTool(ACADEMIC_PLAN, (payload) => (payload.studentId ? [] : ['studentId is required']))])],
  })
  const run = (capability) => runtime.run({ intent: intent(), agentId: 'advising-agent', capability })
  await refused(run('readsChange'), 'NOT_A_READ_UNIT')
  await refused(run('stepsRead'), 'READ_UNIT_CANNOT_BE_STEP')
  await refused(run('unbound'), 'TOOL_NOT_BOUND')
  await refused(run('badPayload'), 'STEP_PAYLOAD_INVALID')
})

test('a refusal is traced, and the trace survives on the error', async () => {
  const runtime = createAgentRuntime({ agents: [advising({ reads: async (ctx) => ctx.read(COURSE_SEARCH, {}) })] })
  await assert.rejects(runtime.run({ intent: intent(), agentId: 'advising-agent', capability: 'reads' }), (error) => {
    assert.equal(error.code, 'AGENT_SCOPE')
    assert.deepEqual(error.trace.map((entry) => entry.type), ['capability', 'refused'])
    return true
  })
})

test('an invalid intent, an unknown agent, and an unknown capability are refused', async () => {
  const runtime = createAgentRuntime({ agents: [advising({ go: () => ({}) })] })
  await refused(runtime.run({ intent: { goal: '' }, agentId: 'advising-agent', capability: 'go' }), 'INTENT_INVALID')
  await refused(runtime.run({ intent: intent(), agentId: 'registrar-agent', capability: 'go' }), 'AGENT_NOT_DEFINED')
  await refused(runtime.run({ intent: intent(), agentId: 'advising-agent', capability: 'nope' }), 'CAPABILITY_UNKNOWN')
})

/* ------------------------------------------------------------ hand-offs */

test('a hand-off returns the other agent\'s fragment under the same intent', async () => {
  const seen = []
  const runtime = createAgentRuntime({
    agents: [
      registrar({ ask: { handoffs: [{ agentId: 'advising-agent', capability: 'plan' }], run: async (ctx) => { const child = await ctx.handoff('advising-agent', 'plan', { n: 1 }); return { findings: { got: child.findings.n }, rationale: 'Registrar asked.' } } } }),
      advising({ plan: async (ctx, args) => { seen.push(ctx.intent.id); ctx.step(ACADEMIC_PLAN, { studentId: 'stu-1' }); return { findings: { n: args.n }, rationale: 'Advising planned.' } } }),
    ],
  })
  const i = intent()
  const { fragment, trace } = await runtime.run({ intent: i, agentId: 'registrar-agent', capability: 'ask' })
  assert.deepEqual(seen, [i.id])
  assert.equal(fragment.findings.got, 1)
  assert.equal(fragment.children[0].steps[0].workUnitId, ACADEMIC_PLAN)
  assert.equal(fragment.children[0].steps[0].agentId, 'advising-agent', 'steps record who prepared them')
  assert.ok(trace.some((entry) => entry.type === 'handoff' && entry.from === 'registrar-agent' && entry.to === 'advising-agent'))
})

test('hand-offs must be declared and registered', async () => {
  const runtime = createAgentRuntime({
    agents: [
      registrar({ undeclared: async (ctx) => ctx.handoff('advising-agent', 'plan') }),
      advising({ plan: () => ({}) }),
    ],
  })
  await refused(runtime.run({ intent: intent(), agentId: 'registrar-agent', capability: 'undeclared' }), 'HANDOFF_NOT_DECLARED')
})

test('a hand-off that loops back, or runs too deep, is stopped', async () => {
  const ping = { handoffs: [{ agentId: 'advising-agent', capability: 'pong' }], run: async (ctx) => { await ctx.handoff('advising-agent', 'pong'); return {} } }
  const pong = { handoffs: [{ agentId: 'registrar-agent', capability: 'ping' }], run: async (ctx) => { await ctx.handoff('registrar-agent', 'ping'); return {} } }
  const runtime = createAgentRuntime({ agents: [registrar({ ping }), advising({ pong })] })
  await refused(runtime.run({ intent: intent(), agentId: 'registrar-agent', capability: 'ping' }), 'HANDOFF_CYCLE')

  const shallow = createAgentRuntime({ agents: [registrar({ ping }), advising({ pong })], maxHandoffDepth: 1 })
  await refused(shallow.run({ intent: intent(), agentId: 'registrar-agent', capability: 'ping' }), 'HANDOFF_DEPTH')
})

/* ------------------------------------------------------------ fragments -> proposals */

const plannedRuntime = () => createAgentRuntime({
  agents: [
    registrar({
      ask: { handoffs: [{ agentId: 'advising-agent', capability: 'plan' }], run: async (ctx) => { await ctx.handoff('advising-agent', 'plan'); ctx.step(SCHEDULE_PLAN, { courseIds: ['CS-101'] }); return { rationale: 'Plan the term.', citations: [cite] } } },
      bare: async () => ({ rationale: 'Nothing to do.' }),
      uncited: async (ctx) => { ctx.step(SCHEDULE_PLAN, { courseIds: ['CS-101'] }); return { rationale: 'No evidence.' } },
    }),
    advising({ plan: async (ctx) => { await ctx.read(DEGREE_PROGRESS); ctx.step(ACADEMIC_PLAN, { studentId: 'stu-1' }); return { rationale: 'Fits.' } } }),
  ],
})

const setupProposals = () => createProposalService({ audit: createAuditLog({ storage: createMemoryStorage() }), policies: [] })

test('merging flattens steps, dedupes citations, and records who prepared what', async () => {
  const { fragment } = await plannedRuntime().run({ intent: intent(), agentId: 'registrar-agent', capability: 'ask' })
  const merged = mergeFragment(fragment)
  assert.deepEqual(merged.steps.map((step) => step.workUnitId), [SCHEDULE_PLAN, ACADEMIC_PLAN])
  assert.equal(merged.citations.length, 1, 'the same evidence cited twice appears once')
  assert.equal(merged.rationale, 'Plan the term. Fits.')
  assert.deepEqual(merged.handoffs, [{ agentId: 'advising-agent', workUnitIds: [ACADEMIC_PLAN] }])
})

test('a proposal with no steps or no evidence is refused before an approver sees it', async () => {
  const runtime = plannedRuntime()
  const proposals = setupProposals()
  const i = intent()
  const bare = (await runtime.run({ intent: i, agentId: 'registrar-agent', capability: 'bare' })).fragment
  assert.throws(() => proposeFromFragment({ proposals, intent: i, fragment: bare }), (error) => error.code === 'NO_STEPS')
  const uncited = (await runtime.run({ intent: i, agentId: 'registrar-agent', capability: 'uncited' })).fragment
  assert.throws(() => proposeFromFragment({ proposals, intent: i, fragment: uncited }), (error) => error.code === 'CITATIONS_REQUIRED')
})

test('a proposal filed by one agent carries other agents\' steps only through a verified hand-off', async () => {
  const proposals = setupProposals()
  const i = intent()
  const { fragment } = await plannedRuntime().run({ intent: i, agentId: 'registrar-agent', capability: 'ask' })
  const { proposal } = proposeFromFragment({ proposals, intent: i, fragment })
  assert.equal(proposal.status, 'drafted')
  assert.equal(proposal.agentId, 'registrar-agent')
  assert.deepEqual(proposal.handoffs, [{ agentId: 'advising-agent', workUnitIds: [ACADEMIC_PLAN] }])
  assert.equal(proposal.citations.length, 1)

  const steps = [{ workUnitId: ACADEMIC_PLAN, payload: {} }]
  const draft = (overrides) => proposals.draft({ intent: i, agentId: 'registrar-agent', steps, rationale: 'x', ...overrides })
  assert.throws(() => draft({}), (error) => error instanceof ProposalError && error.code === 'PROPOSAL_INVALID', 'no hand-off, no step')
  assert.throws(() => draft({ handoffs: [{ agentId: 'compliance-agent', workUnitIds: [ACADEMIC_PLAN] }] }), (error) => error.code === 'HANDOFF_NOT_ALLOWED')
  assert.throws(() => draft({ handoffs: [{ agentId: 'advising-agent', workUnitIds: ['highered.finances.payment'] }] }), (error) => error.code === 'HANDOFF_NOT_OWNED')
})

/* ------------------------------------------- the compliance agent, under policy */

const complianceFiling = async (capability, args, { subject = 'staff-1', roles = ['staff'] } = {}) => {
  const filed = createIntent({ subject: { id: subject, roles }, goal: 'Compliance request', targetEntities: [] })
  const proposals = createProposalService({ policies: COMPLIANCE_AGENT_POLICIES, audit: createAuditLog({ storage: createMemoryStorage() }), now: () => '2026-10-21T12:00:00.000Z' })
  const { fragment } = await createAgentRuntime({ agents: DEMO_AGENTS, services: createDemoServices({ twin: null }) }).run({ intent: filed, agentId: 'compliance-agent', capability, args })
  const { proposal } = prepareProposal({ proposals, intent: filed, fragment })
  return { proposals, proposal, fragment }
}
const officer = { kind: 'person', id: 'co-1', role: 'compliance-officer', roles: ['compliance-officer'] }
const administrator = { kind: 'person', id: 'admin-1', role: 'institution-admin', roles: ['institution-admin'] }
const rejectedWith = (code) => (error) => error instanceof ProposalError && error.code === code

test('policy asks a compliance officer to approve a consent change, and nothing runs before then', async () => {
  const { proposals, proposal } = await complianceFiling('consent-change', { action: 'grant', scopes: ['ai-context:schedule'] })
  assert.equal(proposal.status, 'awaiting_approval')
  assert.equal(proposal.decision.outcome, 'require_approval')
  assert.equal(proposal.decision.executable, false)
  assert.deepEqual(proposal.approvalTasks.map((task) => task.role), ['compliance-officer'])
  assert.ok(proposal.citations.some((item) => item.kind === 'policy' && item.ref === 'demo.compliance.consent-approval'))

  let executed = 0
  const session = { authenticated: true, subjectId: officer.id, roles: officer.roles, scopes: ['highered:*'], stepUpVerified: true }
  await assert.rejects(proposals.execute(proposal.id, { actor: officer, session, executor: () => { executed += 1 } }), rejectedWith('NOT_APPROVED'))
  assert.equal(executed, 0)

  assert.throws(() => proposals.approve(proposal.id, { actor: administrator, rationale: 'Looks fine.' }), rejectedWith('APPROVER_ROLE_MISMATCH'))
  const approved = proposals.approve(proposal.id, { actor: officer, rationale: 'The request is the person\'s own.' })
  assert.equal(approved.status, 'approved')
  assert.equal(approved.decision.executable, true)
})

test('the person a compliance request is about cannot approve it', async () => {
  const { proposals, proposal } = await complianceFiling('report-concern', { category: 'privacy', severity: 'low', summary: 'A printout was left in a shared room.' })
  assert.deepEqual(proposal.approvalTasks.map((task) => task.role), ['compliance-officer'])
  const self = { kind: 'person', id: 'staff-1', role: 'compliance-officer', roles: ['compliance-officer'] }
  assert.throws(() => proposals.approve(proposal.id, { actor: self, rationale: 'Yes.' }), rejectedWith('SEPARATION_OF_DUTIES'))
})

test('policy denies a disclosure with no stated basis before anyone is asked to approve it', async () => {
  const { proposal, fragment } = await complianceFiling('disclosure-request', {
    studentId: 'staff-1', recipient: 'A third party', purpose: 'Unstated', records: ['enrollment'], basis: 'other',
  })
  assert.equal(fragment.steps.length, 1, 'the agent prepares what was asked; policy decides')
  assert.equal(proposal.status, 'rejected')
  assert.equal(proposal.decision.outcome, 'deny')
  assert.deepEqual(proposal.decision.denials.map((denial) => denial.policyId), ['demo.compliance.disclosure-basis'])
  assert.equal(proposal.approvalTasks.length, 0)
})

test('an evidence export goes to an administrator, and a hold to a compliance officer', async () => {
  const exported = await complianceFiling('evidence-package', { kind: 'accreditation-review', range: { from: '2026-10-01', to: '2026-10-31' } }, { subject: 'aud-1', roles: ['auditor'] })
  assert.deepEqual(exported.proposal.approvalTasks.map((task) => task.role), ['institution-admin'])
  const held = await complianceFiling('retention-hold', { action: 'place', recordClass: 'transcript', studentId: 'staff-1', reason: 'litigation' })
  assert.deepEqual(held.proposal.approvalTasks.map((task) => task.role), ['compliance-officer'])
  assert.equal(held.proposal.status, 'awaiting_approval')
})
