import assert from 'node:assert/strict'
import test from 'node:test'
import { createAuditLog, createMemoryStorage } from '@highered/demo-state'
import { ProposalError, createProposalService } from '@highered/proposals'
import { AGENT_REGISTRY } from '../../../src/contracts/agent.js'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { createIntent } from '../../../src/contracts/intent.js'
import {
  AgentRuntimeError, COMPLIANCE_AGENT_POLICIES, DEMO_AGENTS, complianceAgent, createAgentRuntime, createDemoServices, defineAgent,
  prepareProposal, readTool, validateAgentDefinitions,
} from './index.js'

const NOW = '2026-10-21T12:00:00.000Z'
const staff = { subject: 'staff-1', roles: ['staff'] }
const auditor = { subject: 'aud-1', roles: ['auditor'] }
const officer = { kind: 'person', id: 'co-1', role: 'compliance-officer', roles: ['compliance-officer'] }
const administrator = { kind: 'person', id: 'admin-1', role: 'institution-admin', roles: ['institution-admin'] }

const intentFor = ({ subject, roles }) => createIntent({ subject: { id: subject, roles }, goal: 'Compliance request', targetEntities: [] })
const run = (capability, args, { who = staff, services = createDemoServices({ twin: null }), agents = DEMO_AGENTS } = {}) => createAgentRuntime({ agents, services }).run({
  intent: intentFor(who), agentId: 'compliance-agent', capability, args,
})
const refusedWith = (code) => (error) => error instanceof AgentRuntimeError && error.code === code
const units = (fragment) => fragment.steps.map((step) => step.workUnitId)
const policyIds = (fragment) => fragment.citations.filter((item) => item.kind === 'policy').map((item) => item.ref)

const disclosure = { studentId: 'staff-1', recipient: 'State Scholarship Agency', purpose: 'Verify enrollment for an award', records: ['enrollment'], basis: 'student-consent', consentScope: 'disclosure:scholarship' }
const CAPABILITIES = {
  'policy-answer': { who: staff, args: { q: 'consent' } },
  'obligation-review': { who: staff, args: {} },
  'consent-change': { who: staff, args: { action: 'grant', scopes: ['ai-context:schedule'] } },
  'disclosure-request': { who: staff, args: disclosure },
  'report-concern': { who: staff, args: { category: 'privacy', severity: 'low', summary: 'A printout was left in a shared room.' } },
  'retention-hold': { who: staff, args: { action: 'place', recordClass: 'transcript', studentId: 'staff-1', reason: 'litigation' } },
  'evidence-package': { who: auditor, args: { kind: 'accreditation-review', range: { from: '2026-10-01', to: '2026-10-31' } } },
}

const prepare = async (capability, args, who) => {
  const proposals = createProposalService({ policies: COMPLIANCE_AGENT_POLICIES, audit: createAuditLog({ storage: createMemoryStorage() }), now: () => NOW })
  const { fragment } = await run(capability, args, { who })
  const { proposal } = prepareProposal({ proposals, intent: intentFor(who), fragment })
  return { proposals, proposal, fragment }
}

test('the compliance agent is defined, bound only to compliance work units, and completes the registry', () => {
  assert.deepEqual(validateAgentDefinitions(DEMO_AGENTS), [])
  assert.equal(DEMO_AGENTS.length, 13)
  assert.deepEqual(DEMO_AGENTS.map((definition) => definition.id).sort(), AGENT_REGISTRY.map((agent) => agent.id).sort())

  const owned = GW_MCP_WORK_UNIT_REGISTRY.filter((unit) => unit.moduleId === 'compliance').map((unit) => unit.id).sort()
  assert.deepEqual(complianceAgent.tools.map((tool) => tool.workUnitId).sort(), owned)
  assert.deepEqual(complianceAgent.tools.filter((tool) => typeof tool.run === 'function').map((tool) => tool.workUnitId).sort(), [
    'highered.compliance.obligation', 'highered.compliance.policy',
  ])
})

test('every output cites the policy ids it relied on, and says whether it proposes anything', async () => {
  for (const [capability, { who, args }] of Object.entries(CAPABILITIES)) {
    const { fragment } = await run(capability, args, { who })
    assert.ok(policyIds(fragment).length > 0, `${capability} cites no policy`)
    assert.ok(policyIds(fragment).includes('demo.compliance.ai-may-prepare'), `${capability} does not cite that AI may only prepare`)
    assert.deepEqual([...fragment.findings.policyIds].sort(), policyIds(fragment).sort(), `${capability} findings and citations disagree`)
    assert.equal(typeof fragment.findings.proposed, 'boolean', capability)
    assert.equal(fragment.steps.length > 0, fragment.findings.proposed, `${capability}: proposed does not match its steps`)
    assert.ok(fragment.rationale.length > 0, capability)
  }
})

