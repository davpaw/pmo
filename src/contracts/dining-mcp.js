/** Dining's catalog-only MCP tool definitions and adapter. */

import { authorizeGatewayMcpRequest } from './gw-mcp.js'

export const DINING_MCP_TOOLS = Object.freeze([
  { name: 'highered.dining.find_service', effect: 'read', purpose: 'Find published dining locations by campus and current catalog status.', input: ['campus_id?'] },
  { name: 'highered.dining.get_menu', effect: 'read', purpose: 'Retrieve a published dated menu by location and service date.', input: ['location_id', 'service_date?'] },
  { name: 'highered.dining.get_import_exceptions', effect: 'read-operations', purpose: 'Retrieve non-published dining import exceptions for authorized operators.', input: [] },
])

const knownTool = (name) => DINING_MCP_TOOLS.find((tool) => tool.name === name)

export const invokeDiningMcpTool = ({ service, session = {}, channel = 'web', tool = '', input = {} } = {}) => {
  const definition = knownTool(tool)
  if (!definition) return { authorization: { allowed: false, code: 'TOOL_UNKNOWN', reason: 'No dining MCP tool matches this name.' }, result: null }
  const mode = definition.effect === 'read-operations' ? 'execute_action' : 'answer'
  const authorization = authorizeGatewayMcpRequest({ session, workspaceId: 'food-plans', channel, mode, question: `Dining MCP tool: ${tool}` })
  if (!authorization.allowed) return { authorization, result: null }
  if (!service) return { authorization, result: { status: 500, body: { code: 'DINING_SERVICE_UNAVAILABLE' } } }
  const context = { authenticated: session.authenticated === true, subjectId: session.subjectId || '', scopes: session.scopes || [], stepUpVerified: session.stepUpVerified === true }
  const result = tool === 'highered.dining.find_service'
    ? service.listLocations({ freshness: true }, context)
    : tool === 'highered.dining.get_menu'
      ? service.listMenus({ location_id: String(input.location_id || ''), service_date: String(input.service_date || '') }, context)
      : service.listImportExceptions(context)
  return { authorization, result, citation: { service: 'Dining Catalog API', path: tool === 'highered.dining.get_menu' ? '/v1/dining/menus' : tool === 'highered.dining.get_import_exceptions' ? '/v1/dining/import-exceptions' : '/v1/dining/locations' } }
}
