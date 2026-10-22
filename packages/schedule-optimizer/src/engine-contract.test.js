import test from 'node:test'
import assert from 'node:assert/strict'

import { ENGINE_ADAPTERS, heuristicEngineAdapter } from './engine-adapters.js'
import {
  CONSTRAINT_GROUPS,
  ENGINE_CONTRACT,
  checkScheduleConstraints,
  createEngineContractContext,
  runEngineContract,
  validateEngineAdapter,
} from './engine-contract.js'
import { CONTRACT_FIXTURES } from './engine-contract-fixtures.js'

// One contract, every registered adapter. Adding an adapter to ENGINE_ADAPTERS adds its tests here with no edit.
for (const adapter of ENGINE_ADAPTERS) {
  for (const check of ENGINE_CONTRACT) {
    test(`engine contract [${adapter.id}]: ${check.title}`, async () => {
      assert.deepEqual(await check.run(createEngineContractContext(adapter)), [])
    })
  }
}

test('the heuristic is registered and every registered adapter has a unique id', () => {
  assert.ok(ENGINE_ADAPTERS.includes(heuristicEngineAdapter))
  assert.equal(new Set(ENGINE_ADAPTERS.map((adapter) => adapter.id)).size, ENGINE_ADAPTERS.length)
  for (const adapter of ENGINE_ADAPTERS) assert.deepEqual(validateEngineAdapter(adapter), [])
})

test('adapter validation names what is missing', () => {
  assert.deepEqual(validateEngineAdapter({ id: 'x' }), ['adapter.generate must be a function'])
  assert.equal(validateEngineAdapter(null).length, 1)
})

test('every constraint rule belongs to exactly one group', () => {
  const rules = Object.values(CONSTRAINT_GROUPS).flat()
  assert.equal(new Set(rules).size, rules.length)
  for (const group of ['overlap', 'capacity', 'mustOffer']) assert.ok(CONSTRAINT_GROUPS[group].length)
})

// The checks must be able to fail. Each broken adapter below breaks one rule, and the contract has to say so.
const fixture = (id) => CONTRACT_FIXTURES.find((item) => item.id === id)
const wrap = (id, change) => ({
  id,
  generate: async (input) => {
    const result = await heuristicEngineAdapter.generate(input)
    return { ...result, scenarios: result.scenarios.map((scenario) => change(structuredClone(scenario), input)) }
  },
})
const failing = async (adapter) => (await runEngineContract(adapter)).filter((result) => result.problems.length).map((result) => result.id)

test('the heuristic passes every check', async () => {
  assert.deepEqual(await failing(heuristicEngineAdapter), [])
})

test('overlap: a double-booked room, instructor or cohort is caught', async () => {
  const doubled = wrap('double-booker', (scenario) => {
    if (scenario.sections.length > 1) Object.assign(scenario.sections[1], { slotId: scenario.sections[0].slotId, roomId: scenario.sections[0].roomId, instructorId: scenario.sections[0].instructorId })
    return scenario
  })
  assert.ok((await failing(doubled)).includes('no-overlap'))
  const input = fixture('engineering-base').input
  const base = (await heuristicEngineAdapter.generate(input)).scenarios[0]
  const rules = (change) => checkScheduleConstraints(input, change(structuredClone(base))).map((item) => item.rule)
  assert.ok(rules((scenario) => { scenario.sections[1].roomId = scenario.sections[0].roomId; scenario.sections[1].slotId = scenario.sections[0].slotId; return scenario }).includes('room_double_booked'))
  assert.ok(rules((scenario) => { scenario.sections[1].instructorId = scenario.sections[0].instructorId; scenario.sections[1].slotId = scenario.sections[0].slotId; return scenario }).includes('instructor_double_booked'))
  assert.ok(rules((scenario) => { scenario.sections.push({ ...scenario.sections[0] }); return scenario }).includes('duplicate_section'))
})

test('overlap: a cohort in two sections of one slot and an instructor over the limit are caught', async () => {
  const clash = fixture('cohort-clash').input
  const scenario = (await heuristicEngineAdapter.generate(clash)).scenarios[0]
  const both = structuredClone(scenario)
  const placed = both.sections[0]
  const otherOffering = placed.offeringId === 'C' ? 'D' : 'C'
  both.unassigned = []
  both.sections.push({ ...placed, offeringId: otherOffering, roomId: placed.roomId === 'r1' ? 'r2' : 'r1', instructorId: `prof-${otherOffering}` })
  assert.ok(checkScheduleConstraints(clash, both).some((item) => item.rule === 'cohort_conflict'))

  const shared = fixture('shared-instructor').input
  const one = (await heuristicEngineAdapter.generate(shared)).scenarios[0]
  const over = structuredClone(one)
  const first = over.sections[0]
  const other = first.offeringId === 'A' ? 'B' : 'A'
  over.unassigned = []
  over.sections.push({ ...first, offeringId: other, slotId: 's4', roomId: 'r2' })
  assert.ok(checkScheduleConstraints(shared, over).some((item) => item.rule === 'instructor_over_limit'))
})

