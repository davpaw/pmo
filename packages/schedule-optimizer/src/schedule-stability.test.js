import test from 'node:test'
import assert from 'node:assert/strict'
import { ENGINE_ADAPTERS } from './engine-adapters.js'
import { CONTRACT_FIXTURES } from './engine-contract-fixtures.js'
import { checkScheduleConstraints, runEngineContract } from './engine-contract.js'
import { runShadowTerm } from './shadow-term.js'
import { assignmentChangeCost } from './schedule-stability.js'
const fixture = () => structuredClone(CONTRACT_FIXTURES[0].input)
const withoutAudit = (result) => result.scenarios.map(({ audit, ...rest }) => rest)

for (const engine of ENGINE_ADAPTERS) {
  test(`${engine.id}: zero cost reproduces legacy output, with immutable prior input`, async () => {
    const input = fixture()
    const baseline = await engine.generate(input)
    input.changeCostWeight = 0
    input.offerings[0].priorAssignment = { slotId: 'wed-0900', roomId: 'hall-101', instructorId: 'ada' }
    const before = structuredClone(input)
    assert.deepEqual(withoutAudit(await engine.generate(input)), withoutAudit(baseline))
    assert.deepEqual(input, before)
  })
  test(`${engine.id}: pins are reserved before other assignments and cannot be moved`, async () => {
    const input = fixture()
    input.offerings[0].priorAssignment = { slotId: 'wed-0900', roomId: 'hall-101', instructorId: 'ada' }
    input.offerings[0].pinned = true
    const result = await engine.generate(input)
    assert.deepEqual(result.errors, [])
    for (const scenario of result.scenarios) {
      assert.equal(scenario.sections.find((s) => s.offeringId === 'ENGR-101').slotId, 'wed-0900')
      assert.deepEqual(checkScheduleConstraints(input, scenario), [])
    }
    const contract = await runEngineContract(engine, [{ id: 'pinned', input, minAssigned: 2 }])
    assert.deepEqual(contract.flatMap((item) => item.problems), [])
    input.offerings[0].priorAssignment.roomId = 'lab-201'
    const invalid = await engine.generate(input)
    assert.equal(invalid.scenarios.length, 0)
    assert.match(invalid.errors.join(), /pinned assignment/)
  })
  test(`${engine.id}: conflicting pins report an error rather than dropping a section`, async () => {
    const input = fixture()
    const offering = input.offerings[0]
    offering.pinned = true
    offering.priorAssignment = { slotId: 'wed-0900', roomId: 'hall-101', instructorId: 'ada' }
    input.offerings.push({ ...structuredClone(offering), id: 'conflicting-pin' })
    const result = await engine.generate(input)
    assert.equal(result.scenarios.length, 0)
    assert.match(result.errors.join(), /pinned assignment/)
  })
  test(`${engine.id}: movement has a cost and invalid weights are refused`, async () => {
    const input = fixture()
    input.offerings[0].priorAssignment = { slotId: 'wed-0900', roomId: 'hall-101', instructorId: 'ada' }
    for (const scenario of (await engine.generate(input)).scenarios) assert.equal(scenario.sections.find((s) => s.offeringId === 'ENGR-101').slotId, 'wed-0900')
    input.changeCostWeight = -1
    assert.ok((await engine.generate(input)).errors.length)
  })
}
test('time, instructor and room changes cost 3, 2 and 1 separately', () => {
  const priorAssignment = { slotId: 's', roomId: 'r', instructorId: 'i' }
  const option = { slot: { id: 's' }, room: { id: 'r' }, instructor: { id: 'i' } }
  for (const [key, cost] of [['slot', 3], ['instructor', 2], ['room', 1]]) assert.equal(assignmentChangeCost({ priorAssignment }, { ...option, [key]: { id: 'different' } }, {}), cost)
})
test('Fall 2027 access keeps far more registrar assignments without losing demand served', async () => {
  const { report, errors } = await runShadowTerm()
  assert.deepEqual(errors, [])
  const access = report.scenarios.find((s) => s.strategy === 'access')
  const { withChangeCost, withoutChangeCost } = access.movementComparison
  assert.ok(withChangeCost.changed.length < withoutChangeCost.changed.length / 2)
  assert.ok(withChangeCost.demandServed >= withoutChangeCost.demandServed)
  assert.ok(withoutChangeCost.changed.every((entry) => entry.offeringId && entry.from && entry.to))
})
test('reference solver bounds remain valid when movement costs make options negative', async () => {
  const { createReferenceSolverTransport } = await import('./cpsat-reference-solver.js')
  const { CPSAT_PROTOCOL } = await import('./cpsat-model.js')
  const result = await createReferenceSolverTransport().solve({ protocol: CPSAT_PROTOCOL, options: [{ id: 'positive', offeringId: 'a', value: 5 }, { id: 'costly', offeringId: 'b', value: -10 }], groups: [], hint: [] })
  assert.deepEqual(result.chosenOptionIds, ['positive'])
  assert.equal(result.objective, 5)
  assert.equal(result.bound, 5)
})