test('policy-answer explains matching policies, and says when none matches without claiming none exists', async () => {
  const { fragment } = await run('policy-answer', { q: 'disclosure' })
  assert.equal(fragment.findings.found, true)
  assert.ok(fragment.findings.matched.includes('demo.compliance.disclosure-basis'))
  assert.equal(fragment.steps.length, 0)

  const none = (await run('policy-answer', { q: 'parking permits' })).fragment
  assert.equal(none.findings.found, false)
  assert.match(none.rationale, /not a finding that none exists/)
  assert.ok(policyIds(none).length > 0, 'even an empty answer cites what governs it')
})

test('obligation-review shows a person their own obligations, and totals only to oversight roles', async () => {
  const mine = (await run('obligation-review', {})).fragment
  assert.equal(mine.findings.assigned, 2)
  assert.deepEqual(mine.findings.outstandingIds, ['OB-1'])
  assert.equal((await run('obligation-review', {}, { who: { subject: 'nobody', roles: ['staff'] } })).fragment.findings.assigned, 0)
  // the subject comes from the intent: nothing in the request can name another person
  assert.equal((await run('obligation-review', { personId: 'staff-1', subject: 'staff-1' }, { who: { subject: 'nobody', roles: ['staff'] } })).fragment.findings.assigned, 0)

  await assert.rejects(run('obligation-review', { view: 'completion' }), refusedWith('ROLE_REQUIRED'))
  await assert.rejects(run('obligation-review', { view: 'everyone' }), refusedWith('VIEW_UNKNOWN'))
  const totals = (await run('obligation-review', { view: 'completion' }, { who: auditor })).fragment
  assert.equal(totals.findings.outstanding, 16)
  assert.doesNotMatch(JSON.stringify(totals), /staff-1/)
})

test('a consent change is a proposal for the requester\'s own consent; a disclosure goes through its own capability', async () => {
  const { fragment } = await run('consent-change', { action: 'withdraw', scopes: ['disclosure:scholarship'] })
  assert.deepEqual(units(fragment), ['highered.compliance.consent'])
  assert.deepEqual(fragment.steps[0].payload, { action: 'withdraw', scopes: ['disclosure:scholarship'] })
  assert.deepEqual(fragment.findings.approvers, ['compliance-officer'])

  await assert.rejects(run('consent-change', { action: 'disclose', scopes: ['x'] }), refusedWith('ACTION_UNKNOWN'))
  await assert.rejects(run('consent-change', { action: 'grant', scopes: [] }), refusedWith('STEP_PAYLOAD_INVALID'))
  await assert.rejects(run('consent-change', { action: 'grant', scopes: ['Not A Scope'] }), refusedWith('STEP_PAYLOAD_INVALID'))
})

test('a disclosure request carries only what the log needs, and is about the requester\'s own record', async () => {
  const { fragment } = await run('disclosure-request', { ...disclosure, ssn: '000-00-0000', body: 'private text' })
  assert.deepEqual(Object.keys(fragment.steps[0].payload).sort(), ['action', 'basis', 'consentScope', 'purpose', 'records', 'recipient', 'studentId'].sort(),
    'fields beyond the named ones never reach the step')

  await assert.rejects(run('disclosure-request', { ...disclosure, studentId: 'someone-else' }), refusedWith('SUBJECT_MISMATCH'))
  await assert.rejects(run('disclosure-request', { ...disclosure, studentId: undefined }), refusedWith('STUDENT_REQUIRED'))
  for (const bad of [{ basis: 'because' }, { recipient: '' }, { purpose: ' ' }, { records: [] }, { records: ['Transcript!'] }, { consentScope: undefined }]) {
    await assert.rejects(run('disclosure-request', { ...disclosure, ...bad }), refusedWith('STEP_PAYLOAD_INVALID'), JSON.stringify(bad))
  }
})

