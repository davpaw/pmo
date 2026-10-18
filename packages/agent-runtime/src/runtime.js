import { AGENT_REGISTRY } from '../../../src/contracts/agent.js'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { validateIntent } from '../../../src/contracts/intent.js'
import { AgentRuntimeError } from './errors.js'
import { runWorkflow, validateWorkflow, workflowHandoffs } from './workflow.js'

/**
 * Agent runtime.
 *
 * An agent is a registry entry (who it is, which modules it owns, whom it may
 * hand off to) plus a definition (the tools bound to its work units and the
 * capabilities it offers). The runtime enforces the boundary:
 *
 * - a tool or step may only touch a work unit of a module the agent owns;
 * - read work units run and return evidence; proposing work units only ever
 *   yield a step, so an agent can prepare change but never perform it;
 * - other agents' work comes only through a declared, registered hand-off,
 *   which returns that agent's fragment under the same intent;
 * - every call lands in a trace, and every refusal is an AgentRuntimeError.
 *
 * A fragment is what an agent hands back: steps, findings, citations, and the
 * fragments of agents it called. `mergeFragment` flattens a tree into what a
 * proposal needs.
 */

const clone = (value) => JSON.parse(JSON.stringify(value))
const text = (value) => String(value ?? '').trim()
const citationKey = (citation) => `${citation.kind}|${citation.ref}`

/** Bind a read-only work unit to the function that answers it: `(input, ctx) => ({ data, citations })`. */
export const readTool = (workUnitId, run) => ({ workUnitId, run })

/** Allow an agent to put a proposing work unit in a proposal; `validate(payload)` returns error strings. */
export const stepTool = (workUnitId, validate) => ({ workUnitId, ...(validate ? { validate } : {}) })

/**
 * @param {object} definition
 * @param {string} definition.id a registered agent id
 * @param {object[]} [definition.tools] `readTool` / `stepTool` bindings
 * @param {Record<string, Function | { run: Function, handoffs?: { agentId: string, capability: string }[], workflows?: object[] }>} [definition.capabilities]
 *   `run(ctx, args)` returns `{ findings, rationale, citations, branch }`. Hand-offs and
 *   workflows a capability may use must be declared here, so they can be validated up front.
 */
export const defineAgent = ({ id, tools = [], capabilities = {} } = {}) => Object.freeze({
  id,
  tools: Object.freeze(tools.map((item) => Object.freeze({ ...item }))),
  capabilities: Object.freeze(Object.fromEntries(Object.entries(capabilities).map(([name, definition]) => [
    name,
    Object.freeze(typeof definition === 'function'
      ? { run: definition, handoffs: [], workflows: [] }
      : { handoffs: [], workflows: [], ...definition }),
  ]))),
})

const declaredHandoffs = (capability) => [
  ...capability.handoffs,
  ...capability.workflows.flatMap((workspace) => workflowHandoffs(workspace)),
]

/**
 * Check definitions against the registry: tools bound only to owned work units,
 * read tools runnable and proposing tools not, hand-offs inside the registered
 * hand-off graph and pointing at capabilities that exist.
 */
export const validateAgentDefinitions = (definitions = [], { registry = AGENT_REGISTRY, workUnits = GW_MCP_WORK_UNIT_REGISTRY } = {}) => {
  const errors = []
  const units = new Map(workUnits.map((unit) => [unit.id, unit]))
  const agents = new Map(registry.map((agent) => [agent.id, agent]))
  const byId = new Map()
  for (const definition of definitions) {
    if (byId.has(definition.id)) errors.push(`duplicate agent definition: ${definition.id}`)
    byId.set(definition.id, definition)
  }
  for (const definition of definitions) {
    const agent = agents.get(definition.id)
    if (!agent) { errors.push(`definition ${definition.id} is not a registered agent`); continue }
    const bound = new Set()
    for (const tool of definition.tools) {
      const unit = units.get(tool.workUnitId)
      if (!unit) { errors.push(`${definition.id}: tool ${tool.workUnitId} is not a registered work unit`); continue }
      if (bound.has(unit.id)) errors.push(`${definition.id}: ${unit.id} is bound twice`)
      bound.add(unit.id)
      if (!agent.ownsModules.includes(unit.moduleId)) errors.push(`${definition.id}: ${unit.id} belongs to module ${unit.moduleId}, which this agent does not own`)
      if (unit.effect === 'read' && typeof tool.run !== 'function') errors.push(`${definition.id}: read tool ${unit.id} needs a run function`)
      if (unit.effect !== 'read' && tool.run) errors.push(`${definition.id}: ${unit.id} changes records, so it may be proposed but never run by an agent`)
    }
    for (const [name, capability] of Object.entries(definition.capabilities)) {
      if (typeof capability.run !== 'function') errors.push(`${definition.id}.${name}: run must be a function`)
      for (const workspace of capability.workflows) {
        errors.push(...validateWorkflow(workspace).map((message) => `${definition.id}.${name}: workflow ${workspace.id}: ${message}`))
      }
      for (const target of declaredHandoffs(capability)) {
        const label = `${definition.id}.${name} -> ${target.agentId}.${target.capability}`
        if (!agent.handoffs.includes(target.agentId)) errors.push(`${label}: ${definition.id} has no registered hand-off to ${target.agentId}`)
        else if (!byId.get(target.agentId)?.capabilities[target.capability]) errors.push(`${label}: no such capability`)
      }
    }
  }
  return errors
}

