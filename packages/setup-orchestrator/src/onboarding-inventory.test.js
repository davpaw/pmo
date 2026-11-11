import test from 'node:test'
import assert from 'node:assert/strict'
import { inspectSetupAdapter, setupInventory } from '../scripts/onboarding-inventory.mjs'

test('inventory explores conditional settings and credential rotation without installing adapters', () => {
  const adapter = {
    id: 'fixture',
    getPrompts({ answers, credentialRotations }) {
      const prompts = []
      if (!answers.enabled) prompts.push({ id: 'enabled', options: [{ value: 'yes' }, { value: 'no' }] })
      if (answers.enabled === 'no' && !answers.skip_reason) prompts.push({ id: 'skip_reason' })
      if (answers.enabled === 'yes' && !answers.secret_reference) prompts.push({ id: 'secret_reference' })
      if (answers.secret_reference && credentialRotations.secret_reference.rotations && !answers.revoked) prompts.push({ id: 'revoked' })
      return prompts
    },
    detect({ env }) { return { present: !!env.FIXTURE_URL } },
    install() { throw Error('must not install') },
  }
  assert.deepEqual(inspectSetupAdapter(adapter), { prompts: ['enabled', 'revoked', 'secret_reference', 'skip_reason'], environment: ['FIXTURE_URL'] })
  const original = adapter.getPrompts
  adapter.getPrompts = run => [...original(run), ...(!run.answers.new_setting ? [{ id: 'new_setting' }] : [])]
  assert.ok(inspectSetupAdapter(adapter).prompts.includes('new_setting'))
})

test('real inventory includes nested catalog choices, provider choices, solver and rotation settings', async () => {
  const inventory = await setupInventory()
  for (const [module, setting] of [['catalog', 'catalog_query_indexing'], ['sign-in', 'sign_in_role_claim'], ['lti', 'lti_client_secret_reference'], ['campus-connections', 'campus_calendar_token_reference_revoked']]) assert.ok(inventory[module].prompts.includes(setting), setting)
  assert.ok(inventory.solver.environment.includes('SCHEDULE_SOLVER_URL'))
})
