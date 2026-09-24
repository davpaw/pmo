import test from 'node:test'
import assert from 'node:assert/strict'
import {
  GW_MCP_DOMAIN_MODULES,
  GW_MCP_DOMAIN_PACKAGE_NAMES,
  GW_MCP_EXCLUDED_PACKAGES,
  GW_MCP_WORK_UNIT_REGISTRY,
  validateGatewayMcpWorkUnits,
} from './gw-mcp-work-units.js'
import { GW_MCP_SERVICE_REGISTRY } from './gw-mcp.js'

test('every domain module has governed, API-mapped work units and every workspace package is classified', () => {
  const packageNames = [...GW_MCP_DOMAIN_PACKAGE_NAMES, ...GW_MCP_EXCLUDED_PACKAGES.map((entry) => entry.packageName)]
  assert.deepEqual(validateGatewayMcpWorkUnits({ packageNames }), [])
  assert.equal(new Set(GW_MCP_WORK_UNIT_REGISTRY.map((unit) => unit.moduleId)).size, GW_MCP_DOMAIN_MODULES.length)
  assert.ok(GW_MCP_WORK_UNIT_REGISTRY.every((unit) => GW_MCP_SERVICE_REGISTRY.some((service) => service.id === unit.id && service.path === unit.api.path)))
})

test('Dorms captures resident work including RA, laundry, visitors, maintenance, and package storage', () => {
  const ids = new Set(GW_MCP_WORK_UNIT_REGISTRY.filter((unit) => unit.moduleId === 'dorms').map((unit) => unit.id))
  for (const id of ['available-rooms', 'resident-assistant', 'ra-message', 'laundry-reservation', 'visitor-registration', 'maintenance-request', 'package-status']) {
    assert.ok(ids.has(`highered.housing.${id}`))
  }
})
