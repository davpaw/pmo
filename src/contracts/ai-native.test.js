import test from 'node:test'
import assert from 'node:assert/strict'
import { createIntent, validateIntent } from './intent.js'
import { createPolicy, validatePolicy } from './policy.js'
import { createEvent, validateEvent } from './event.js'
import { canTransitionProposal, createProposal, validateProposal } from './proposal.js'
import {
  AGENT_REGISTRY,
  getAgent,
  getAgentForWorkUnit,
  getDefaultAutonomy,
  validateAgentRegistry,
} from './agent.js'
import { GW_MCP_WORK_UNIT_REGISTRY } from './gw-mcp-work-units.js'

const csIntent = () => createIntent({
  subject: { id: 'stu-1', roles: ['full-time-student'] },
  utterance: 'I want to switch to computer science and still graduate by spring 2029.',
  goal: 'change_program',
  constraints: [{ kind: 'deadline', key: 'graduation_term', value: '2029-spring', hard: true }],
  targetEntities: [{ type: 'student', id: 'stu-1' }, { type: 'program', id: 'computer-science' }],
})

test('intents validate and reject unknown channels or missing goals', () => {
  assert.deepEqual(validateIntent(csIntent()), [])
  const bad = { ...csIntent(), channel: 'fax', goal: '' }
  const errors = validateIntent(bad)
  assert.ok(errors.some((e) => e.includes('channel')))
  assert.ok(errors.some((e) => e.includes('goal')))
})

test('policies require explanations and the fields their effect depends on', () => {
  const approval = createPolicy({
    id: 'spend-over-50k', kind: 'approval_threshold', effectiveFrom: '2026-10-01', effect: 'require_approval', approverRole: 'controller',
    conditions: [{ source: { path: 'action.amount' }, operator: 'gte', value: 50000 }],
    explanation: 'Purchases of $50,000 or more need controller approval.',
  })
  assert.deepEqual(validatePolicy(approval), [])
  assert.ok(validatePolicy({ ...approval, approverRole: null }).some((e) => e.includes('approverRole')))
  assert.ok(validatePolicy({ ...approval, explanation: '' }).some((e) => e.includes('explanation')))
  assert.ok(validatePolicy({ ...approval, conditions: [{ source: { path: 'x' }, operator: 'in', value: 3 }] }).some((e) => e.includes('value')))

  const recommendOnly = createPolicy({
    id: 'ai-recommend-grade-change', kind: 'autonomy', effectiveFrom: '2026-10-01', effect: 'recommend_only',
    appliesTo: { workUnitIds: ['highered.records.record-correction'] },
    explanation: 'AI may recommend a grade correction but may not execute it.',
  })
  assert.deepEqual(validatePolicy(recommendOnly), [])
})

test('events are immutable, dotted, and need an actor id unless system', () => {
  const event = createEvent({
    type: 'proposal.approved', entityRefs: [{ type: 'student', id: 'stu-1' }], actor: { kind: 'person', id: 'adv-1' },
    causedBy: { proposalId: 'p-1' }, payload: { note: 'ok' },
  })
  assert.deepEqual(validateEvent(event), [])
  assert.throws(() => { event.payload.note = 'changed' }, TypeError)
  assert.ok(validateEvent({ ...event, type: 'Approved' }).length > 0)
  assert.ok(validateEvent({ ...event, actor: { kind: 'agent', id: '' } }).some((e) => e.includes('actor.id')))
})

test('proposals reference registered, non-read work units owned by the proposing agent', () => {
  const agent = getAgent('advising-agent')
  const good = createProposal({
    intentId: csIntent().id, agentId: agent.id, rationale: 'Plan satisfies CS requirements by spring 2029.',
    steps: [{ workUnitId: 'highered.academics.academic-plan', payload: { programId: 'computer-science' } }],
  })
  assert.deepEqual(validateProposal(good, { agent }), [])

  const unregistered = { ...good, steps: [{ workUnitId: 'highered.nope.nothing' }] }
  assert.ok(validateProposal(unregistered).some((e) => e.includes('unregistered')))

  const readOnly = { ...good, steps: [{ workUnitId: 'highered.academics.degree-progress' }] }
  assert.ok(validateProposal(readOnly).some((e) => e.includes('read-only')))

  const foreign = { ...good, steps: [{ workUnitId: 'highered.finances.payment' }] }
  assert.ok(validateProposal(foreign, { agent }).some((e) => e.includes('does not own')))
})

test('proposal lifecycle forbids skipping approval to execution from draft and leaves terminal states closed', () => {
  assert.equal(canTransitionProposal('drafted', 'executed'), false)
  assert.equal(canTransitionProposal('awaiting_approval', 'approved'), true)
  assert.equal(canTransitionProposal('approved', 'executed'), true)
  assert.equal(canTransitionProposal('rejected', 'approved'), false)
})

test('every module and work unit has exactly one owning agent, and agents never execute directly', () => {
  assert.deepEqual(validateAgentRegistry(), [])
  for (const unit of GW_MCP_WORK_UNIT_REGISTRY) assert.ok(getAgentForWorkUnit(unit.id), unit.id)
  assert.ok(AGENT_REGISTRY.every((agent) => agent.canExecute === false))
})

test('registry validation catches duplicate ownership and unowned modules', () => {
  const duplicated = [
    { ...AGENT_REGISTRY[0], ownsModules: ['admissions'] },
    { ...AGENT_REGISTRY[1], ownsModules: ['admissions'] },
  ]
  const errors = validateAgentRegistry({ agents: duplicated })
  assert.ok(errors.some((e) => e.includes('owned by both')))
  assert.ok(errors.some((e) => e.includes('has no owning agent')))
})

test('default autonomy keeps AI recommend-only for proposals and read-only for answers', () => {
  assert.equal(getDefaultAutonomy('highered.academics.degree-progress'), 'autonomous')
  assert.equal(getDefaultAutonomy('highered.academics.academic-plan'), 'recommend_only')
  assert.equal(getDefaultAutonomy('highered.unknown'), null)
})

test('policies carry authority, objective, and dependencies, and stay valid without them', () => {
  const base = { id: 'p.auth', kind: 'consent', effect: 'require_consent', consentScope: 's', effectiveFrom: '2026-01-01', explanation: 'Needs consent.' }
  const made = createPolicy(base)
  assert.equal(made.authority, 'institution')
  assert.deepEqual(made.dependsOn, [])
  assert.deepEqual(validatePolicy(made), [])
  const { authority, objective, dependsOn, ...legacy } = made
  assert.deepEqual(validatePolicy(legacy), [])
  assert.ok(validatePolicy({ ...made, authority: 'sovereign' }).some((e) => e.includes('authority')))
  assert.ok(validatePolicy({ ...made, dependsOn: [{ type: 'mystery', id: 'x' }] }).some((e) => e.includes('dependsOn')))
  assert.deepEqual(validatePolicy(createPolicy({ ...base, authority: 'statute', objective: 'FERPA', dependsOn: [{ type: 'policy', id: 'p.other' }] })), [])
})
