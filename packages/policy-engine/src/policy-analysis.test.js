import test from 'node:test'
import assert from 'node:assert/strict'
import { createPolicy } from '../../../src/contracts/policy.js'
import { analyzePolicyStructure, analyzePolicyScenario, generatePolicyScenarios, prospectivePolicySet } from './policy-analysis.js'
const unit = { id: 'read', moduleId: 'test', effect: 'read' }
const policy = (id, changes = {}) => createPolicy({ id, kind: 'autonomy', effect: 'allow', explanation: 'Govern work.', effectiveFrom: '2026-01-01', ...changes })

test('prospective replacement is immutable and half-open at both boundaries; duplicate candidates refuse', () => {
  const old = policy('rule'), next = policy('rule', { version: 2, effect: 'recommend_only', effectiveFrom: '2026-12-01', effectiveUntil: '2026-12-02', objective: 'Limit work.' })
  const policies = prospectivePolicySet([old], [next])
  assert.equal(old.effectiveUntil, null)
  const run = (at) => analyzePolicyScenario({ policies, scenario: { at, proposal: { steps: [{ workUnitId: 'read' }] }, context: {} }, workUnits: [unit] })
  assert.equal(run('2026-11-30T23:59:59.999Z').observed.outcome, 'allow')
  assert.equal(run('2026-12-01T00:00:00.000Z').observed.outcome, 'recommend_only')
  assert.equal(run('2026-12-02T00:00:00.000Z').observed.outcome, 'allow')
  assert.throws(() => prospectivePolicySet([], [next, next]), /distinct/)
})

test('large finite products sample deterministically without numeric overflow and disclose unsupported conditions', () => {
  const p = policy('large', { conditions: Array.from({ length: 200 }, (_, i) => ({ source: { path: `facts.n${i}` }, operator: 'gte', value: i })) })
  const inputs = { policies: [p], workUnits: [unit], at: '2026-12-01', max: 300 }
  const report = generatePolicyScenarios(inputs)
  assert.equal(report.scenarios.length, 300)
  assert.equal(report.bounds.combinations, null)
  assert.equal(report.bounds.truncated, true)
  assert.deepEqual(generatePolicyScenarios(inputs), report)
  assert.ok(report.scenarios.every((s) => s.proposal.steps[0].workUnitId === unit.id && Number.isFinite(Date.parse(s.at))))
})

test('contradictory numeric trigger bounds identify unreachable rules without claiming sampled nonmatches are proof', () => {
  const impossible = policy('impossible', { conditions: [{ source: { path: 'value' }, operator: 'gt', value: 3 }, { source: { path: 'value' }, operator: 'lte', value: 3 }] })
  assert.ok(analyzePolicyStructure({ policies: [impossible] }).some((f) => f.code === 'unreachable-rule'))
  assert.ok(!analyzePolicyStructure({ policies: [{ ...impossible, appliesWhen: 'conditions_unmet' }] }).some((f) => f.code === 'unreachable-rule'))
})


test('boundary generation cannot mutate inherited objects through a legitimate dotted fact name', () => {
  const prior = Object.getOwnPropertyDescriptor(Object.prototype.toString, 'simulationProbe')
  const p = policy('own-facts', { conditions: [{ source: { path: 'toString.simulationProbe' }, operator: 'gte', value: 2 }] })
  const generated = generatePolicyScenarios({ policies: [p], workUnits: [unit], at: '2026-12-01' })
  assert.ok(generated.scenarios.some((s) => Object.hasOwn(s.context, 'toString')))
  assert.deepEqual(Object.getOwnPropertyDescriptor(Object.prototype.toString, 'simulationProbe'), prior)
})
