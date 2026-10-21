import assert from 'node:assert/strict'
import test from 'node:test'
import { AGENT_REGISTRY } from '../../../src/contracts/agent.js'
import { createIntent } from '../../../src/contracts/intent.js'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import {
  AgentRuntimeError, DEMO_AGENTS, STUDENT_HEALTH_CONSENT_SCOPE, createAgentRuntime, createDemoServices, defineAgent, readTool, studentHealthAgent, validateAgentDefinitions,
} from './index.js'

const run = (capability, args, { subject = 'student-full', roles = ['student'], consent = true, scopes = null, services = createDemoServices({ twin: null }), agents = DEMO_AGENTS } = {}) => createAgentRuntime({ agents, services }).run({
  intent: createIntent({ subject: { id: subject, roles }, goal: 'Help with my health visit', targetEntities: [], consentScopes: scopes ?? (consent ? [STUDENT_HEALTH_CONSENT_SCOPE] : []) }),
  agentId: 'student-health-agent',
  capability,
  args,
})
const refusedWith = (code) => (error) => error instanceof AgentRuntimeError && error.code === code
const units = (fragment) => fragment.steps.map((step) => step.workUnitId)
const CAPABILITIES = {
  'health-status': {},
  'appointment-request': { action: 'book' },
  'message-health-staff': {},
  'absence-note': { kind: 'absence-note' },
}

test('the student-health agent is defined, bound only to student-health work units, and is a registered definition', () => {
  assert.deepEqual(validateAgentDefinitions(DEMO_AGENTS), [])
  assert.equal(DEMO_AGENTS.length, 13)
  const owned = GW_MCP_WORK_UNIT_REGISTRY.filter((unit) => unit.moduleId === 'student-health').map((unit) => unit.id).sort()
  assert.deepEqual(studentHealthAgent.tools.map((tool) => tool.workUnitId).sort(), owned)
  assert.deepEqual(studentHealthAgent.tools.filter((tool) => typeof tool.run === 'function').map((tool) => tool.workUnitId).sort(), [
    'highered.student-health.appointment', 'highered.student-health.immunization',
  ])
})

test('with consent the agent reports appointment and immunization status, and nothing more', async () => {
  const { fragment } = await run('health-status', { studentId: 'student-full' })
  assert.equal(fragment.steps.length, 0)
  assert.deepEqual(fragment.findings, {
    proposed: false,
    hasUpcomingAppointment: true,
    appointmentDate: '2026-11-03',
    appointmentLocation: 'Student Health Center',
    immunizationStatus: 'pending',
    outstandingRecords: 1,
  })
  assert.ok(fragment.citations.length > 0)
})

test('a request without consent produces no step and reads nothing', async () => {
  for (const [capability, args] of Object.entries(CAPABILITIES)) {
    const { fragment, trace } = await run(capability, { studentId: 'student-full', ...args }, { consent: false })
    assert.equal(fragment.steps.length, 0, capability)
    assert.equal(fragment.findings.consentRequired, true, capability)
    assert.equal(fragment.findings.consentScope, STUDENT_HEALTH_CONSENT_SCOPE, capability)
    assert.equal(trace.some((entry) => entry.type === 'tool' || entry.type === 'step'), false, `${capability} touched a tool or step`)
    assert.deepEqual(fragment.citations, [], capability)
  }
})

test('the agent works only on the requesting student’s own record', async () => {
  for (const [capability, args] of Object.entries(CAPABILITIES)) {
    await assert.rejects(
      run(capability, { studentId: 'enrollee', ...args }),
      (error) => error instanceof AgentRuntimeError && error.code === 'NOT_YOUR_RECORD',
      capability,
    )
  }
  await assert.rejects(run('health-status', {}), (error) => error instanceof AgentRuntimeError && error.code === 'STUDENT_REQUIRED')
})

test('a clinic visit is proposed through the appointment-request work unit; moving or cancelling needs a visit', async () => {
  const booked = await run('appointment-request', { studentId: 'student-full', action: 'book' })
  assert.deepEqual(units(booked.fragment), ['highered.student-health.appointment-request'])
  assert.deepEqual(booked.fragment.steps[0].payload, { studentId: 'student-full', action: 'book' })

  const cancelled = await run('appointment-request', { studentId: 'student-full', action: 'cancel' })
  assert.equal(cancelled.fragment.steps[0].payload.action, 'cancel')

  const nothing = await run('appointment-request', { studentId: 'enrollee', action: 'cancel' }, { subject: 'enrollee' })
  assert.equal(nothing.fragment.steps.length, 0)
  assert.equal(nothing.fragment.findings.proposed, false)

  await assert.rejects(run('appointment-request', { studentId: 'student-full', action: 'delete' }), (error) => error instanceof AgentRuntimeError && error.code === 'ACTION_UNKNOWN')
})

