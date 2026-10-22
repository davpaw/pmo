import test from 'node:test'
import assert from 'node:assert/strict'

import { CPSAT_PROTOCOL, MUST_OFFER_VALUE, buildSolverModel, checkSolverSolution, optionIdsForSections } from './cpsat-model.js'
import { createCpSatEngineAdapter, createHttpSolverTransport } from './cpsat-adapter.js'
import { createReferenceSolverTransport } from './cpsat-reference-solver.js'
import { checkScheduleConstraints } from './engine-contract.js'
import { CONTRACT_FIXTURES } from './engine-contract-fixtures.js'
import { SCHEDULE_STRATEGIES, buildOptimizedSchedules } from './schedule-optimizer.js'

const fixture = (id) => CONTRACT_FIXTURES.find((item) => item.id === id).input
const reference = createReferenceSolverTransport()
const adapterWith = (transport, options = {}) => createCpSatEngineAdapter({ transport, ...options })
const balanced = (result) => result.scenarios.find((scenario) => scenario.strategy === 'balanced')

/** X outranks Y and both fit room A, but Y fits only room A: a greedy pass that gives X room A strands Y. */
const contested = {
  id: 'contested', termId: '2027-fall', catalogReleaseId: 'catalog-2027', scope: { type: 'school', ids: ['arts'] },
  slots: [{ id: 's1' }],
  offerings: [
    { id: 'X', courseId: 'X', minClassSize: 10, maxClassSize: 30, expectedDemand: 20, instructorIds: ['ix'], cohortGroupIds: ['cx'], requirementPriority: 9, mustOffer: true, revenuePerSeat: 800, instructorCost: 1000, roomCost: 100 },
    { id: 'Y', courseId: 'Y', minClassSize: 25, maxClassSize: 30, expectedDemand: 28, instructorIds: ['iy'], cohortGroupIds: ['cy'], requirementPriority: 8, mustOffer: true, revenuePerSeat: 800, instructorCost: 1000, roomCost: 100 },
  ],
  rooms: [{ id: 'A', capacity: 30, roomType: 'lecture' }, { id: 'B', capacity: 20, roomType: 'lecture' }],
  instructors: [{ id: 'ix', availableSlotIds: ['s1'] }, { id: 'iy', availableSlotIds: ['s1'] }],
}

test('the model lists feasible options once and turns shared resources into at-most groups', () => {
  const model = buildSolverModel(fixture('shared-instructor'), SCHEDULE_STRATEGIES[1])
  assert.equal(model.wire.protocol, CPSAT_PROTOCOL)
  assert.equal(model.wire.options.length, 16)
  const kinds = new Set(model.wire.groups.map((group) => group.kind))
  for (const kind of ['offering', 'room_slot', 'instructor_slot', 'instructor_load']) assert.ok(kinds.has(kind), kind)
  assert.equal(model.wire.groups.find((group) => group.kind === 'instructor_load').limit, 1)
  assert.ok(model.wire.groups.every((group) => group.optionIds.length > group.limit))
  assert.ok(model.wire.options.every((option) => option.value > MUST_OFFER_VALUE))
})

test('the request carries ids, integer values, the seed, the budget and a warm-start hint, and no free text', async () => {
  const seen = []
  const adapter = adapterWith({ solve: async (request) => { seen.push(request); return reference.solve(request) } }, { seed: 7, budget: { maxSeconds: 3 } })
  await adapter.generate(fixture('engineering-base'))
  assert.equal(seen.length, 3)
  for (const request of seen) {
    assert.equal(request.seed, 7)
    assert.deepEqual(request.budget, { maxSeconds: 3 })
    assert.equal(request.hint.length, 2)
    assert.ok(request.options.every((option) => Number.isInteger(option.value)))
    assert.deepEqual(Object.keys(request).sort(), ['budget', 'groups', 'hint', 'options', 'protocol', 'seed'])
    assert.ok(!JSON.stringify(request).includes('Engineering Foundations'))
  }
})

