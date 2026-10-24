import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { getAgentForWorkUnit } from '../../../src/contracts/agent.js'

/**
 * What each work unit's mounted route actually does.
 *
 * The platform mounts every registry path (api.js refuses to start otherwise), so the registry can only say
 * `mounted`. A unit is `served` when something real answers the route: a read handler for a read, or the
 * proposal gate with an owning agent for a proposal. A read with no handler answers 501 NOT_IMPLEMENTED.
 * A read whose handler reports `loaded() === false` is `not-loaded`: it answers, but with "not loaded", because nothing was published for it.
 */
const handlerOf = (entry) => (typeof entry === 'function' ? entry : entry?.run)

export const unitServedStatus = (unit, { readHandlers = {}, agentFor = getAgentForWorkUnit } = {}) => {
  if (unit.effect === 'read') {
    if (typeof handlerOf(readHandlers[unit.id]) !== 'function') return 'mounted'
    // A handler that says it has no data behind it is not serving the college yet.
    return readHandlers[unit.id].loaded?.() === false ? 'not-loaded' : 'served'
  }
  return agentFor(unit.id) ? 'served' : 'mounted'
}

/**
 * @param {{ workUnits?: readonly object[], readHandlers?: Record<string, Function | { run: Function }>, agentFor?: (id: string) => object | null }} [options]
 */
export const workUnitCoverage = ({ workUnits = GW_MCP_WORK_UNIT_REGISTRY, readHandlers = {}, agentFor = getAgentForWorkUnit } = {}) => {
  const units = workUnits.map((unit) => ({
    id: unit.id,
    moduleId: unit.moduleId,
    workspaceId: unit.workspaceId,
    effect: unit.effect,
    path: unit.api.path,
    status: unitServedStatus(unit, { readHandlers, agentFor }),
  }))
  const readsWithoutHandler = units.filter((unit) => unit.effect === 'read' && unit.status === 'mounted').map((unit) => unit.id)
  const unknownHandlers = Object.keys(readHandlers).filter((id) => !workUnits.some((unit) => unit.id === id && unit.effect === 'read'))
  return {
    units,
    readsWithoutHandler,
    unknownHandlers,
    counts: {
      total: units.length,
      served: units.filter((unit) => unit.status === 'served').length,
      mounted: units.filter((unit) => unit.status === 'mounted').length,
      notLoaded: units.filter((unit) => unit.status === 'not-loaded').length,
      reads: units.filter((unit) => unit.effect === 'read').length,
      readsWithoutHandler: readsWithoutHandler.length,
    },
  }
}
