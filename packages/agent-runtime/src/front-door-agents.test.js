import assert from 'node:assert/strict'
import test from 'node:test'
import { createIntent } from '../../../src/contracts/intent.js'
import { applyKindChange, DEFAULT_TARGET_KINDS } from '@highered/recruiting'
import {
  AgentRuntimeError, DEMO_AGENTS, admissionsAgent, createAgentRuntime, createDemoServices, enrollmentAgent, recruitingAgent, validateAgentDefinitions,
} from './index.js'

const intent = () => createIntent({ subject: { id: 'rec-1', roles: ['recruiter'] }, goal: 'Plan outreach', targetEntities: [] })
const services = createDemoServices({ twin: null })
const runtime = () => createAgentRuntime({ agents: [recruitingAgent, admissionsAgent, enrollmentAgent], services })
const plan = (args) => runtime().run({ intent: intent(), agentId: 'recruiting-agent', capability: 'campaign-plan', args })
const refused = (promise, code) => assert.rejects(promise, (error) => error instanceof AgentRuntimeError && error.code === code)

test('the three front-door agents agree with the registry', () => {
  assert.deepEqual(validateAgentDefinitions(DEMO_AGENTS), [])
  assert.ok(['recruiting-agent', 'admissions-agent', 'enrollment-agent'].every((id) => DEMO_AGENTS.some((agent) => agent.id === id)))
})

test('a campaign plan for a prospect kind counts the audience, asks admissions about the queue, and proposes one step', async () => {
  const { fragment } = await plan({ targetKind: 'international', name: 'Spring open house' })
  assert.deepEqual(fragment.steps.map((step) => step.workUnitId), ['highered.recruiting.campaign'])
  const payload = fragment.steps[0].payload
  assert.equal(payload.targetKind, 'international')
  assert.equal(payload.audienceSize, fragment.findings.audienceSize)
  assert.equal(fragment.findings.audienceSize + fragment.findings.excludedDuplicates + fragment.findings.excludedNoConsent, fragment.findings.matched)
  assert.equal(fragment.children[0].agentId, 'admissions-agent')
  assert.equal(typeof fragment.findings.reviewBacklog, 'number')
  assert.ok(fragment.citations.length >= 2 && fragment.rationale.length > 0)
})

test('the approval rule comes from the kind, so a configured limit changes the proposal', async () => {
  const standard = await plan({ targetKind: 'student', name: 'Fall visit' })
  assert.equal(standard.fragment.findings.approval.required, standard.fragment.findings.audienceSize >= 200)
  const always = applyKindChange(DEFAULT_TARGET_KINDS, 'student', { autoSendBelow: 0 }).kinds.find((kind) => kind.id === 'student')
  const strict = await plan({ kind: always, name: 'Fall visit' })
  assert.equal(strict.fragment.steps[0].payload.approvalRequired, true)
  assert.equal(strict.fragment.steps[0].payload.approverRole, 'enrollment-manager')
})

test('workforce kinds need approval, never use text messages, and skip the admissions hand-off', async () => {
  for (const targetKind of ['staff', 'professor']) {
    const { fragment } = await plan({ targetKind, name: `${targetKind} search` })
    assert.equal(fragment.steps[0].payload.approvalRequired, true)
    assert.equal(fragment.steps[0].payload.approverRole, 'talent-lead')
    assert.equal(fragment.children.length, 0)
  }
  await refused(plan({ targetKind: 'professor', channel: 'sms' }), 'CHANNEL_NOT_ALLOWED')
})

test('an unknown kind, an invalid kind, a rejected draft and an empty audience are refused', async () => {
  await refused(plan({ targetKind: 'nobody' }), 'TARGET_UNKNOWN')
  await refused(plan({ kind: { ...DEFAULT_TARGET_KINDS[0], autoSendBelow: 9999 } }), 'TARGET_INVALID')
  await refused(plan({ targetKind: 'medical', draft: { subject: 'Hello', body: 'Because of your condition, apply.' } }), 'DRAFT_REJECTED')
  const nobody = applyKindChange(DEFAULT_TARGET_KINDS, 'student', { filter: { territory: 'Nowhere' } }).kinds.find((kind) => kind.id === 'student')
  await refused(plan({ kind: nobody }), 'EMPTY_AUDIENCE')
})

test('admissions reports queue health and recommends only for a complete, undecided file', async () => {
  const run = (capability, args) => runtime().run({ intent: intent(), agentId: 'admissions-agent', capability, args })
  const health = await run('queue-health', {})
  assert.equal(typeof health.fragment.findings.decisionReady, 'number')
  assert.equal(health.fragment.steps.length, 0)

  const admissions = services.frontDoor.admissions
  const ready = admissions.queue({ stage: 'decision-ready' }).map((row) => admissions.application(row.id)).find((file) => !file.missing.length && !file.decision)
  const admit = await run('decision-recommendation', { applicationId: ready.id, outcome: 'admit' })
  assert.deepEqual(admit.fragment.steps.map((step) => step.workUnitId), ['highered.admissions.decision'])
  assert.equal(admit.fragment.children[0].agentId, 'enrollment-agent')
  const waitlist = await run('decision-recommendation', { applicationId: ready.id, outcome: 'waitlist' })
  assert.equal(waitlist.fragment.children.length, 0)

  await refused(run('decision-recommendation', { applicationId: ready.id, outcome: 'maybe' }), 'STEP_PAYLOAD_INVALID')
  await refused(run('decision-recommendation', { applicationId: 'APP-0', outcome: 'admit' }), 'APPLICATION_UNKNOWN')
  const incomplete = admissions.missingDocuments()[0]
  await refused(run('decision-recommendation', { applicationId: incomplete.applicationId, outcome: 'admit' }), 'FILE_INCOMPLETE')
})

test('enrollment states that yield is modeled and only proposes a strategy', async () => {
  const run = (capability, args) => runtime().run({ intent: intent(), agentId: 'enrollment-agent', capability, args })
  const outlook = await run('yield-outlook', {})
  assert.equal(outlook.fragment.findings.modeled, true)
  assert.match(outlook.fragment.rationale, /estimates/)
  const strategy = await run('offer-strategy', { strategy: 'add-aid' })
  assert.deepEqual(strategy.fragment.steps.map((step) => step.workUnitId), ['highered.enrollment.offer-strategy'])
  assert.equal((await run('offer-strategy', { strategy: 'extend-deadline' })).fragment.steps[0].payload.addedAidCents, 0)
  await refused(run('offer-strategy', { strategy: 'waive-everything' }), 'STRATEGY_UNKNOWN')
})