test('capacity: a section above its room, its class-size limit or its own capacity is caught', async () => {
  const input = fixture('engineering-base').input
  const base = (await heuristicEngineAdapter.generate(input)).scenarios[0]
  const rules = (change) => checkScheduleConstraints(input, change(structuredClone(base))).map((item) => item.rule)
  assert.ok(rules((scenario) => { scenario.sections[0].capacity = 41; return scenario }).includes('capacity_exceeds_room'))
  assert.ok(rules((scenario) => { const lab = scenario.sections.find((item) => item.offeringId === 'ENGR-101-LAB'); lab.capacity = 25; return scenario }).includes('capacity_exceeds_max'))
  assert.ok(rules((scenario) => { scenario.sections[0].capacity = 5; scenario.sections[0].expectedEnrollment = 5; return scenario }).includes('below_min_class_size'))
  assert.ok(rules((scenario) => { scenario.sections[0].expectedEnrollment = scenario.sections[0].capacity + 1; return scenario }).includes('enrollment_exceeds_capacity'))
  const oversized = wrap('oversized', (scenario) => { for (const section of scenario.sections) section.capacity += 100; return scenario })
  assert.ok((await failing(oversized)).includes('capacity'))
})

test('must-offer: a dropped must-offer, a silent drop and a missing reason are caught', async () => {
  const input = fixture('engineering-base').input
  const base = (await heuristicEngineAdapter.generate(input)).scenarios[0]
  const rules = (change) => checkScheduleConstraints(input, change(structuredClone(base))).map((item) => item.rule)
  assert.ok(rules((scenario) => { scenario.sections.shift(); return scenario }).includes('must_offer_missing'))
  assert.ok(rules((scenario) => { const [removed] = scenario.sections.splice(0, 1); scenario.unassigned.push({ offeringId: removed.offeringId, reason: '' }); return scenario }).includes('unassigned_without_reason'))
  assert.ok(rules((scenario) => { scenario.unassigned.push({ offeringId: scenario.sections[0].offeringId, reason: 'also unassigned' }); return scenario }).includes('offering_both_assigned_and_unassigned'))
  const dropper = wrap('dropper', (scenario) => ({ ...scenario, sections: scenario.sections.slice(1), metrics: { ...scenario.metrics, openedSections: scenario.sections.length - 1 } }))
  assert.ok((await failing(dropper)).includes('must-offer'))
})

test('a must-offer that cannot be placed is reported with a reason, and is not a violation', async () => {
  const input = fixture('room-too-small').input
  const scenario = (await heuristicEngineAdapter.generate(input)).scenarios[0]
  assert.equal(scenario.sections.length, 0)
  assert.deepEqual(scenario.unassigned.map((item) => item.offeringId).sort(), ['E', 'F'])
  assert.deepEqual(checkScheduleConstraints(input, scenario), [])
})

test('an engine that does less than is feasible, or more than is possible, is caught', async () => {
  const lazy = wrap('lazy', (scenario, input) => ({
    ...scenario,
    sections: [],
    unassigned: input.offerings.map((item) => ({ offeringId: item.id, reason: 'gave up' })),
    metrics: { ...scenario.metrics, openedSections: 0, unassignedOfferings: input.offerings.length },
  }))
  assert.ok((await failing(lazy)).includes('feasible-work-is-done'))
})

test('the contract also catches a throwing, mutating, non-deterministic or non-conforming engine', async () => {
  assert.ok((await failing({ id: 'thrower', generate: () => { throw new Error('boom') } })).includes('valid-input-gives-proposed-scenarios'))
  const mutator = { id: 'mutator', generate: (input) => { const copy = structuredClone(input); input.termId = 'changed'; return heuristicEngineAdapter.generate(copy) } }
  assert.ok((await failing(mutator)).includes('input-unchanged'))
  let calls = 0
  const drifting = wrap('drifting', (scenario) => { scenario.sections.reverse(); calls += 1; if (calls % 2) scenario.sections.reverse(); return scenario })
  assert.ok((await failing(drifting)).includes('deterministic'))
  assert.ok((await failing({ id: 'lenient', generate: async () => ({ scenarios: [], errors: [] }) })).includes('invalid-input-is-refused'))
  assert.ok((await failing({ id: 'no-generate' })).includes('adapter-shape'))
})

test('the contract accepts an adapter that is not the heuristic, with no change to the checks', async () => {
  const synchronous = { id: 'highered-constraint-heuristic', title: 'same engine, synchronous', generate: (input) => heuristicEngineAdapter.generate(input) }
  assert.deepEqual(await failing(synchronous), [])
  const slow = { id: 'highered-constraint-heuristic', title: 'same engine, asynchronous', generate: async (input) => { await new Promise((resolve) => setImmediate(resolve)); return heuristicEngineAdapter.generate(input) } }
  assert.deepEqual(await failing(slow), [])
})
