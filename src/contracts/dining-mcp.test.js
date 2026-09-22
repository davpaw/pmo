import test from 'node:test'
import assert from 'node:assert/strict'
import { DINING_MCP_TOOLS, invokeDiningMcpTool } from './dining-mcp.js'
import { createDiningCatalogService } from '../services/dining-catalog-service.js'

test('dining MCP tools query the published catalog only after gateway authorization', () => {
  const service = createDiningCatalogService({ clock: () => Date.parse('2026-09-17T16:00:00Z') })
  const denied = invokeDiningMcpTool({ service, tool: 'highered.dining.find_service' })
  assert.equal(denied.authorization.code, 'AUTHENTICATION_REQUIRED')
  const allowed = invokeDiningMcpTool({ service, tool: 'highered.dining.get_menu', input: { location_id: 'oak-hall' }, session: { authenticated: true, subjectId: 'student-1', scopes: ['highered:workspace:food-plans:read'] } })
  assert.equal(allowed.result.status, 200)
  assert.equal(allowed.result.body.menus[0].location_id, 'oak-hall')
  assert.equal(DINING_MCP_TOOLS.length, 3)
})
