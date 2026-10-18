import test from 'node:test'
import assert from 'node:assert/strict'
import { createAuditLog, createEventBackbone, createEventLog, createMemoryStorage } from '@highered/demo-state'
import { buildDemoTwinSeed, connectTwin, createInstitutionTwin } from '@highered/institution-twin'
import { createProposalService, ProposalError } from '@highered/proposals'
import { createSimulator, forecastCohort, twinSupply } from '@highered/simulation'
import {
  DEMO_AGENTS, PROGRAM_CHANGE_POLICIES, createDemoAgentRuntime, createDemoServices, observeCapacityOutcome, requestCapacityReview,
  requestProgramChange, sectionsOpenedExecutor, validateAgentDefinitions,
} from './index.js'

const NOW = '2026-10-17T12:00:00.000Z'
const registrar = { kind: 'person', id: 'reg-1', role: 'registrar', roles: ['registrar'] }
const advisor = { kind: 'person', id: 'adv-1', role: 'advisor', roles: ['advisor'] }
const aidReviewer = { kind: 'person', id: 'aid-1', role: 'financial_aid_reviewer', roles: ['financial_aid_reviewer'] }
const session = (actor) => ({ authenticated: true, subjectId: actor.id, roles: actor.roles, scopes: ['highered:*'], stepUpVerified: true })

const setup = () => {
  const backbone = createEventBackbone({ log: createEventLog({ storage: createMemoryStorage() }) })
  const twin = connectTwin({ twin: createInstitutionTwin({ seed: buildDemoTwinSeed() }), backbone }).twin
  const audit = createAuditLog({ storage: createMemoryStorage() })
  const proposals = createProposalService({ policies: PROGRAM_CHANGE_POLICIES, audit, now: () => NOW })
  const services = createDemoServices({ twin, now: () => NOW })
  const runtime = createDemoAgentRuntime({ twin, now: () => NOW, services })
  const simulator = createSimulator({ now: () => NOW })
  return { backbone, twin, audit, proposals, services, runtime, simulator, simulationContext: { twin, services } }
}
const atRisk = (env) => forecastCohort({
  cohort: env.services.cohort(), supply: twinSupply(env.twin), now: NOW, courseCredits: () => 4,
}).summary.atRisk

test('the agent definitions, including the capacity capabilities, agree with the registry', () => {
  assert.deepEqual(validateAgentDefinitions(DEMO_AGENTS), [])
})

test('a capacity review turns an undersupplied cohort into one ranked, simulated proposal awaiting the registrar', async () => {
  const env = setup()
  const { intent, proposal, findings } = await requestCapacityReview(env)

  assert.equal(intent.subject.id, 'capacity-monitor')
  assert.equal(intent.goal, 'Keep the cohort on track to graduate on time')
  assert.equal(findings.atRisk, 10)
  assert.equal(proposal.agentId, 'student-success-agent')
  assert.equal(proposal.status, 'awaiting_approval')
  assert.deepEqual(proposal.steps.map((step) => [step.workUnitId, step.agentId, step.payload.courseIds[0], step.payload.sectionsToOpen]), [
    ['highered.schedule-optimizer.planning-input', 'scheduling-agent', 'CS-250', 1],
    ['highered.schedule-optimizer.planning-input', 'scheduling-agent', 'MATH-210', 1],
    ['highered.schedule-optimizer.planning-input', 'scheduling-agent', 'CS-201', 1],
  ])
  assert.deepEqual(proposal.handoffs.map((handoff) => handoff.agentId), ['scheduling-agent'])
  assert.ok(proposal.citations.length >= 3)

  assert.equal(proposal.simulation.impacts.capacity.atRiskBefore, 10)
  assert.equal(proposal.simulation.impacts.capacity.atRiskAfter, 0)
  assert.deepEqual(proposal.simulation.violations, [])
  assert.deepEqual(proposal.approvalTasks.map((task) => task.role), ['registrar', 'registrar', 'registrar'])
  assert.equal(atRisk(env), 10, 'preparing opens nothing')
})

test('the proposal moves through simulated before it awaits approval', async () => {
  const env = setup()
  const { proposal } = await requestCapacityReview(env)
  assert.deepEqual(env.audit.query({ proposalId: proposal.id }).map((entry) => entry.event.type), [
    'proposal.drafted', 'proposal.policy_checked', 'proposal.simulated', 'proposal.awaiting_approval',
  ])
})

