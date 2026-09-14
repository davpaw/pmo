import test from 'node:test'
import assert from 'node:assert/strict'
import { DEGREE_AUDIT_FIXTURE_PACKS, runDegreeAuditFixturePack, runDegreeAuditFixturePacks } from './degree-audit-fixtures.js'

test('every degree-audit fixture pack exercises its expected policy outcome', () => {
  const results = runDegreeAuditFixturePacks()
  assert.equal(results.length, DEGREE_AUDIT_FIXTURE_PACKS.length)
  assert.ok(results.every((result) => result.passed), results.filter((result) => !result.passed).map((result) => result.fixture?.id).join(', '))
})

test('one named fixture can be run while debugging a rule', () => {
  const result = runDegreeAuditFixturePack('category-shortfall')
  assert.equal(result.passed, true)
  assert.equal(result.audit.degreeAudit.plans[0].counters[0].courses, 1)
  assert.deepEqual(runDegreeAuditFixturePack('unknown').errors, ['fixture was not found: unknown'])
})
