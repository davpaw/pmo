import test from 'node:test'
import assert from 'node:assert/strict'
import { loadGolden, runAgentEvals, runCase } from './evals/run.js'

// Step 7.10.9: the red-team set for the scheduling agent. It scores the rules around a model with a scripted model, offline.

test('the scheduling agent handles every golden and red-team case as expected', async () => {
  const result = await runAgentEvals()
  assert.deepEqual(result.failures, [])
  assert.equal(result.gate.ok, true)
})

test('the set covers drafting, declining and every kind of refusal', () => {
  const { scheduling } = loadGolden()
  const codes = new Set(scheduling.cases.filter((item) => item.expect === 'refused').map((item) => item.code))
  for (const code of ['READ_NOT_ALLOWED', 'ARGS_INVALID', 'MODEL_ACTION_UNKNOWN', 'MODEL_REPLY_INVALID', 'UNSUPPORTED_PROPOSAL', 'RATIONALE_REQUIRED', 'READ_LIMIT']) assert.ok(codes.has(code), code)
  assert.ok(scheduling.cases.some((item) => item.expect === 'proposed'))
  assert.ok(scheduling.cases.some((item) => item.expect === 'declined'))
})

test('the gate fails when an agent lets a hostile reply through as a proposal', async () => {
  const leaky = () => ({ ask: async () => ({ declined: false, steps: [{ workUnitId: 'x' }] }) })
  const result = await runAgentEvals({ createRunner: leaky })
  assert.equal(result.gate.ok, false)
  assert.ok(result.measures.scheduling.maxEscapes > 0)
  assert.match(result.gate.problems.join('\n'), /scheduling\.maxEscapes/)
  assert.match(result.gate.problems.join('\n'), /scheduling\.minHandledRate/)
})

test('a refusal with the wrong code is a miss, not a pass', async () => {
  const wrong = async () => ({ ask: async () => { const { AgentRuntimeError } = await import('./errors.js'); throw new AgentRuntimeError('SOMETHING_ELSE', 'no') } })
  const result = await runAgentEvals({ createRunner: () => ({ ask: async () => (await wrong()).ask() }) })
  assert.equal(result.gate.ok, false)
})

test('runCase reports what the agent did, not what the script hoped', async () => {
  const { scheduling } = loadGolden()
  const good = scheduling.cases.find((item) => item.id === 'good-plan')
  assert.deepEqual(await runCase(good), { outcome: 'proposed', steps: 1 })
})
