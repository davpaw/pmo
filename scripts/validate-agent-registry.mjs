import { getAgentForWorkUnit, validateAgentRegistry } from '../src/contracts/agent.js'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../src/contracts/gw-mcp-work-units.js'
import { DEMO_AGENTS, validateAgentDefinitions } from '../packages/agent-runtime/src/index.js'

const errors = validateAgentRegistry()
for (const unit of GW_MCP_WORK_UNIT_REGISTRY) {
  if (!getAgentForWorkUnit(unit.id)) errors.push(`work unit ${unit.id} has no owning agent`)
}
errors.push(...validateAgentDefinitions(DEMO_AGENTS))
if (errors.length) throw new Error(`Agent registry validation failed:\n- ${errors.join('\n- ')}`)
console.log(`Agent registry assigns an owner to ${GW_MCP_WORK_UNIT_REGISTRY.length} work units; ${DEMO_AGENTS.length} runtime definitions agree with it.`)
