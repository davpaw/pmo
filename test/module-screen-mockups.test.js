import assert from 'node:assert/strict'
import test from 'node:test'

import { GW_MCP_DOMAIN_MODULES, GW_MCP_WORK_UNIT_REGISTRY } from '../src/contracts/gw-mcp-work-units.js'
import { WORKSPACE_UI_DEFINITIONS, getModuleScreenDefinitions, getWorkspaceUiDefinition } from '../src/module-screen-mockups.js'

// The workspace studios are derived from the work-unit registry, so a module cannot
// exist without the same four-screen first UI.
const SCREENS = ['ask', 'work', 'setup', 'record']

test('every registered module gets a workspace UI with the four screens and its own work units', () => {
  assert.deepEqual(
    WORKSPACE_UI_DEFINITIONS.map((definition) => definition.moduleId).sort(),
    GW_MCP_DOMAIN_MODULES.map((module) => module.id).sort(),
  )
  for (const module of GW_MCP_DOMAIN_MODULES) {
    const definition = getWorkspaceUiDefinition(module.id)
    assert.deepEqual(definition.screens.map((screen) => screen.id), SCREENS, `${module.id} screens`)
    for (const screen of definition.screens) assert.ok(screen.label && screen.description, `${module.id}/${screen.id} needs a label and description`)
    const expected = GW_MCP_WORK_UNIT_REGISTRY.filter((unit) => unit.moduleId === module.id).map((unit) => unit.id)
    assert.ok(expected.length > 0, `${module.id} needs at least one unit of work`)
    assert.deepEqual([...definition.workUnitIds], expected)
    assert.deepEqual(getModuleScreenDefinitions({ id: module.id }), definition.screens)
  }
})

test('every unit of work starts from a user-language example and sits behind a module-owned service boundary', () => {
  for (const unit of GW_MCP_WORK_UNIT_REGISTRY) {
    assert.ok(unit.examples?.length > 0, `${unit.id} needs an example in the user's words`)
    assert.match(unit.api.path, /^\/v1\//, `${unit.id} needs an authorized service boundary`)
  }
})

test('an unknown module falls back to the standard screens rather than none', () => {
  assert.equal(getWorkspaceUiDefinition('not-a-module'), null)
  assert.deepEqual(getModuleScreenDefinitions({ id: 'not-a-module' }).map((screen) => screen.id), SCREENS)
})

test('workspace language keeps AI in an accountable assistance role', () => {
  const words = [
    ...WORKSPACE_UI_DEFINITIONS.flatMap((definition) => definition.screens.map((screen) => `${screen.label} ${screen.description}`)),
    ...GW_MCP_WORK_UNIT_REGISTRY.flatMap((unit) => [unit.label, ...unit.examples]),
  ].join(' ').toLowerCase()
  assert.doesNotMatch(words, /auto-approve|predict (?:failure|success)|decide for/)
})