test('approval, execution, and observation close the loop: seats added, nobody late, outcome recorded', async () => {
  const env = setup()
  const { proposal } = await requestCapacityReview(env)
  const executor = sectionsOpenedExecutor({ publish: (event) => env.backbone.publish(event), now: () => NOW })

  await assert.rejects(env.proposals.execute(proposal.id, { actor: registrar, session: session(registrar), executor }), (error) => error instanceof ProposalError && error.code === 'NOT_APPROVED')
  env.proposals.approve(proposal.id, { actor: registrar, rationale: 'Rooms and instructors are available.' })
  assert.equal(env.proposals.get(proposal.id).status, 'approved')

  const done = await env.proposals.execute(proposal.id, { actor: registrar, session: session(registrar), executor })
  assert.equal(done.status, 'executed')
  assert.equal(env.backbone.events({ type: 'scheduling.sections_opened' }).length, 3)
  assert.equal(env.twin.getEntity({ type: 'course', id: 'CS-250' }).derived.sectionDemand.addedSeatsByTerm['2027-spring'], 20)
  assert.equal(atRisk(env), 0)

  const { proposal: observed, outcome } = observeCapacityOutcome({
    proposals: env.proposals, proposalId: proposal.id, twin: env.twin, services: env.services, publish: (event) => env.backbone.publish(event), now: () => NOW,
  })
  assert.equal(observed.status, 'observed')
  assert.deepEqual(outcome, { expected: { atRisk: 0, rescued: 10 }, actual: { atRisk: 0, rescued: 10 }, delta: { atRisk: 0 }, matched: true })
  assert.equal(env.backbone.events({ type: 'simulation.outcome_observed' }).length, 1)
  assert.equal(env.services.calibration.factor('open_section'), 1)
  assert.equal(env.services.calibration.samples('open_section'), 1)
  assert.equal(env.audit.verify().valid, true)
})

test('a second review after the sections open finds nothing to do', async () => {
  const env = setup()
  const { proposal } = await requestCapacityReview(env)
  env.proposals.approve(proposal.id, { actor: registrar, rationale: 'Yes.' })
  await env.proposals.execute(proposal.id, { actor: registrar, session: session(registrar), executor: sectionsOpenedExecutor({ publish: (event) => env.backbone.publish(event), now: () => NOW }) })

  const again = await requestCapacityReview(env)
  assert.equal(again.proposal, null)
  assert.equal(again.findings.atRisk, 0)
})

test('observing an outcome that fell short lowers what calibration expects next time', async () => {
  const env = setup()
  const { proposal } = await requestCapacityReview(env)
  env.proposals.approve(proposal.id, { actor: registrar, rationale: 'Yes.' })
  // only one of the three sections is actually opened
  const partial = ({ proposal: approved }) => sectionsOpenedExecutor({ publish: (event) => env.backbone.publish(event), now: () => NOW })({
    proposal: { ...approved, steps: approved.steps.slice(0, 1) },
  })
  await env.proposals.execute(proposal.id, { actor: registrar, session: session(registrar), executor: partial })

  const { outcome } = observeCapacityOutcome({ proposals: env.proposals, proposalId: proposal.id, twin: env.twin, services: env.services, now: () => NOW })
  assert.equal(outcome.matched, false)
  assert.equal(outcome.actual.atRisk, 10)
  assert.equal(env.services.calibration.factor('open_section'), 0.5)
})

test('the registrar cannot be bypassed: an advisor cannot approve a scheduling input', async () => {
  const env = setup()
  const { proposal } = await requestCapacityReview(env)
  assert.throws(() => env.proposals.approve(proposal.id, { actor: advisor, rationale: 'Looks fine.' }), (error) => error instanceof ProposalError)
})

test('a program change can be simulated before it is submitted for approval', async () => {
  const env = setup()
  const { proposal } = await requestProgramChange({
    runtime: env.runtime, proposals: env.proposals, studentId: 'student-full', toProgramId: 'cs-bs', deadline: '2029-05-31',
    simulator: env.simulator, simulationContext: env.simulationContext,
  })
  assert.equal(proposal.status, 'awaiting_approval')
  assert.ok(proposal.simulation, 'the approver can read the simulation')
  assert.equal(proposal.simulation.impacts.graduation[0].studentId, 'student-full')
  assert.equal(proposal.simulation.impacts.graduation[0].meetsDeadline, true)
  assert.ok(proposal.simulation.impacts.aid.length >= 1)
  assert.ok(proposal.simulation.impacts.seats.length >= 1)
  assert.deepEqual(proposal.approvalTasks.map((task) => task.role), ['advisor', 'advisor', 'financial_aid_reviewer'])
  void aidReviewer
})

test('an impossible deadline shows up as a violation the approver reads', async () => {
  const env = setup()
  const { proposal } = await requestProgramChange({
    runtime: env.runtime, proposals: env.proposals, studentId: 'student-full', toProgramId: 'cs-bs', deadline: '2027-05-31',
    simulator: env.simulator, simulationContext: env.simulationContext,
  })
  assert.ok(proposal.simulation.violations.some((violation) => violation.code === 'deadline-missed'))
})
