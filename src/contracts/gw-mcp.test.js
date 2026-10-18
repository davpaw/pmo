import test from 'node:test'
import assert from 'node:assert/strict'
import { buildGatewayMcpEnvelope, GW_MCP_TOOLS, INTERFACE_CHANNELS, WORKSPACE_SERVICE_IDS } from './gw-mcp.js'

const reader = {
  authenticated: true,
  subjectId: 'student-1',
  roles: ['student-full'],
  scopes: ['highered:workspace:registration:read'],
}

test('GW MCP bridge supports all published workspace services and interface channels', () => {
  assert.ok(WORKSPACE_SERVICE_IDS.includes('registration'))
  assert.ok(WORKSPACE_SERVICE_IDS.includes('student-health'))
  assert.ok(INTERFACE_CHANNELS.includes('voice'))
  assert.equal(GW_MCP_TOOLS.find((tool) => tool.effect === 'write').name, 'highered.workspace.execute_action')
})

test('authorization happens before a conversational MCP tool call is built', () => {
  const denied = buildGatewayMcpEnvelope({ workspaceId: 'registration', channel: 'voice', question: 'Show my schedule' })
  assert.equal(denied.authorization.code, 'AUTHENTICATION_REQUIRED')
  assert.equal(denied.mcp, null)

  const allowed = buildGatewayMcpEnvelope({ session: reader, workspaceId: 'registration', channel: 'voice', question: 'Show my schedule' })
  assert.equal(allowed.authorization.allowed, true)
  assert.equal(allowed.mcp.tool, 'highered.workspace.answer')
  assert.equal(allowed.mcp.input.question, 'Show my schedule')
})

test('record changes require both write scope and step-up verification', () => {
  const proposal = buildGatewayMcpEnvelope({ session: reader, workspaceId: 'registration', channel: 'web', mode: 'propose_action' })
  assert.equal(proposal.authorization.code, 'AUTHORIZATION_DENIED')

  const deniedWrite = buildGatewayMcpEnvelope({
    session: { ...reader, scopes: ['highered:workspace:registration:write'] },
    workspaceId: 'registration', channel: 'web', mode: 'execute_action',
  })
  assert.equal(deniedWrite.authorization.code, 'STEP_UP_REQUIRED')
})

test('a supplied policy decision gates proposing and executing', () => {
  const writer = { ...reader, scopes: ['highered:*'], stepUpVerified: true }
  const grant = { status: 'approved', expiresAt: '2999-01-01T00:00:00Z', workspaceIds: ['registration'], decision: { outcome: 'require_approval', executable: true } }
  const call = (mode, policyDecision) => buildGatewayMcpEnvelope({ session: writer, workspaceId: 'registration', channel: 'web', mode, policyDecision, approvedProposal: grant }).authorization

  assert.equal(call('propose_action', { outcome: 'deny', denials: [{ reason: 'Frozen.' }] }).code, 'POLICY_DENIED')
  assert.equal(call('propose_action', { outcome: 'require_consent' }).code, 'CONSENT_REQUIRED')
  assert.equal(call('propose_action', { outcome: 'recommend_only' }).allowed, true)

  assert.equal(call('execute_action', { outcome: 'recommend_only' }).code, 'POLICY_RECOMMEND_ONLY')
  assert.equal(call('execute_action', { outcome: 'require_approval', executable: false }).code, 'APPROVAL_REQUIRED')
  assert.equal(call('execute_action', { outcome: 'require_approval', executable: true }).allowed, true)
  assert.equal(call('execute_action', { outcome: 'allow', executable: true }).policyEvaluated, true)
  // with no separate decision, the one embedded in the approved proposal applies
  assert.equal(call('execute_action', null).policyEvaluated, true)
})

test('execute_action requires a current, in-scope, approved proposal grant', () => {
  const writer = { ...reader, scopes: ['highered:*'], stepUpVerified: true }
  const good = { status: 'approved', expiresAt: '2999-01-01T00:00:00Z', workspaceIds: ['registration'], decision: { outcome: 'require_approval', executable: true } }
  const run = (approvedProposal, workspaceId = 'registration') => buildGatewayMcpEnvelope({ session: writer, workspaceId, channel: 'web', mode: 'execute_action', approvedProposal })

  assert.equal(run(undefined).authorization.code, 'PROPOSAL_REQUIRED')
  assert.equal(run({ ...good, status: 'awaiting_approval' }).authorization.code, 'PROPOSAL_NOT_APPROVED')
  assert.equal(run({ ...good, expiresAt: '2000-01-01T00:00:00Z' }).authorization.code, 'PROPOSAL_EXPIRED')
  assert.equal(run({ ...good, expiresAt: undefined }).authorization.code, 'PROPOSAL_EXPIRED')
  assert.equal(run(good, 'finances').authorization.code, 'PROPOSAL_SCOPE_MISMATCH')
  assert.equal(run({ ...good, decision: undefined }).authorization.code, 'PROPOSAL_NOT_APPROVED')
  assert.equal(run({ ...good, decision: { outcome: 'require_approval', executable: false } }).authorization.code, 'APPROVAL_REQUIRED')
  const allowed = run(good)
  assert.equal(allowed.authorization.allowed, true)
  assert.equal(allowed.mcp.tool, 'highered.workspace.execute_action')
  // proposing and answering never need a grant
  assert.equal(buildGatewayMcpEnvelope({ session: writer, workspaceId: 'registration', mode: 'propose_action' }).authorization.allowed, true)
})
