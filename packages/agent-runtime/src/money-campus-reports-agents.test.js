import assert from 'node:assert/strict'
import test from 'node:test'
import { createIntent } from '../../../src/contracts/intent.js'
import {
  AgentRuntimeError, DEMO_AGENTS, campusServicesAgent, createAgentRuntime, createDemoServices, financialAidAgent, operationsAgent, studentAccountsAgent, validateAgentDefinitions,
} from './index.js'

const intent = (id = 'student-full') => createIntent({ subject: { id, roles: ['student'] }, goal: 'Help me', targetEntities: [] })
const services = (options = {}) => createDemoServices({ twin: null, ...options })
const run = (agentId, capability, args, { subject, ...options } = {}) => createAgentRuntime({ agents: DEMO_AGENTS, services: services(options) })
  .run({ intent: intent(subject), agentId, capability, args })
const refused = (promise, code) => assert.rejects(promise, (error) => error instanceof AgentRuntimeError && error.code === code)
const units = (fragment) => fragment.steps.map((step) => step.workUnitId)

test('the money, campus and reports agents agree with the registry and bind only what they own', () => {
  assert.deepEqual(validateAgentDefinitions(DEMO_AGENTS), [])
  assert.equal(DEMO_AGENTS.length, 13)
  for (const agent of [financialAidAgent, studentAccountsAgent, campusServicesAgent, operationsAgent]) assert.ok(agent.tools.length > 0)
})

test('financial aid reports the position and prepares an appeal only when asked, with a reason', async () => {
  const { fragment } = await run('financial-aid-agent', 'aid-position', { studentId: 'student-full' })
  assert.equal(fragment.findings.undisbursedCents, 400_000)
  assert.equal(fragment.steps.length, 0)
  assert.ok(fragment.citations.length > 0)

  const appeal = await run('financial-aid-agent', 'aid-position', { studentId: 'student-full', appealReason: 'Family income dropped' })
  assert.deepEqual(units(appeal.fragment), ['highered.student-aid.aid-appeal'])
  assert.equal(appeal.fragment.steps[0].payload.reason, 'Family income dropped')
  assert.equal(appeal.fragment.findings.appealPrepared, true)
})

test('student accounts proposes a payment plan only for an open balance with no refund to offset it', async () => {
  const owing = await run('student-accounts-agent', 'account-position', { studentId: 'student-full' }, { balances: { 'student-full': 90_000 } })
  assert.deepEqual(units(owing.fragment), ['highered.finances.payment-plan'])
  const offset = await run('student-accounts-agent', 'account-position', { studentId: 'student-full' }, { balances: { 'student-full': 90_000 }, refunds: { 'student-full': 5_000 } })
  assert.equal(offset.fragment.steps.length, 0)
  const clear = await run('student-accounts-agent', 'account-position', { studentId: 'student-full' })
  assert.equal(clear.fragment.findings.offerPlan, false)
})

test('campus services summarises card, parking and dining, and proposes a lost-card step only for a live card', async () => {
  const summary = await run('campus-services-agent', 'campus-access-summary', { studentId: 'student-full' })
  assert.equal(summary.fragment.steps.length, 0)
  assert.deepEqual(summary.fragment.findings, { credentialStatus: 'active', hasPermit: true, mealBalanceCents: 12_500 })

  const lost = await run('campus-services-agent', 'lost-card', { studentId: 'student-full' })
  assert.deepEqual(units(lost.fragment), ['highered.identity.lost-card'])
  assert.equal(lost.fragment.steps[0].payload.mealBalanceCents, 12_500)

  const already = await run('campus-services-agent', 'lost-card', { studentId: 'student-lost' }, { subject: 'student-lost' })
  assert.equal(already.fragment.steps.length, 0)
  await refused(run('campus-services-agent', 'lost-card', { studentId: 'enrollee' }, { subject: 'enrollee' }), 'NO_CREDENTIAL')
})

test('a report is built only from defined measures and a person-level measure is flagged', async () => {
  const aggregate = await run('operations-agent', 'report-build', { title: 'Fall snapshot', metricIds: ['enrollment-headcount', 'retention-rate'] })
  assert.deepEqual(units(aggregate.fragment), ['highered.reports.report-build'])
  assert.equal(aggregate.fragment.steps[0].payload.containsPersonLevel, false)

  const named = await run('operations-agent', 'report-build', { title: 'Holds', metricIds: ['students-on-hold'] })
  assert.equal(named.fragment.steps[0].payload.containsPersonLevel, true)
  assert.deepEqual(named.fragment.findings.personLevel, ['students-on-hold'])

  await refused(run('operations-agent', 'report-build', { title: 'Made up', metricIds: ['no-such-measure'] }), 'METRIC_UNKNOWN')
})

test('a facility issue becomes a work order only when there is not one already', async () => {
  const fresh = await run('operations-agent', 'facility-issue', { buildingId: 'science-hall', issue: 'Lab 2 fume hood is loud' })
  assert.deepEqual(units(fresh.fragment), ['highered.operations.work-order'])
  const degraded = await run('operations-agent', 'facility-issue', { buildingId: 'north-dorm', issue: 'No hot water' })
  assert.equal(degraded.fragment.steps[0].payload.status, 'degraded')
  const duplicate = await run('operations-agent', 'facility-issue', { buildingId: 'library', issue: 'Light out' })
  assert.equal(duplicate.fragment.steps.length, 0)
  assert.equal(duplicate.fragment.findings.duplicate, true)
})

test('an agent cannot reach into another module: the campus agent has no tool for aid', async () => {
  const runtime = createAgentRuntime({ agents: [campusServicesAgent], services: services() })
  assert.ok(!campusServicesAgent.tools.some((tool) => tool.workUnitId.startsWith('highered.student-aid.')))
  await refused(runtime.run({ intent: intent(), agentId: 'financial-aid-agent', capability: 'aid-position', args: { studentId: 'student-full' } }), 'AGENT_NOT_DEFINED')
})
