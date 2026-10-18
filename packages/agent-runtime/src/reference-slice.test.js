import test from 'node:test'
import assert from 'node:assert/strict'
import { createAuditLog, createEventBackbone, createEventLog, createMemoryStorage } from '@highered/demo-state'
import { buildDemoTwinSeed, connectTwin, createInstitutionTwin } from '@highered/institution-twin'
import { createProposalService, ProposalError } from '@highered/proposals'
import {
  AgentRuntimeError, DEMO_AGENTS, PROGRAM_CHANGE_POLICIES, createDemoAgentRuntime, programChangeExecutor, requestProgramChange, validateAgentDefinitions,
} from './index.js'

const NOW = '2026-10-17T12:00:00.000Z'
const advisor = { kind: 'person', id: 'adv-1', role: 'advisor', roles: ['advisor'] }
const aidReviewer = { kind: 'person', id: 'aid-1', role: 'financial_aid_reviewer', roles: ['financial_aid_reviewer'] }
const session = (actor) => ({ authenticated: true, subjectId: actor.id, roles: actor.roles, scopes: ['highered:*'], stepUpVerified: true })

const setup = () => {
  const backbone = createEventBackbone({ log: createEventLog({ storage: createMemoryStorage() }) })
  const twin = connectTwin({ twin: createInstitutionTwin({ seed: buildDemoTwinSeed() }), backbone }).twin
  const audit = createAuditLog({ storage: createMemoryStorage() })
  const proposals = createProposalService({ policies: PROGRAM_CHANGE_POLICIES, audit, now: () => NOW })
  const traces = []
  const runtime = createDemoAgentRuntime({ twin, now: () => NOW, onTrace: (entry) => traces.push(entry) })
  return { backbone, twin, audit, proposals, runtime, traces }
}
const request = (env, overrides = {}) => requestProgramChange({
  runtime: env.runtime, proposals: env.proposals, studentId: 'student-full', toProgramId: 'cs-bs', deadline: '2029-05-31', ...overrides,
})

test('the demo agents agree with the registry', () => {
  assert.deepEqual(validateAgentDefinitions(DEMO_AGENTS), [])
})

test('"switch to CS and still graduate by spring 2029" becomes one cited proposal, prepared by three agents', async () => {
  const env = setup()
  const { intent, proposal, findings } = await request(env)

  assert.deepEqual(intent.constraints.find((c) => c.key === 'graduation'), { kind: 'deadline', key: 'graduation', value: '2029-05-31', hard: true })
  assert.equal(proposal.status, 'awaiting_approval')
  assert.equal(proposal.agentId, 'student-success-agent')
  assert.deepEqual(proposal.steps.map((step) => [step.workUnitId, step.agentId]), [
    ['highered.academics.academic-plan', 'advising-agent'],
    ['highered.registration.schedule-plan', 'registrar-agent'],
    ['highered.aid-eligibility.exception-review', 'financial-aid-agent'],
  ])
  assert.deepEqual(proposal.handoffs.map((handoff) => handoff.agentId), ['advising-agent', 'registrar-agent', 'financial-aid-agent'])
  assert.ok(proposal.citations.length >= 3)
  assert.ok(proposal.citations.every((citation) => citation.kind && citation.ref))
  assert.ok(proposal.rationale.startsWith('Request to move student-full from bio-bs to BS Computer Science'))

  // 60 credits earned, 60 to go at 15 a term: four terms, a term to spare
  assert.equal(findings.graduationTerm, 'Fall 2028')
  assert.equal(findings.meetsDeadline, true)
  assert.deepEqual(findings.risks, ['aid needs review', 'remaining cost rises'])
  const plan = proposal.steps[0].payload
  assert.equal(plan.toProgramId, 'cs-bs')
  assert.equal(plan.fromProgramId, 'bio-bs')
})

