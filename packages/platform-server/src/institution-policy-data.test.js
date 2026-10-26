import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createMemoryStorage, createAuditLog } from '@highered/demo-state'
import { loadInstitutionPolicyData } from './institution-policy-data.js'
import { createPolicyRegistry } from './policy-lifecycle.js'
import { createInstitutionSapPolicies } from '../../../src/contracts/money-policies.js'
import { createServerFactsProvider } from './server-facts.js'
import { createHarness } from './test-harness.js'

test('startup loads and validates institution JSON, and refuses broken or unreadable configured files', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'institution-policy-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const env = { HIGHERED_INSTITUTION_POLICY_FILE: 'rules.json' }
  writeFileSync(join(root, 'rules.json'), JSON.stringify({ version: 1, admissions: { minGpa: 3.4 }, sap: { minGpa: 2.5, minPace: 70 } }))
  const data = loadInstitutionPolicyData({ env, root })
  assert.equal(data.sap.minGpa, 2.5)
  assert.equal(data.admissions.minGpa, 3.4)
  assert.equal(loadInstitutionPolicyData({ env: {} }).sap.minGpa, 2)
  writeFileSync(join(root, 'rules.json'), '{')
  assert.throws(() => loadInstitutionPolicyData({ env, root }))
  writeFileSync(join(root, 'rules.json'), '{"sap":{"minPace":101}}')
  assert.throws(() => loadInstitutionPolicyData({ env, root }))
  assert.throws(() => loadInstitutionPolicyData({ env: { HIGHERED_INSTITUTION_POLICY_FILE: 'missing.json' }, root }))
})

test('SAP migration adds missing ids to a used registry, audits once, survives restart and never overwrites published policy', () => {
  const storage = createMemoryStorage()
  const audit = createAuditLog({ storage: createMemoryStorage(), key: 'test-ledger' })
  let registry = createPolicyRegistry({ storage, audit })
  const initial = createInstitutionSapPolicies()
  registry.seed([{ ...initial[0], id: 'existing-policy' }])
  assert.equal(registry.seedMissing(initial), true)
  assert.equal(registry.history().length, 3)
  const count = audit.entries().length
  registry = createPolicyRegistry({ storage, audit })
  assert.equal(registry.seedMissing(createInstitutionSapPolicies({ minGpa: 4 })), false)
  assert.equal(registry.history('institution.sap.gpa')[0].conditions[0].value, 2)
  assert.equal(audit.entries().length, count)
  assert.throws(() => registry.seedMissing([{ ...initial[0], id: 'new-good' }, { ...initial[1], id: 'bad', conditions: null }]))
  assert.equal(registry.history('new-good').length, 0)
})

test('platform startup migrates existing stores and a restart retains the original institution SAP thresholds', () => {
  const options = { additionalSeedPolicies: [] }
  const h = createHarness({ apiOptions: options })
  options.additionalSeedPolicies = createInstitutionSapPolicies({ minGpa: 2.6, minPace: 75 })
  h.restart()
  assert.equal(h.api.policies.history('institution.sap.gpa')[0].conditions[0].value, 2.6)
  options.additionalSeedPolicies = createInstitutionSapPolicies({ minGpa: 4 })
  h.restart()
  assert.equal(h.api.policies.history('institution.sap.gpa').length, 1)
  assert.equal(h.api.policies.history('institution.sap.gpa')[0].conditions[0].value, 2.6)
})

test('SAP policy facts read standing for the authorized subject, never client-supplied values', async () => {
  const calls = []
  const provider = createServerFactsProvider({ readHandlers: {
    'highered.aid-eligibility.eligibility': ({ subject }) => { calls.push(subject); return { found: true, standing: { gpa: 2.5, pace: 72 } } },
  } })
  assert.deepEqual(await provider({ unit: { id: 'highered.aid-eligibility.exception-review' }, subject: 'student-1' }), { server: { sap: { found: true, gpa: 2.5, pace: 72 } } })
  assert.deepEqual(calls, ['student-1'])
  const absent = createServerFactsProvider({ readHandlers: { 'highered.aid-eligibility.eligibility': () => ({ found: false }) } })
  assert.deepEqual(await absent({ unit: { id: 'highered.aid-eligibility.exception-review' }, subject: 'student-1' }), { server: { sap: { found: false } } })
})