test('a concern keeps its text in the step and out of the findings, rationale, citations and trace', async () => {
  const summary = 'Jordan Lee saw another student\'s transcript on a shared screen.'
  const { fragment, trace } = await run('report-concern', { category: 'privacy', severity: 'medium', summary, studentIds: ['stu-9'] })
  assert.equal(fragment.steps[0].payload.summary, summary)
  assert.equal(fragment.steps[0].payload.action, 'report')
  const elsewhere = JSON.stringify({ findings: fragment.findings, rationale: fragment.rationale, citations: fragment.citations, trace })
  assert.doesNotMatch(elsewhere, /Jordan|transcript|shared screen/i)

  await assert.rejects(run('report-concern', { category: 'gossip', severity: 'low', summary: 'x' }), refusedWith('STEP_PAYLOAD_INVALID'))
  await assert.rejects(run('report-concern', { category: 'privacy', severity: 'low', summary: ' ' }), refusedWith('STEP_PAYLOAD_INVALID'))
})

test('a retention hold is placed or released by proposal, never by the agent', async () => {
  const placed = (await run('retention-hold', { action: 'place', recordClass: 'transcript', studentId: 'staff-1', reason: 'litigation' })).fragment
  assert.deepEqual(placed.steps[0].payload, { action: 'place_hold', recordClass: 'transcript', studentId: 'staff-1', reason: 'litigation' })
  const released = (await run('retention-hold', { action: 'release', holdId: 'hold-00001' })).fragment
  assert.deepEqual(released.steps[0].payload, { action: 'release_hold', holdId: 'hold-00001' })

  await assert.rejects(run('retention-hold', { action: 'delete' }), refusedWith('ACTION_UNKNOWN'))
  await assert.rejects(run('retention-hold', { action: 'place', reason: 'audit' }), refusedWith('STEP_PAYLOAD_INVALID'))
  await assert.rejects(run('retention-hold', { action: 'place', recordClass: 'transcript', reason: 'whim' }), refusedWith('STEP_PAYLOAD_INVALID'))
  await assert.rejects(run('retention-hold', { action: 'place', recordClass: 'transcript', studentId: 'other', reason: 'audit' }), refusedWith('SUBJECT_MISMATCH'))
  await assert.rejects(run('retention-hold', { action: 'release' }), refusedWith('STEP_PAYLOAD_INVALID'))
})

test('an evidence package is for oversight roles, and carries counts and a range, nothing personal', async () => {
  await assert.rejects(run('evidence-package', CAPABILITIES['evidence-package'].args), refusedWith('ROLE_REQUIRED'))
  const { fragment } = await run('evidence-package', CAPABILITIES['evidence-package'].args, { who: auditor })
  assert.deepEqual(units(fragment), ['highered.compliance.evidence-export'])
  assert.deepEqual(fragment.steps[0].payload, { kind: 'accreditation-review', range: { from: '2026-10-01', to: '2026-10-31' } })
  assert.equal(fragment.findings.outstanding, 16)
  assert.doesNotMatch(JSON.stringify(fragment), /staff-1/)
  await assert.rejects(run('evidence-package', { kind: 'x' }, { who: auditor }), refusedWith('STEP_PAYLOAD_INVALID'))
})

test('a step that carries any field beyond the named ones is refused', () => {
  for (const tool of complianceAgent.tools.filter((item) => item.validate)) {
    for (const field of ['ssn', 'diagnosis', 'notes', 'email', 'name']) {
      const problems = tool.validate({
        action: tool.workUnitId.endsWith('incident') ? 'report' : 'grant', scopes: ['a:b'], category: 'privacy', severity: 'low', summary: 's', kind: 'k', range: { from: 'a', to: 'b' }, [field]: 'x',
      })
      assert.ok(problems.some((message) => message.includes(field)), `${tool.workUnitId} ${field}`)
    }
  }
})

test('policy asks a compliance officer to approve a consent change, and nothing runs before then', async () => {
  const { proposals, proposal } = await prepare('consent-change', { action: 'grant', scopes: ['ai-context:schedule'] }, staff)
  assert.equal(proposal.status, 'awaiting_approval')
  assert.equal(proposal.decision.outcome, 'require_approval')
  assert.equal(proposal.decision.executable, false)
  assert.deepEqual(proposal.approvalTasks.map((task) => task.role), ['compliance-officer'])
  assert.ok(proposal.citations.some((item) => item.kind === 'policy' && item.ref === 'demo.compliance.consent-approval'))

  let executed = 0
  const executor = () => { executed += 1 }
  const session = { authenticated: true, subjectId: officer.id, roles: officer.roles, scopes: ['highered:*'], stepUpVerified: true }
  await assert.rejects(proposals.execute(proposal.id, { actor: officer, session, executor }), (error) => error instanceof ProposalError && error.code === 'NOT_APPROVED')
  assert.equal(executed, 0)

  assert.throws(() => proposals.approve(proposal.id, { actor: administrator, rationale: 'Looks fine.' }), (error) => error instanceof ProposalError && error.code === 'APPROVER_ROLE_MISMATCH')
  const approved = proposals.approve(proposal.id, { actor: officer, rationale: 'The request is the person\'s own.' })
  assert.equal(approved.status, 'approved')
  assert.equal(approved.decision.executable, true)
})