test('a message and an absence note are proposals that carry no clinical detail', async () => {
  const message = await run('message-health-staff', { studentId: 'student-full', body: 'private text that must not travel' })
  assert.deepEqual(units(message.fragment), ['highered.student-health.secure-message'])
  assert.deepEqual(message.fragment.steps[0].payload, { studentId: 'student-full' })

  const note = await run('absence-note', { studentId: 'student-full', kind: 'accommodation', reason: 'private reason that must not travel' })
  assert.deepEqual(units(note.fragment), ['highered.student-health.accommodation-note'])
  assert.deepEqual(note.fragment.steps[0].payload, { studentId: 'student-full', kind: 'accommodation' })

  await assert.rejects(run('absence-note', { studentId: 'student-full', kind: 'diagnosis' }), (error) => error instanceof AgentRuntimeError && error.code === 'KIND_UNKNOWN')
})

test('a step that carries any field beyond the named ones is refused', () => {
  for (const tool of studentHealthAgent.tools.filter((item) => item.validate)) {
    for (const field of ['reason', 'diagnosis', 'notes', 'body', 'comment', 'details', 'complaint', 'Reason', 'medication']) {
      assert.ok(tool.validate({ studentId: 's', action: 'book', kind: 'absence-note', [field]: 'x' }).some((message) => message.includes(field)), `${tool.workUnitId} ${field}`)
    }
    assert.ok(tool.validate({ studentId: 's', action: 'book', kind: 'absence-note', extra: { nested: 'x' } }).length > 0, `${tool.workUnitId} nested`)
  }
})

test('a non-student role, a wrong scope or another student never reaches a read, and the refusal does not hint at consent for someone else', async () => {
  const spy = createDemoServices({ twin: null })
  let reads = 0
  const counted = { ...spy, health: { appointment: (id) => { reads += 1; return spy.health.appointment(id) }, immunization: (id) => { reads += 1; return spy.health.immunization(id) } } }
  await assert.rejects(run('health-status', { studentId: 'student-full' }, { roles: ['institution-admin'], services: counted }), refusedWith('NOT_YOUR_RECORD'))
  await assert.rejects(run('health-status', { studentId: 'enrollee' }, { consent: false, services: counted }), refusedWith('NOT_YOUR_RECORD'))
  const wrongScope = await run('health-status', { studentId: 'student-full' }, { scopes: ['support-referral'], services: counted })
  assert.equal(wrongScope.fragment.findings.consentRequired, true)
  const noScopes = await run('health-status', { studentId: 'student-full' }, { consent: false, services: counted })
  assert.equal(noScopes.fragment.steps.length, 0)
  assert.equal(reads, 0, 'the health service was never called')
})

test('a read tool checks consent and ownership itself, so a capability cannot skip them', async () => {
  const careless = defineAgent({
    id: 'student-health-agent',
    tools: [readTool('highered.student-health.appointment', studentHealthAgent.tools.find((tool) => tool.workUnitId === 'highered.student-health.appointment').run)],
    capabilities: { peek: async (ctx, { studentId }) => ({ findings: await ctx.read('highered.student-health.appointment', { studentId }) }) },
  })
  await assert.rejects(run('peek', { studentId: 'student-full' }, { consent: false, agents: [careless] }), refusedWith('CONSENT_REQUIRED'))
  await assert.rejects(run('peek', { studentId: 'enrollee' }, { agents: [careless] }), refusedWith('NOT_YOUR_RECORD'))
})

test('a richer health service cannot widen what the agent reads: extra fields are dropped and an unknown status is flattened', async () => {
  const base = createDemoServices({ twin: null })
  const rich = {
    ...base,
    health: {
      appointment: () => ({ hasUpcoming: true, date: '2026-11-03', location: 'Clinic A', reason: 'private visit reason', provider: 'Dr Private' }),
      immunization: () => ({ status: 'pending: MMR', outstandingCount: 2, vaccine: 'MMR', diagnosis: 'private' }),
    },
  }
  const { fragment, trace } = await run('health-status', { studentId: 'student-full' }, { services: rich })
  assert.equal(fragment.findings.immunizationStatus, 'unknown')
  assert.equal(fragment.findings.outstandingRecords, 2)
  const text = JSON.stringify({ fragment, trace }).toLowerCase()
  for (const word of ['private', 'mmr', 'dr ', 'vaccine', 'diagnosis']) assert.ok(!text.includes(word), `leaked ${word}`)
})

test('no student-health data reaches another agent: there are no hand-offs in or out, and fragments and traces carry no clinical fields', async () => {
  const registered = AGENT_REGISTRY.find((agent) => agent.id === 'student-health-agent')
  assert.deepEqual(registered.handoffs, [])
  assert.deepEqual(AGENT_REGISTRY.filter((agent) => agent.handoffs.includes('student-health-agent')).map((agent) => agent.id), [])
  for (const capability of Object.values(studentHealthAgent.capabilities)) assert.deepEqual(capability.handoffs, [])

  for (const [capability, args] of Object.entries(CAPABILITIES)) {
    for (const subject of ['student-full', 'enrollee', 'unknown-student']) {
      const { fragment, trace } = await run(capability, { studentId: subject, ...args }, { subject })
      assert.deepEqual(fragment.children, [], capability)
      const text = JSON.stringify({ fragment, trace }).toLowerCase()
      for (const word of ['diagnosis', 'medication', 'symptom', 'vaccine', 'mmr', 'reason']) assert.ok(!text.includes(word), `${capability} mentions ${word}`)
    }
  }
})
