import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { GW_MCP_WORK_UNIT_REGISTRY } from './contracts/gw-mcp-work-units.js'
import { decideDemoProposal, getDemoAuditSummary, listDemoProposals, prepareDemoProposal, resetDemoProposals } from './demo-proposals.js'
import { renderModuleScreenMockups } from './module-screen-mockups.js'

const PLAN = 'highered.academics.academic-plan'
const READ = GW_MCP_WORK_UNIT_REGISTRY.find((unit) => unit.effect === 'read')
const escapeHtml = (value = '') => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const memoryStorage = () => {
  const map = new Map()
  return { getItem: (key) => (map.has(key) ? map.get(key) : null), setItem: (key, value) => map.set(key, String(value)) }
}

beforeEach(() => {
  globalThis.sessionStorage = memoryStorage()
  resetDemoProposals()
})

test('answers never create a proposal; changes create a real one awaiting approval', () => {
  assert.equal(prepareDemoProposal({ workUnitId: READ.id, question: 'What is my status?' }), null)
  const proposal = prepareDemoProposal({ workUnitId: PLAN, question: 'Switch me to computer science' })
  assert.equal(proposal.status, 'awaiting_approval')
  assert.equal(listDemoProposals('academics')[0].id, proposal.id)
  assert.ok(proposal.explanation.length > 0)
  assert.equal(listDemoProposals('finances').length, 0)
})

test('a reviewer must give a rationale; approval then execution runs through the real gate and is audited', async () => {
  const { id } = prepareDemoProposal({ workUnitId: PLAN, question: 'Switch me to computer science' })
  assert.equal((await decideDemoProposal({ id, action: 'approve', rationale: '' })).code, 'RATIONALE_REQUIRED')
  assert.equal((await decideDemoProposal({ id, action: 'execute' })).code, 'NOT_APPROVED')
  assert.deepEqual(await decideDemoProposal({ id, action: 'approve', rationale: 'Plan is sound.' }), { ok: true })
  assert.deepEqual(await decideDemoProposal({ id, action: 'execute' }), { ok: true })
  assert.equal(listDemoProposals('academics')[0].status, 'executed')
  const audit = getDemoAuditSummary(id)
  assert.ok(audit.entries >= 6)
  assert.equal(audit.chainValid, true)
})

test('the person a request is about cannot approve it', async () => {
  const { id } = prepareDemoProposal({ workUnitId: PLAN, question: 'Switch me to computer science' })
  const outcome = await decideDemoProposal({ id, action: 'approve', rationale: 'me', actor: { kind: 'person', id: 'demo-student', role: 'reviewer' } })
  assert.equal(outcome.code, 'SEPARATION_OF_DUTIES')
  assert.equal(listDemoProposals('academics')[0].status, 'awaiting_approval')
})

test('proposals survive a reload within the session', () => {
  const { id } = prepareDemoProposal({ workUnitId: PLAN, question: 'Switch me to computer science' })
  resetDemoProposals()
  assert.equal(listDemoProposals('academics')[0].id, id)
})

test('the review screen renders real proposals with escaped content and decision controls', () => {
  const { id } = prepareDemoProposal({ workUnitId: PLAN, question: '<script>alert(1)</script>' })
  globalThis.sessionStorage.setItem('highered-workspace-studio-v2', JSON.stringify({ academics: { screen: 'record', selectedWorkUnitId: PLAN } }))
  const html = renderModuleScreenMockups({ item: { id: 'academics', label: 'Academics', children: [], objects: [] }, user: { roles: [] }, escapeHtml })
  assert.match(html, /Review before execution/)
  assert.match(html, new RegExp(`data-proposal-form="${id}"`))
  assert.match(html, /value="approve"/)
  assert.doesNotMatch(html, /<script>/)
})
