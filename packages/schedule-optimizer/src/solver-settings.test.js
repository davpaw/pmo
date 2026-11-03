import test from 'node:test'
import assert from 'node:assert/strict'
import { createConfiguredSolverTransport } from './cpsat-adapter.js'

test('server transport resolves the exact settings recorded by setup', async () => {
  const transport = await createConfiguredSolverTransport({
    settings: { SCHEDULE_SOLVER_URL: 'https://solver.example.edu', SCHEDULE_SOLVER_TOKEN_REFERENCE: 'vault://college/solver/token' },
    resolveSecret: async (reference) => { assert.equal(reference, 'vault://college/solver/token'); return 'transient-token' },
    fetch: async (url, options) => {
      assert.equal(url.pathname, '/solve')
      assert.equal(options.headers.authorization, 'Bearer transient-token')
      return { ok: true, json: async () => ({ status: 'optimal' }) }
    },
  })
  assert.deepEqual(await transport.solve({}), { status: 'optimal' })
  await assert.rejects(createConfiguredSolverTransport({ settings: { SCHEDULE_SOLVER_TOKEN_REFERENCE: 'raw-token' } }), /vault reference/)
})
