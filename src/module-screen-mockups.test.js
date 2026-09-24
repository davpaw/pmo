import test from 'node:test'
import assert from 'node:assert/strict'

import { projectTree } from './portal-data.js'
import { getModuleScreenDefinitions, getWorkspaceUiDefinition, renderModuleScreenMockups, WORKSPACE_UI_DEFINITIONS } from './module-screen-mockups.js'
import { GW_MCP_DOMAIN_MODULES, GW_MCP_WORK_UNIT_REGISTRY } from './contracts/gw-mcp-work-units.js'

const allModules = projectTree.flatMap((section) => section.items)
const escapeHtml = (value = '') => String(value)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;')

test('every GW-MCP module has an AI, work, setup, and API-review UI definition', () => {
  assert.equal(WORKSPACE_UI_DEFINITIONS.length, GW_MCP_DOMAIN_MODULES.length)
  for (const module of GW_MCP_DOMAIN_MODULES) {
    const definition = getWorkspaceUiDefinition(module.id)
    assert.deepEqual(definition.screens.map((screen) => screen.id), ['ask', 'work', 'setup', 'record'])
    assert.deepEqual(definition.workUnitIds.slice().sort(), GW_MCP_WORK_UNIT_REGISTRY.filter((unit) => unit.moduleId === module.id).map((unit) => unit.id).sort())
  }
  for (const item of allModules) assert.deepEqual(getModuleScreenDefinitions(item).map((screen) => screen.id), ['ask', 'work', 'setup', 'record'])
})

test('module mockups render registry-backed metadata through the supplied HTML escaper', () => {
  const item = {
    id: 'registration',
    label: '<unsafe>',
    children: ['<queue item>'],
    objects: ['person'],
    experience: { intent: '<intent>', interactionModel: '<model>', surface: 'Case workspace' },
  }
  const html = renderModuleScreenMockups({ section: {}, item, user: { roles: ['staff'], persona: 'Staff' }, escapeHtml })
  assert.match(html, /&lt;unsafe&gt;/)
  assert.doesNotMatch(html, /<unsafe>/)
})

test('every registered module has a renderable first-pass workspace studio', () => {
  for (const module of GW_MCP_DOMAIN_MODULES) {
    const html = renderModuleScreenMockups({ item: { id: module.id, label: module.id, children: [], objects: [] }, user: { roles: [] }, escapeHtml })
    assert.match(html, /GW-MCP workspace studio/)
    assert.match(html, /Ask AI/)
    assert.match(html, /Set up/)
  }
})
