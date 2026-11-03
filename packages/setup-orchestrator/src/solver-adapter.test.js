import test from 'node:test'
import assert from 'node:assert/strict'
import { solverSetupAdapter as adapter, checkSolverConnection, SOLVER_ENV_PROMPTS } from './solver-adapter.js'
import { createSetupRun, answerSetupPrompt } from './setup-run.js'

const answers = { solver_service_url: 'https://solver.example.edu', solver_token_reference: 'vault://college/solver/token' }
test('solver setup records setting names and reference only, with rotation guidance', () => {
  const run = { answers }
  assert.deepEqual(adapter.validate(run), [])
  const { resources } = adapter.install(run)
  assert.deepEqual(resources.envKeys, Object.keys(SOLVER_ENV_PROMPTS))
  assert.equal(resources.settings.SCHEDULE_SOLVER_TOKEN_REFERENCE, answers.solver_token_reference)
  assert.match(resources.rotationGuide, /revoke the old token/)
  for (const url of ['https://user:password@example.edu', 'http://example.edu', 'https://example.edu/?token=value']) {
    assert.ok(adapter.validate({ answers: { ...answers, solver_service_url: url } }).length)
  }
  assert.ok(adapter.install({ answers: { ...answers, solver_token_reference: 'raw-token' } }).errors)
})
test('connection check distinguishes authentication and availability without leaking errors', async () => {
  const config = adapter.buildConfig({ answers })
  for (const [status, state] of [[200, 'reachable'], [401, 'unauthorised'], [403, 'unauthorised'], [503, 'unreachable']]) {
    assert.deepEqual(await checkSolverConnection(config, {
      resolveSecret: async (reference) => { assert.equal(reference, answers.solver_token_reference); return 'transient-token' },
      fetch: async (url, options) => {
        assert.equal(url.pathname, '/health')
        assert.equal(options.headers.authorization, 'Bearer transient-token')
        assert.equal(options.redirect, 'error')
        return { status, ok: status === 200 }
      },
    }), { state })
  }
  assert.deepEqual(await checkSolverConnection(config, { resolveSecret: async () => { throw Error('sensitive detail') } }), { state: 'unreachable' })
})
test('raw credentials are refused and rotation blocks readiness until revocation', () => {
  let run = createSetupRun({ selectedModules: ['solver'] })
  assert.ok(answerSetupPrompt(run, { promptId: 'solver_token_reference', value: 'raw-token' }).errors.length)
  run = answerSetupPrompt(run, { promptId: 'solver_token_reference', value: answers.solver_token_reference }).run
  run = answerSetupPrompt(run, { promptId: 'solver_service_url', value: answers.solver_service_url }).run
  run = answerSetupPrompt(run, { promptId: 'solver_token_reference', value: 'vault://college/solver/replacement' }).run
  assert.ok(adapter.validate(run).some((finding) => finding.includes('revoked')))
  run = answerSetupPrompt(run, { promptId: 'solver_token_reference_revoked', value: 'yes' }).run
  assert.deepEqual(adapter.validate(run), [])
})