test('a global search places both contested must-offers where the greedy access plan strands one', async () => {
  const greedy = buildOptimizedSchedules(contested).scenarios.find((scenario) => scenario.strategy === 'access')
  assert.equal(greedy.sections.length, 1)
  const result = await adapterWith(reference).generate(contested)
  assert.deepEqual(result.errors, [])
  for (const scenario of result.scenarios) {
    assert.equal(scenario.sections.length, 2, scenario.strategy)
    assert.equal(scenario.solver.status, 'optimal')
    assert.deepEqual(checkScheduleConstraints(contested, scenario), [])
  }
})

test('an offering with no feasible option reports counted causes', async () => {
  const result = await adapterWith(reference).generate(fixture('room-too-small'))
  const diagnostics = balanced(result).diagnostics.unassigned
  assert.deepEqual(diagnostics.map((item) => item.offeringId).sort(), ['E', 'F'])
  assert.ok(diagnostics.every((item) => item.kind === 'no_candidate' && item.causes[0].cause === 'room_too_small' && item.causes[0].count > 0))
  assert.match(diagnostics[0].reason, /smaller than the minimum class size/)
})

test('an offering blocked by a shared resource names the kind of resource', async () => {
  const result = await adapterWith(reference).generate(fixture('shared-instructor'))
  const [blocked] = balanced(result).diagnostics.unassigned
  assert.equal(blocked.kind, 'conflict')
  assert.ok(blocked.blockedBy.some((item) => item.kind === 'instructor_load'))
  assert.match(blocked.reason, /instructor section limit/)
  const cohort = balanced(await adapterWith(reference).generate(fixture('cohort-clash'))).diagnostics.unassigned[0]
  assert.ok(cohort.blockedBy.some((item) => item.kind === 'cohort_slot'))
})

test('the same seed gives the same scenarios and a different seed still gives valid ones', async () => {
  const stable = (result) => JSON.stringify(result.scenarios.map(({ audit, ...rest }) => rest))
  const input = fixture('mixed-load')
  const one = await adapterWith(reference, { seed: 3 }).generate(input)
  assert.equal(stable(one), stable(await adapterWith(reference, { seed: 3 }).generate(input)))
  const other = await adapterWith(reference, { seed: 99 }).generate(input)
  for (const scenario of other.scenarios) assert.deepEqual(checkScheduleConstraints(input, scenario), [])
})

test('when the budget ends the best known incumbent is kept and labelled', async () => {
  const input = fixture('mixed-load')
  const heuristic = buildOptimizedSchedules(input).scenarios.find((scenario) => scenario.strategy === 'balanced')
  const result = await adapterWith(reference, { budget: { maxSeconds: 1, maxNodes: 1 } }).generate(input)
  assert.deepEqual(result.errors, [])
  assert.equal(balanced(result).solver.status, 'feasible')
  assert.ok(balanced(result).sections.length >= heuristic.sections.length)
  assert.ok(balanced(result).solver.bound >= balanced(result).solver.objective)
})

test('an unreachable or silent solver falls back to the warm-start incumbent and says so', async () => {
  const input = fixture('engineering-base')
  for (const transport of [{ solve: async () => { throw new Error('connection refused') } }, { solve: async () => ({ status: 'unknown', chosenOptionIds: [] }) }]) {
    const result = await adapterWith(transport).generate(input)
    assert.deepEqual(result.errors, [])
    for (const scenario of result.scenarios) {
      assert.match(scenario.solver.status, /unavailable|unknown/)
      assert.equal(scenario.sections.length, 2)
      assert.ok(scenario.diagnostics.warnings.some((warning) => /warm-start incumbent/.test(warning)))
      assert.deepEqual(checkScheduleConstraints(input, scenario), [])
    }
  }
  const cold = await adapterWith({ solve: async () => { throw new Error('down') } }, { warmStart: false }).generate(input)
  assert.equal(cold.scenarios[0].sections.length, 0)
  assert.ok(cold.scenarios[0].unassigned.every((item) => item.reason))
})

test('a proven-infeasible answer places nothing and explains each offering', async () => {
  const result = await adapterWith({ solve: async () => ({ status: 'infeasible', chosenOptionIds: [] }) }).generate(fixture('engineering-base'))
  assert.equal(result.scenarios[0].solver.status, 'infeasible')
  assert.equal(result.scenarios[0].sections.length, 0)
  assert.equal(result.scenarios[0].unassigned.length, 2)
})

