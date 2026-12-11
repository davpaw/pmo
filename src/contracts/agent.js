import { GW_MCP_DOMAIN_MODULES, GW_MCP_WORK_UNIT_REGISTRY } from './gw-mcp-work-units.js'

/**
 * Agent registry: who owns which work units, and how much autonomy each
 * effect gets by default. Agents act only through work units of the modules
 * they own, plus explicit hand-offs. This is a declaration; the runtime that
 * executes agents is a later layer.
 */
export const AGENT_REGISTRY_VERSION = '2026-10-17.agents.v1'

/**
 * Default autonomy by work-unit effect. New work units start recommend-only
 * unless they are read-only; raising autonomy requires a reviewed policy.
 */
export const DEFAULT_AUTONOMY_BY_EFFECT = Object.freeze({
  read: 'autonomous',
  propose: 'recommend_only',
  write: 'requires_approval',
})

const AGENT = (id, label, ownsModules, { coordinator = false, handoffs = [] } = {}) => Object.freeze({
  id,
  label,
  ownsModules: Object.freeze(ownsModules),
  coordinator,
  handoffs: Object.freeze(handoffs),
  handoffWorkUnits: Object.freeze([]),
  canExecute: false,
})

export const AGENT_REGISTRY = Object.freeze([
  AGENT('admissions-agent', 'Admissions', ['admissions'], { handoffs: ['enrollment-agent', 'financial-aid-agent'] }),
  AGENT('recruiting-agent', 'Recruiting', ['recruiting'], { handoffs: ['admissions-agent'] }),
  AGENT('enrollment-agent', 'Enrollment', ['enrollment'], { handoffs: ['student-accounts-agent', 'registrar-agent'] }),
  AGENT('registrar-agent', 'Registrar', ['registration', 'records'], { handoffs: ['scheduling-agent', 'advising-agent'] }),
  AGENT('scheduling-agent', 'Scheduling and catalog', ['schedule-optimizer', 'catalog'], { handoffs: ['registrar-agent'] }),
  AGENT('advising-agent', 'Advising and curriculum', ['academics', 'programs'], { handoffs: ['registrar-agent', 'financial-aid-agent'] }),
  AGENT('financial-aid-agent', 'Financial aid', ['student-aid', 'aid-eligibility'], { handoffs: ['student-accounts-agent'] }),
  AGENT('student-accounts-agent', 'Student accounts', ['finances'], { handoffs: ['financial-aid-agent'] }),
  AGENT('student-success-agent', 'Student success', ['support', 'campus-life'], {
    coordinator: true,
    handoffs: ['advising-agent', 'registrar-agent', 'scheduling-agent', 'financial-aid-agent', 'student-accounts-agent'],
  }),
  AGENT('campus-services-agent', 'Campus services', ['dorms', 'food-plans', 'student-id', 'parking', 'safety'], { handoffs: ['student-accounts-agent'] }),
  AGENT('student-health-agent', 'Student health', ['student-health']),
  AGENT('operations-agent', 'Operations and people', ['operations', 'people', 'reports']),
  AGENT('compliance-agent', 'Compliance', ['compliance']),
  AGENT('review-agent', 'Committee review', ['review-workspace'], { handoffs: ['admissions-agent', 'advising-agent'] }),
])

export const getAgent = (agentId) => AGENT_REGISTRY.find((agent) => agent.id === agentId) || null

export const getAgentForModule = (moduleId) => AGENT_REGISTRY.find((agent) => agent.ownsModules.includes(moduleId)) || null

export const getAgentForWorkUnit = (workUnitId) => {
  const unit = GW_MCP_WORK_UNIT_REGISTRY.find((item) => item.id === workUnitId)
  return unit ? getAgentForModule(unit.moduleId) : null
}

export const getDefaultAutonomy = (workUnitId) => {
  const unit = GW_MCP_WORK_UNIT_REGISTRY.find((item) => item.id === workUnitId)
  return unit ? DEFAULT_AUTONOMY_BY_EFFECT[unit.effect] || 'recommend_only' : null
}

/** Every module has exactly one owning agent; hand-offs and coordinators are well formed. */
export const validateAgentRegistry = ({ agents = AGENT_REGISTRY, modules = GW_MCP_DOMAIN_MODULES } = {}) => {
  const errors = []
  const agentIds = new Set()
  const owners = new Map()
  for (const agent of agents) {
    if (agentIds.has(agent.id)) errors.push(`duplicate agent id: ${agent.id}`)
    agentIds.add(agent.id)
    if (!agent.ownsModules.length) errors.push(`agent ${agent.id} owns no modules`)
    if (agent.canExecute) errors.push(`agent ${agent.id} must not execute directly; execution belongs to the owning service`)
    for (const moduleId of agent.ownsModules) {
      if (owners.has(moduleId)) errors.push(`module ${moduleId} is owned by both ${owners.get(moduleId)} and ${agent.id}`)
      owners.set(moduleId, agent.id)
    }
  }
  const moduleIds = new Set(modules.map((module) => module.id))
  for (const moduleId of owners.keys()) if (!moduleIds.has(moduleId)) errors.push(`agent owns unknown module: ${moduleId}`)
  for (const module of modules) if (!owners.has(module.id)) errors.push(`module ${module.id} has no owning agent`)
  for (const agent of agents) {
    for (const target of agent.handoffs) {
      if (!agentIds.has(target)) errors.push(`agent ${agent.id} hands off to unknown agent ${target}`)
      if (target === agent.id) errors.push(`agent ${agent.id} hands off to itself`)
    }
  }
  if (agents.filter((agent) => agent.coordinator).length > 1) errors.push('at most one coordinator agent is supported')
  return errors
}
