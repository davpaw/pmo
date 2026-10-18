import test from 'node:test'
import assert from 'node:assert/strict'
import { createFlowDesignerWorkspace } from '@highered/flow-designer'
import { AgentRuntimeError, runWorkflow, validateWorkflow, workflowHandoffs } from './index.js'

const build = (nodes, edges = []) => {
  const { workspace, errors } = createFlowDesignerWorkspace({ id: 'wf', title: 'Workflow', nodes, edges })
  assert.deepEqual(errors, [])
  return workspace
}
const node = (id, extra = {}) => ({ id, label: id, agentId: 'registrar-agent', capability: id, ...extra })
const chain = (...ids) => ids.slice(1).map((id, index) => ({ id: `${ids[index]}-${id}`, source: ids[index], target: id }))
const instant = async () => {}
const retryable = (message = 'busy') => new AgentRuntimeError('BUSY', message, {}, { retryable: true })

test('nodes run in graph order and each sees what ran before it', async () => {
  const ws = build([node('a'), node('b'), node('c')], chain('a', 'b', 'c'))
  const seen = []
  const result = await runWorkflow({
    workspace: ws,
    args: { studentId: 's1' },
    executeNode: async ({ node: n, args, upstream }) => { seen.push([n.id, args.studentId, Object.keys(upstream)]); return { id: n.id } },
  })
  assert.equal(result.status, 'completed')
  assert.deepEqual(result.completed, ['a', 'b', 'c'])
  assert.deepEqual(seen, [['a', 's1', []], ['b', 's1', ['a']], ['c', 's1', ['a', 'b']]])
})

test('a branch picks the matching labelled edge', async () => {
  const ws = build(
    [node('check'), node('yes'), node('no')],
    [{ id: 'e1', source: 'check', target: 'yes', label: 'YES' }, { id: 'e2', source: 'check', target: 'no', label: 'NO' }],
  )
  const result = await runWorkflow({ workspace: ws, executeNode: async ({ node: n }) => ({ branch: n.id === 'check' ? 'NO' : null }) })
  assert.deepEqual(result.completed, ['check', 'no'])
})

test('only retryable failures are retried, up to the declared attempts', async () => {
  let calls = 0
  const flaky = build([node('a', { retry: { attempts: 3, backoffMs: 5 } })])
  const waits = []
  const ok = await runWorkflow({
    workspace: flaky, sleep: async (ms) => { waits.push(ms) },
    executeNode: async () => { calls += 1; if (calls < 3) throw retryable(); return { ok: true } },
  })
  assert.equal(ok.status, 'completed')
  assert.equal(ok.outcomes.a.attempts, 3)
  assert.deepEqual(waits, [5, 10], 'backoff doubles')

  calls = 0
  const fatal = await runWorkflow({
    workspace: flaky, sleep: instant,
    executeNode: async () => { calls += 1; throw new AgentRuntimeError('AGENT_SCOPE', 'not yours') },
  })
  assert.equal(calls, 1, 'a refusal is not retried')
  assert.equal(fatal.status, 'failed')
  assert.equal(fatal.failed.code, 'AGENT_SCOPE')

  calls = 0
  const exhausted = await runWorkflow({ workspace: flaky, sleep: instant, executeNode: async () => { calls += 1; throw retryable() } })
  assert.equal(calls, 3)
  assert.equal(exhausted.failed.attempts, 3)
})

test('a node that runs past its timeout is abandoned, signalled, and treated as retryable', async () => {
  const signals = []
  const ws = build([node('slow', { timeoutMs: 15, retry: { attempts: 2 } })])
  const result = await runWorkflow({
    workspace: ws, sleep: instant,
    executeNode: ({ signal }) => { signals.push(signal); return new Promise(() => {}) },
  })
  assert.equal(result.status, 'failed')
  assert.equal(result.failed.code, 'NODE_TIMEOUT')
  assert.equal(result.failed.attempts, 2)
  assert.ok(signals.every((signal) => signal.aborted), 'each abandoned attempt is told to stop')
})

test('when a node fails, earlier nodes are compensated newest first', async () => {
  const ws = build(
    [
      node('a', { compensate: { agentId: 'registrar-agent', capability: 'undo-a' } }),
      node('b', { compensate: { agentId: 'registrar-agent', capability: 'undo-b', args: { note: 'x' } } }),
      node('c'),
    ],
    chain('a', 'b', 'c'),
  )
  const calls = []
  const result = await runWorkflow({
    workspace: ws,
    executeNode: async ({ node: n, args }) => {
      calls.push(n.capability)
      if (n.id === 'c') throw new AgentRuntimeError('NOPE', 'cannot')
      if (n.capability === 'undo-b') {
        assert.equal(args.note, 'x')
        assert.equal(args.compensating, 'b')
      }
      return {}
    },
  })
  assert.equal(result.status, 'compensated')
  assert.deepEqual(calls, ['a', 'b', 'c', 'undo-b', 'undo-a'])
  assert.deepEqual(result.compensations, [{ nodeId: 'b', ok: true }, { nodeId: 'a', ok: true }])
})

test('a failed compensation is reported, and the workflow says so', async () => {
  const ws = build([node('a', { compensate: { agentId: 'registrar-agent', capability: 'undo' } }), node('b')], chain('a', 'b'))
  const result = await runWorkflow({
    workspace: ws,
    executeNode: async ({ node: n }) => { if (n.id === 'b' || n.capability === 'undo') throw new AgentRuntimeError('NOPE', 'cannot'); return {} },
  })
  assert.equal(result.status, 'compensation_failed')
  assert.equal(result.compensations[0].ok, false)
})

test('workflows are validated before they run, and report the hand-offs they perform', async () => {
  const ws = build([node('a', { compensate: { agentId: 'advising-agent', capability: 'undo' } }), { id: 'b', label: 'b' }], chain('a', 'b'))
  assert.ok(validateWorkflow(ws).some((message) => message.includes('b: agentId and capability are required')))
  await assert.rejects(runWorkflow({ workspace: ws, executeNode: async () => ({}) }), (error) => error.code === 'WORKFLOW_INVALID')
  assert.deepEqual(workflowHandoffs(ws), [
    { agentId: 'registrar-agent', capability: 'a' },
    { agentId: 'advising-agent', capability: 'undo' },
    { agentId: undefined, capability: undefined },
  ])
  assert.ok(validateWorkflow(build([node('t', { timeoutMs: 0 }), node('r', { retry: { attempts: 0 } })])).length >= 2)
})
