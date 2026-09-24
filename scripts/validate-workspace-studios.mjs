import { GW_MCP_DOMAIN_MODULES, GW_MCP_WORK_UNIT_REGISTRY } from '../src/contracts/gw-mcp-work-units.js'
import { WORKSPACE_UI_DEFINITIONS } from '../src/module-screen-mockups.js'

const expectedScreens = ['ask', 'work', 'setup', 'record']
const errors = []

for (const module of GW_MCP_DOMAIN_MODULES) {
  const studio = WORKSPACE_UI_DEFINITIONS.find((item) => item.moduleId === module.id)
  if (!studio) {
    errors.push(`GW-MCP module ${module.id} has no workspace studio`)
    continue
  }
  if (studio.screens.map((screen) => screen.id).join(',') !== expectedScreens.join(',')) errors.push(`workspace studio ${module.id} does not contain the required first-pass screens`)
  const registeredIds = GW_MCP_WORK_UNIT_REGISTRY.filter((unit) => unit.moduleId === module.id).map((unit) => unit.id).sort()
  if (studio.workUnitIds.slice().sort().join(',') !== registeredIds.join(',')) errors.push(`workspace studio ${module.id} is out of sync with its GW-MCP work units`)
}

for (const studio of WORKSPACE_UI_DEFINITIONS) if (!GW_MCP_DOMAIN_MODULES.some((module) => module.id === studio.moduleId)) errors.push(`workspace studio ${studio.moduleId} has no GW-MCP module`)
if (errors.length) throw new Error(`Workspace studio validation failed:\n- ${errors.join('\n- ')}`)
console.log(`Workspace studios validate ${WORKSPACE_UI_DEFINITIONS.length} GW-MCP modules and ${GW_MCP_WORK_UNIT_REGISTRY.length} work units.`)