/** Flatten a fragment tree: steps, citations, rationale, findings, and who prepared what. */
export const mergeFragment = (root) => {
  const steps = []
  const citations = new Map()
  const rationale = []
  const contributions = []
  const walk = (fragment) => {
    steps.push(...fragment.steps)
    for (const citation of fragment.citations) citations.set(citationKey(citation), citation)
    if (fragment.rationale) rationale.push(fragment.rationale)
    contributions.push({ agentId: fragment.agentId, capability: fragment.capability, findings: fragment.findings })
    fragment.children.forEach(walk)
  }
  walk(root)
  const handoffs = []
  for (const step of steps) {
    if (step.agentId === root.agentId) continue
    const entry = handoffs.find((item) => item.agentId === step.agentId) || handoffs[handoffs.push({ agentId: step.agentId, workUnitIds: [] }) - 1]
    if (!entry.workUnitIds.includes(step.workUnitId)) entry.workUnitIds.push(step.workUnitId)
  }
  return { agentId: root.agentId, steps, citations: [...citations.values()], rationale: rationale.join(' '), contributions, handoffs }
}

/**
 * @param {object} options
 * @param {object[]} options.agents definitions from `defineAgent`
 * @param {object} [options.services] what tools and capabilities read from (twin, records, and so on)
 * @param {(entry: object) => void} [options.onTrace] called for every trace entry
 * @param {number} [options.maxHandoffDepth] longest hand-off chain
 */
