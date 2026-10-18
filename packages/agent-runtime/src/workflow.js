import {
  advanceFlowDesignerSimulation,
  createFlowDesignerSimulation,
  validateFlowDesignerWorkspace,
} from '@highered/flow-designer'
import { AgentRuntimeError } from './errors.js'

/**
 * Workflow executor: runs a flow-designer graph whose nodes are agent
 * capabilities.
 *
 * A node names `agentId` and `capability`, and may add:
 *   args          static input merged over the workflow input
 *   timeoutMs     per-attempt limit (default 5000)
 *   retry         { attempts, backoffMs }; only retryable failures are retried
 *   compensate    { agentId, capability, args } run, newest first, if a later node fails
 *
 * Nodes run one at a time in graph order, through `executeNode`, which the
 * runtime supplies as a hand-off. A workflow therefore has exactly the same
 * reach as the agent that owns it, and it prepares fragments; it never
 * executes anything.
 */

const DEFAULT_TIMEOUT_MS = 5000
const text = (value) => String(value ?? '').trim()
const sleepFor = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })

/** Hand-offs a workflow performs, including its compensations. */
export const workflowHandoffs = (workspace = {}) => (workspace.graph?.nodes || []).flatMap((node) => [
  { agentId: node.agentId, capability: node.capability },
  ...(node.compensate ? [{ agentId: node.compensate.agentId, capability: node.compensate.capability }] : []),
])

export const validateWorkflow = (workspace = {}) => {
  const errors = [...validateFlowDesignerWorkspace(workspace)]
  for (const node of workspace.graph?.nodes || []) {
    if (!text(node.agentId) || !text(node.capability)) errors.push(`${node.id || 'node'}: agentId and capability are required`)
    if (node.compensate && (!text(node.compensate.agentId) || !text(node.compensate.capability))) errors.push(`${node.id}: compensate needs agentId and capability`)
    if (node.timeoutMs !== undefined && !(Number(node.timeoutMs) > 0)) errors.push(`${node.id}: timeoutMs must be positive`)
    if (node.retry && !(Number.isInteger(node.retry.attempts) && node.retry.attempts >= 1)) errors.push(`${node.id}: retry.attempts must be a positive integer`)
  }
  return errors
}

const attemptNode = async ({ node, executeNode, args, upstream, sleep }) => {
  const attempts = node.retry?.attempts ?? 1
  const backoffMs = node.retry?.backoffMs ?? 0
  const timeoutMs = node.timeoutMs ?? DEFAULT_TIMEOUT_MS
  for (let attempt = 1; ; attempt += 1) {
    const controller = new AbortController()
    let timer
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        controller.abort()
        reject(new AgentRuntimeError('NODE_TIMEOUT', `${node.id} did not finish within ${timeoutMs}ms.`, { nodeId: node.id }, { retryable: true }))
      }, timeoutMs)
    })
    try {
      const fragment = await Promise.race([executeNode({ node, args, upstream, signal: controller.signal, attempt }), timeout])
      return { fragment, attempts: attempt }
    } catch (error) {
      error.attempts = attempt
      if (error.retryable !== true || attempt >= attempts) throw error
      await sleep(backoffMs * 2 ** (attempt - 1))
    } finally {
      clearTimeout(timer)
    }
  }
}

/**
 * @param {object} options
 * @param {object} options.workspace a flow-designer workspace
 * @param {(call: { node: object, args: object, upstream: object, signal: AbortSignal, attempt: number }) => Promise<object>} options.executeNode
 * @param {object} [options.args] input for every node
 */
export const runWorkflow = async ({ workspace, executeNode, args = {}, sleep = sleepFor } = {}) => {
  const errors = validateWorkflow(workspace)
  if (errors.length) throw new AgentRuntimeError('WORKFLOW_INVALID', errors.join('; '), { errors })
  let { simulation } = createFlowDesignerSimulation({ workspace })
  const outcomes = {}
  const upstream = {}
  const completed = []
  const result = { status: 'completed', workflowId: workspace.id, outcomes, completed, failed: null, compensations: [] }

  while (simulation.pendingNodeIds.length) {
    const node = workspace.graph.nodes.find((item) => item.id === simulation.pendingNodeIds[0])
    let outcome
    try {
      outcome = await attemptNode({ node, executeNode, args: { ...args, ...(node.args || {}) }, upstream: { ...upstream }, sleep })
    } catch (error) {
      result.status = 'failed'
      result.failed = { nodeId: node.id, code: error.code || 'NODE_FAILED', message: String(error.message || error), attempts: error.attempts || 1 }
      break
    }
    outcomes[node.id] = outcome
    upstream[node.id] = outcome.fragment
    completed.push(node.id)
    simulation = advanceFlowDesignerSimulation({
      workspace, simulation, evaluateNode: () => ({ branch: outcome.fragment?.branch || undefined }),
    }).simulation
  }

  if (result.status === 'failed') {
    for (const nodeId of [...completed].reverse()) {
      const node = workspace.graph.nodes.find((item) => item.id === nodeId)
      if (!node.compensate) continue
      const { agentId, capability, args: compensateArgs = {} } = node.compensate
      try {
        await attemptNode({
          node: { id: `${nodeId}:compensate`, agentId, capability, timeoutMs: node.timeoutMs },
          executeNode,
          args: { ...args, ...compensateArgs, compensating: nodeId, original: outcomes[nodeId].fragment },
          upstream: { ...upstream },
          sleep,
        })
        result.compensations.push({ nodeId, ok: true })
      } catch (error) {
        result.compensations.push({ nodeId, ok: false, code: error.code || 'COMPENSATION_FAILED', message: String(error.message || error) })
      }
    }
    if (result.compensations.length) result.status = result.compensations.every((item) => item.ok) ? 'compensated' : 'compensation_failed'
  }
  return result
}