test('an assignment that breaks a hard constraint is refused, not turned into a schedule', async () => {
  const input = fixture('shared-instructor')
  const model = buildSolverModel(input, SCHEDULE_STRATEGIES[0])
  const [a] = model.byOffering.get('A')
  const sameInstructorSameSlot = model.byOffering.get('B').find((option) => option.instructor.id === a.instructor.id && option.slot.id === a.slot.id)
  assert.ok(checkSolverSolution(model, [a.id, sameInstructorSameSlot.id]).length)
  const overbooked = await adapterWith({ solve: async () => ({ status: 'optimal', chosenOptionIds: [a.id, sameInstructorSameSlot.id] }) }).generate(input)
  assert.deepEqual(overbooked.scenarios, [])
  assert.match(overbooked.errors[0], /breaks hard constraints/)
  const unknown = await adapterWith({ solve: async () => ({ status: 'optimal', chosenOptionIds: ['nope'] }) }).generate(input)
  assert.match(unknown.errors[0], /unknown option/)
  const malformed = await adapterWith({ solve: async () => ({ status: 'maybe' }) }).generate(input)
  assert.match(malformed.errors[0], /not valid for protocol/)
})

test('the adapter needs a transport', () => {
  assert.throws(() => createCpSatEngineAdapter({}), /transport/)
})

test('the HTTP transport posts the model with a bearer token and maps failures to clear errors', async () => {
  const calls = []
  const fetchOk = async (url, init) => { calls.push({ url: String(url), init }); return { ok: true, json: async () => ({ status: 'optimal', chosenOptionIds: [] }) } }
  const transport = createHttpSolverTransport({ url: 'https://solver.example.edu/base', token: 'secret-token', fetch: fetchOk })
  assert.deepEqual(await transport.solve({ budget: { maxSeconds: 1 }, options: [] }), { status: 'optimal', chosenOptionIds: [] })
  assert.equal(calls[0].url, 'https://solver.example.edu/solve')
  assert.equal(calls[0].init.method, 'POST')
  assert.equal(calls[0].init.headers.authorization, 'Bearer secret-token')
  assert.equal(JSON.parse(calls[0].init.body).budget.maxSeconds, 1)

  const failing = createHttpSolverTransport({ url: 'https://solver.example.edu', token: 'secret-token', fetch: async () => ({ ok: false, status: 503 }) })
  await assert.rejects(() => failing.solve({ budget: {} }), (error) => /503/.test(error.message) && !error.message.includes('secret-token'))

  const hanging = createHttpSolverTransport({ url: 'http://localhost:8765', graceSeconds: 0, fetch: (url, init) => new Promise((resolve, reject) => init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))) })
  await assert.rejects(() => hanging.solve({ budget: { maxSeconds: 0.01 } }), /time budget/)
})

test('the HTTP transport refuses insecure or missing addresses', () => {
  assert.throws(() => createHttpSolverTransport({ url: 'http://solver.example.edu', fetch: async () => ({}) }), /https/)
  assert.throws(() => createHttpSolverTransport({ url: 'not a url', fetch: async () => ({}) }), /url is required/)
  assert.throws(() => createHttpSolverTransport({}), /url is required/)
  assert.doesNotThrow(() => createHttpSolverTransport({ url: 'http://127.0.0.1:8765', fetch: async () => ({}) }))
})

test('on every benchmark input the objective equals or beats the heuristic, for every strategy', async () => {
  for (const { id, input } of [...CONTRACT_FIXTURES, { id: 'contested', input: contested }]) {
    const heuristic = buildOptimizedSchedules(input).scenarios
    const solved = await adapterWith(reference).generate(input)
    for (const strategy of SCHEDULE_STRATEGIES) {
      const model = buildSolverModel(input, strategy)
      const hintValue = optionIdsForSections(model, heuristic.find((item) => item.strategy === strategy.id).sections)
        .reduce((sum, optionId) => sum + model.byId.get(optionId).value, 0)
      const scenario = solved.scenarios.find((item) => item.strategy === strategy.id)
      assert.ok(scenario.solver.objective >= hintValue, `${id}/${strategy.id}: ${scenario.solver.objective} < ${hintValue}`)
    }
  }
})