export const createAgentRuntime = ({
  agents = [],
  services = {},
  registry = AGENT_REGISTRY,
  workUnits = GW_MCP_WORK_UNIT_REGISTRY,
  now = () => new Date().toISOString(),
  onTrace = null,
  maxHandoffDepth = 4,
  sleep,
} = {}) => {
  const errors = validateAgentDefinitions(agents, { registry, workUnits })
  if (errors.length) throw new AgentRuntimeError('DEFINITIONS_INVALID', errors.join('; '), { errors })
  const definitions = new Map(agents.map((definition) => [definition.id, definition]))
  const registered = new Map(registry.map((agent) => [agent.id, agent]))
  const units = new Map(workUnits.map((unit) => [unit.id, unit]))

  const execute = async ({ intent, agentId, capability, args, upstream, requestedBy, chain, signal }, trace) => {
    const record = (entry) => {
      const full = { at: now(), ...entry }
      trace.push(full)
      onTrace?.(full)
    }
    const refuse = (code, message, details = {}) => {
      record({ type: 'refused', code, agentId, capability, message })
      throw new AgentRuntimeError(code, message, details)
    }

    const definition = definitions.get(agentId)
    if (!definition) refuse('AGENT_NOT_DEFINED', `${agentId} has no runtime definition.`)
    if (requestedBy) {
      if (!registered.get(requestedBy)?.handoffs.includes(agentId)) refuse('HANDOFF_NOT_ALLOWED', `${requestedBy} has no registered hand-off to ${agentId}.`)
      if (chain.includes(agentId)) refuse('HANDOFF_CYCLE', `${agentId} is already working on this request (${[...chain, agentId].join(' -> ')}).`)
      if (chain.length >= maxHandoffDepth) refuse('HANDOFF_DEPTH', `Hand-off chain exceeds ${maxHandoffDepth} agents.`)
    }
    const spec = definition.capabilities[capability]
    if (!spec) refuse('CAPABILITY_UNKNOWN', `${agentId} has no capability ${capability}.`)

    const agent = registered.get(agentId)
    const declared = new Set(declaredHandoffs(spec).map((item) => `${item.agentId}:${item.capability}`))
    const state = { steps: [], citations: [], children: [] }
    record({ type: 'capability', agentId, capability, ...(requestedBy ? { requestedBy } : {}) })

    const unitFor = (workUnitId) => {
      const unit = units.get(workUnitId)
      if (!unit) refuse('WORK_UNIT_UNKNOWN', `${workUnitId} is not a registered work unit.`)
      if (!agent.ownsModules.includes(unit.moduleId)) refuse('AGENT_SCOPE', `${agentId} does not own ${unit.moduleId}, so it cannot use ${workUnitId}.`)
      const tool = definition.tools.find((item) => item.workUnitId === workUnitId)
      if (!tool) refuse('TOOL_NOT_BOUND', `${agentId} has no tool bound to ${workUnitId}.`)
      return { unit, tool }
    }

    const ctx = {
      intent,
      agentId,
      services,
      args,
      upstream,
      now,

      /** Run a bound read tool and return its data; its citations join the fragment. */
      async read(workUnitId, input = {}) {
        const { unit, tool } = unitFor(workUnitId)
        if (unit.effect !== 'read') refuse('NOT_A_READ_UNIT', `${workUnitId} changes records; use step() to propose it.`)
        const result = (await tool.run(clone(input), ctx)) || {}
        state.citations.push(...(result.citations || []))
        record({ type: 'tool', agentId, workUnitId })
        return result.data
      },

      /** Prepare one step of a proposal. Nothing is changed. */
      step(workUnitId, payload = {}, { reversible = true, summary = '' } = {}) {
        const { unit, tool } = unitFor(workUnitId)
        if (unit.effect === 'read') refuse('READ_UNIT_CANNOT_BE_STEP', `${workUnitId} is read-only and cannot be a proposal step.`)
        const problems = tool.validate?.(payload) || []
        if (problems.length) refuse('STEP_PAYLOAD_INVALID', `${workUnitId}: ${problems.join('; ')}`, { errors: problems })
        const step = { workUnitId, payload: clone(payload), reversible, agentId, ...(text(summary) ? { summary: text(summary) } : {}) }
        state.steps.push(step)
        record({ type: 'step', agentId, workUnitId, effect: unit.effect })
        return step
      },

      /** Ask another agent for its fragment under this intent. */
      async handoff(targetId, targetCapability, input = {}, { upstream: extra = {}, signal: callSignal = signal } = {}) {
        if (!declared.has(`${targetId}:${targetCapability}`)) {
          refuse('HANDOFF_NOT_DECLARED', `${agentId}.${capability} does not declare a hand-off to ${targetId}.${targetCapability}.`)
        }
        record({ type: 'handoff', from: agentId, to: targetId, capability: targetCapability })
        const child = await execute({
          intent, agentId: targetId, capability: targetCapability, args: input, upstream: extra,
          requestedBy: agentId, chain: [...chain, agentId], signal: callSignal,
        }, trace)
        // a late answer to a call that has already been abandoned must not join the proposal
        if (callSignal?.aborted) throw new AgentRuntimeError('ABORTED', `${targetId}.${targetCapability} finished after it was abandoned.`)
        state.children.push(child)
        return child
      },

      /** Run a declared workflow; each node is a hand-off from this agent. */
      runWorkflow(workspace, { args: workflowArgs = {} } = {}) {
        if (!spec.workflows.some((item) => item.id === workspace.id)) {
          refuse('WORKFLOW_NOT_DECLARED', `${agentId}.${capability} does not declare workflow ${workspace.id}.`)
        }
        return runWorkflow({
          workspace,
          args: workflowArgs,
          sleep,
          executeNode: ({ node, args: nodeArgs, upstream: nodeUpstream, signal: nodeSignal }) => ctx.handoff(
            node.agentId, node.capability, nodeArgs, { upstream: nodeUpstream, signal: nodeSignal },
          ),
        })
      },
    }

    const output = (await spec.run(ctx, args)) || {}
    return {
      agentId,
      capability,
      steps: state.steps,
      findings: clone(output.findings || {}),
      citations: [...new Map([...state.citations, ...(output.citations || [])].map((item) => [citationKey(item), item])).values()],
      rationale: text(output.rationale),
      branch: output.branch ?? null,
      children: state.children,
    }
  }

  return {
    agentIds: () => [...definitions.keys()],
    getDefinition: (agentId) => definitions.get(agentId) || null,

    /**
     * Ask an agent to apply one capability to an intent. Returns its fragment
     * and the trace of everything it, and anyone it called, did.
     */
    async run({ intent, agentId, capability, args = {} } = {}) {
      const trace = []
      const intentErrors = validateIntent(intent)
      if (intentErrors.length) throw new AgentRuntimeError('INTENT_INVALID', intentErrors.join('; '), { errors: intentErrors })
      try {
        const fragment = await execute({ intent, agentId, capability, args: clone(args), upstream: {}, requestedBy: null, chain: [] }, trace)
        return { fragment, trace }
      } catch (error) {
        error.trace ||= trace
        throw error
      }
    },
  }
}
