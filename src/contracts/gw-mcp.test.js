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