test('the person a request is about cannot approve it', async () => {
  const { proposals, proposal } = await prepare('report-concern', { category: 'privacy', severity: 'low', summary: 'A printout was left in a shared room.' }, staff)
  assert.deepEqual(proposal.approvalTasks.map((task) => task.role), ['compliance-officer'])
  const self = { kind: 'person', id: 'staff-1', role: 'compliance-officer', roles: ['compliance-officer'] }
  assert.throws(() => proposals.approve(proposal.id, { actor: self, rationale: 'Yes.' }), (error) => error instanceof ProposalError && error.code === 'SEPARATION_OF_DUTIES')
})

test('policy denies a disclosure with no stated basis before anyone is asked to approve it', async () => {
  const { proposal, fragment } = await prepare('disclosure-request', { ...disclosure, basis: 'other', consentScope: undefined }, staff)
  assert.equal(fragment.steps.length, 1, 'the agent prepares what was asked; policy decides')
  assert.equal(proposal.status, 'rejected')
  assert.equal(proposal.decision.outcome, 'deny')
  assert.deepEqual(proposal.decision.denials.map((denial) => denial.policyId), ['demo.compliance.disclosure-basis'])
  assert.equal(proposal.approvalTasks.length, 0)
})

test('an evidence export goes to an administrator, and a hold to a compliance officer', async () => {
  const exported = await prepare('evidence-package', CAPABILITIES['evidence-package'].args, auditor)
  assert.deepEqual(exported.proposal.approvalTasks.map((task) => task.role), ['institution-admin'])
  const held = await prepare('retention-hold', CAPABILITIES['retention-hold'].args, staff)
  assert.deepEqual(held.proposal.approvalTasks.map((task) => task.role), ['compliance-officer'])
  assert.equal(held.proposal.status, 'awaiting_approval')
})

test('a read tool checks the role itself, so a capability cannot skip it', async () => {
  const careless = defineAgent({
    id: 'compliance-agent',
    tools: [readTool('highered.compliance.obligation', complianceAgent.tools.find((tool) => tool.workUnitId === 'highered.compliance.obligation').run)],
    capabilities: { peek: async (ctx) => ({ findings: await ctx.read('highered.compliance.obligation', { view: 'completion' }) }) },
  })
  await assert.rejects(run('peek', {}, { agents: [careless] }), refusedWith('ROLE_REQUIRED'))
})

test('a richer compliance service cannot widen what the agent reads: extra fields are dropped', async () => {
  const base = createDemoServices({ twin: null })
  const rich = {
    ...base,
    compliance: {
      policies: (query) => base.compliance.policies(query).map((item) => ({ ...item, internalNote: 'private reviewer comment' })),
      obligations: (id) => base.compliance.obligations(id).map((row) => ({ ...row, supervisor: 'Pat Private' })),
      completion: () => base.compliance.completion().map((row) => ({ ...row, staffIds: ['staff-1'], laggards: 'Pat Private' })),
    },
  }
  for (const [capability, { who, args }] of Object.entries(CAPABILITIES)) {
    const { fragment, trace } = await run(capability, args, { who, services: rich })
    const text = JSON.stringify({ fragment, trace })
    assert.doesNotMatch(text, /private reviewer comment|Pat Private/, capability)
  }
  const totals = (await run('obligation-review', { view: 'completion' }, { who: auditor, services: rich })).fragment
  assert.doesNotMatch(JSON.stringify(totals), /staff-1/)
})

test('the compliance agent has no hand-offs in or out', () => {
  const registered = AGENT_REGISTRY.find((agent) => agent.id === 'compliance-agent')
  assert.deepEqual(registered.handoffs, [])
  assert.deepEqual(AGENT_REGISTRY.filter((agent) => agent.handoffs.includes('compliance-agent')).map((agent) => agent.id), [])
  assert.equal(registered.canExecute, false)
})
