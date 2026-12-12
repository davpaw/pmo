import test from 'node:test'
import assert from 'node:assert/strict'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { PROTECTED_WORKSPACES } from './access-scope.js'
import { WORKSPACE_ACCESS_BY_ROLE, scopesForRoles } from './auth.js'
import { createHarness } from './test-harness.js'

/**
 * Step 4.8.20: the policy reviewer, curriculum committee member and dean sit on review panels, so they hold the review-workspace
 * workspace. The author of a change, the curriculum lead and an administrator do not, and nobody gains the right to read another
 * person's evaluations: that stays with the two admissions roles named in PROTECTED_WORKSPACES.
 */
const REASON = 'Committee review of a docket I sit on'
const reviewReads = GW_MCP_WORK_UNIT_REGISTRY.filter((unit) => unit.effect === 'read' && unit.workspaceId === 'review-workspace')
const proposals = GW_MCP_WORK_UNIT_REGISTRY.filter((unit) => unit.effect === 'propose' && unit.workspaceId === 'review-workspace')
const harness = () => createHarness({ apiOptions: { readHandlers: Object.fromEntries(reviewReads.map((unit) => [unit.id, () => ({ found: true })])) } })
const read = (h, who, unit, subject = who) => h.call(who, 'GET', unit.api.path, { query: { subject, accessReason: REASON } })

const GRANTED = ['curriculum-committee', 'dean', 'policy-reviewer']
const NOT_GRANTED = ['policy-author', 'curriculum-lead', 'institution-admin', 'student', 'catalog-manager']

test('the three panel roles hold the review workspace and the others do not', () => {
  for (const role of GRANTED) {
    assert.ok(WORKSPACE_ACCESS_BY_ROLE[role].includes('review-workspace'), role)
    const scopes = scopesForRoles([role])
    assert.ok(scopes.includes('highered:workspace:review-workspace:read') && scopes.includes('highered:workspace:review-workspace:propose'), `${role} has review-workspace scopes`)
  }
  for (const role of NOT_GRANTED) assert.equal((WORKSPACE_ACCESS_BY_ROLE[role] ?? []).includes('review-workspace'), false, role)
})

test('a granted reviewer reads the review units for their own panel seat; the author, the lead and an administrator are refused', async () => {
  assert.ok(reviewReads.length >= 4, 'the review reads are registered')
  const h = harness()
  for (const unit of reviewReads) {
    for (const who of ['reviewer-1', 'dean-1']) assert.equal((await read(h, who, unit)).status, 200, `${who} ${unit.id}`)
    for (const who of ['author-1', 'curriculum-1', 'admin-1', 'student-1']) assert.equal((await read(h, who, unit)).status, 403, `${who} ${unit.id}`)
  }
})

test('a granted reviewer still cannot read another person\'s evaluations', async () => {
  assert.deepEqual([...PROTECTED_WORKSPACES['review-workspace']].sort(), ['admissions-director', 'admissions-reader'])
  const h = harness()
  for (const unit of reviewReads) for (const who of ['reviewer-1', 'dean-1']) assert.equal((await read(h, who, unit, 'student-1')).status, 403, `${who} ${unit.id}`)
})

test('the review proposals are filed by a granted reviewer and refused for an author', async () => {
  assert.ok(proposals.length >= 5)
  const h = harness()
  const unit = proposals.find((item) => item.name?.includes?.('vote') || item.id.endsWith('.vote')) ?? proposals[0]
  const body = { subject: 'reviewer-1', accessReason: REASON, goal: 'Cast my vote', payload: { caseId: 'case-1', vote: 'yes' } }
  const authored = await h.call('author-1', 'POST', unit.api.path, { body: { ...body, subject: 'author-1' } })
  assert.equal(authored.status, 403)
  const granted = await h.call('reviewer-1', 'POST', unit.api.path, { body })
  assert.notEqual(granted.status, 403, `a panel reviewer is not refused at the door: ${granted.status}`)
})