test('policy asks an advisor for the plan and schedule, and a reviewer for aid; nothing runs before then', async () => {
  const env = setup()
  const { proposal } = await request(env)
  assert.equal(proposal.decision.outcome, 'require_approval')
  assert.equal(proposal.decision.executable, false)
  assert.deepEqual(proposal.approvalTasks.map((task) => task.role), ['advisor', 'advisor', 'financial_aid_reviewer'])
  assert.equal(env.twin.getEntity({ type: 'student', id: 'student-full' }).derived.program.programId, 'bio-bs', 'preparing changes nothing')
  assert.equal(env.backbone.events({ type: 'academics.*' }).length, 0)
})

test('once approved, the owning service executes and the twin shows the new program', async () => {
  const env = setup()
  const { proposal } = await request(env)
  const id = proposal.id
  const executor = programChangeExecutor({ publish: (event) => env.backbone.publish(event), now: () => NOW })

  await assert.rejects(env.proposals.execute(id, { actor: advisor, session: session(advisor), executor }), (error) => error instanceof ProposalError && error.code === 'NOT_APPROVED')
  env.proposals.approve(id, { actor: advisor, rationale: 'The plan is feasible.' })
  assert.equal(env.proposals.get(id).status, 'awaiting_approval', 'the aid review is still open')
  env.proposals.approve(id, { actor: aidReviewer, rationale: 'Aid hold is being worked.' })
  assert.equal(env.proposals.get(id).status, 'approved')

  const done = await env.proposals.execute(id, { actor: advisor, session: session(advisor), executor })
  assert.equal(done.status, 'executed')
  const student = env.twin.getEntity({ type: 'student', id: 'student-full' })
  assert.equal(student.derived.program.programId, 'cs-bs')
  const [event] = env.backbone.events({ type: 'academics.program_changed' })
  assert.equal(event.causedBy.proposalId, id, 'the event points back to the proposal that caused it')
  assert.equal(env.audit.verify().valid, true)
})

test('the student cannot approve their own change', async () => {
  const env = setup()
  const { proposal } = await request(env)
  const student = { kind: 'person', id: 'student-full', role: 'advisor', roles: ['advisor'] }
  assert.throws(() => env.proposals.approve(proposal.id, { actor: student, rationale: 'Yes.' }), (error) => error instanceof ProposalError)
})

test('a medium aid risk also goes to review, with the reason attached', async () => {
  const env = setup()
  const { proposal } = await request(env, { studentId: 'enrollee' })
  const review = proposal.steps.find((step) => step.workUnitId === 'highered.aid-eligibility.exception-review')
  assert.equal(review.agentId, 'financial-aid-agent')
  assert.equal(review.payload.aidRisk, 'medium')
  assert.deepEqual(review.payload.reasons, ['a medium-severity hold is blocking progression'])
})

test('a deadline that cannot be met is reported, not hidden', async () => {
  const env = setup()
  const { findings, proposal } = await request(env, { deadline: '2027-12-31' })
  assert.equal(findings.meetsDeadline, false)
  assert.ok(findings.risks.includes('graduation falls after the deadline'))
  assert.ok(proposal.rationale.includes('after the 2027-12-31 deadline'))
})

test('a request that changes nothing, or names nobody, is refused with a reason', async () => {
  const env = setup()
  await assert.rejects(request(env, { toProgramId: 'bio-bs' }), (error) => error instanceof AgentRuntimeError && error.code === 'WORKFLOW_FAILED')
  await assert.rejects(request(env, { studentId: 'nobody' }), (error) => error instanceof AgentRuntimeError && error.code === 'WORKFLOW_FAILED')
})

test('every agent call lands in the trace, in order', async () => {
  const env = setup()
  const { trace } = await request(env)
  assert.deepEqual(trace.filter((entry) => entry.type === 'handoff').map((entry) => `${entry.from}>${entry.to}`), [
    'student-success-agent>advising-agent',
    'student-success-agent>registrar-agent',
    'registrar-agent>scheduling-agent',
    'student-success-agent>financial-aid-agent',
    'financial-aid-agent>student-accounts-agent',
  ])
  assert.ok(trace.every((entry) => entry.at === NOW))
  assert.equal(env.traces.length, trace.length)
})
