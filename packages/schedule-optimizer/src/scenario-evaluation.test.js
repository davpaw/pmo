import test from 'node:test'
import assert from 'node:assert/strict'

import {
  DEMAND_CASES, applyDisruption, compareToPriorSchedule, createScenarioDecisionLog, evaluateScenarioMetrics, evaluateScenarios,
} from './scenario-evaluation.js'
import { buildOptimizedSchedules } from './schedule-optimizer.js'
import { cpSatReferenceAdapter } from './engine-adapters.js'
import { CONTRACT_FIXTURES } from './engine-contract-fixtures.js'

const fixture = (id) => CONTRACT_FIXTURES.find((item) => item.id === id).input
const engineering = () => fixture('engineering-base')
const scenarios = (input) => buildOptimizedSchedules(input).scenarios

test('each scenario reports demand served, coverage, fill, margin and utilisation for low, expected and high demand', async () => {
  const input = engineering()
  const before = JSON.stringify(input)
  const result = await evaluateScenarios({ input })
  assert.deepEqual(result.errors, [])
  assert.equal(result.evaluations.length, 3)
  for (const evaluation of result.evaluations) {
    assert.deepEqual(evaluation.constraintViolations, [])
    assert.deepEqual(Object.keys(evaluation.metrics), [...DEMAND_CASES])
    const expected = evaluation.metrics.expected
    assert.equal(expected.requiredCoverage.mustOffer.scheduled, 2)
    assert.equal(expected.requiredCoverage.requirements.covered, expected.requiredCoverage.requirements.total)
    for (const key of ['demand', 'fillRate', 'margin', 'roomUtilisation', 'instructorLoad', 'unassigned']) assert.ok(key in expected, key)
    assert.ok(expected.demand.served > 0 && expected.demand.served <= expected.demand.total)
    assert.ok(evaluation.metrics.low.demand.total <= evaluation.metrics.high.demand.total)
  }
  for (const metric of ['demandServed', 'mustOfferScheduled', 'fillRate', 'margin']) assert.ok(result.leaders[metric].length >= 1, metric)
  assert.equal(JSON.stringify(input), before)
})

test('a disruption is re-solved by the engine, never relaxed, and the effect is reported', async () => {
  const input = engineering()
  const before = JSON.stringify(input)
  const absence = { type: 'instructor_absence', instructorId: 'ada' }
  const { evaluations } = await evaluateScenarios({ input, disruptions: [absence] })
  for (const evaluation of evaluations) {
    const [stress] = evaluation.stress
    assert.deepEqual(stress.constraintViolations, [])
    assert.deepEqual(stress.change.newlyUnassigned, ['ENGR-101'])
    assert.ok(stress.change.demandServed < 0)
    assert.equal(stress.metrics.requiredCoverage.mustOffer.unscheduled[0], 'ENGR-101')
    assert.ok(stress.metrics.unassigned[0].reason)
    const [removed] = stress.againstUndisruptedPlan.removed
    assert.equal(removed.offeringId, 'ENGR-101')
    assert.match(removed.reasons[0], /instructor ada is unavailable/)
  }
  assert.equal(JSON.stringify(input), before)
})

test('a partial room outage moves a section to another slot and says it was forced', async () => {
  const outage = { type: 'room_outage', roomId: 'hall-101', slotIds: ['mon-0900'] }
  const { evaluations } = await evaluateScenarios({ input: engineering(), disruptions: [outage] })
  for (const evaluation of evaluations) {
    const [stress] = evaluation.stress
    assert.deepEqual(stress.change.newlyUnassigned, [])
    const move = stress.againstUndisruptedPlan.changed.find((item) => item.offeringId === 'ENGR-101')
    assert.equal(move.forced, true)
    assert.match(move.reasons[0], /room hall-101 is unavailable in mon-0900/)
    assert.equal(move.to.slotId, 'wed-0900')
  }
})

test('invalid input and unknown disruptions are refused rather than evaluated', async () => {
  assert.ok((await evaluateScenarios({ input: {} })).errors.length > 0)
  assert.match((await evaluateScenarios({ input: engineering(), disruptions: [{ type: 'meteor' }] })).errors[0], /disruption type/)
  assert.match(applyDisruption(engineering(), { type: 'room_outage', roomId: 'nowhere' }).errors[0], /unknown room/)
  assert.match(applyDisruption(engineering(), { type: 'instructor_absence', instructorId: 'nobody' }).errors[0], /unknown instructor/)
})

test('the same evaluation runs on any engine adapter, including the asynchronous CP-SAT one', async () => {
  const result = await evaluateScenarios({ input: engineering(), engine: cpSatReferenceAdapter, disruptions: [{ type: 'instructor_absence', instructorId: 'bea' }] })
  assert.deepEqual(result.errors, [])
  assert.equal(result.evaluations.length, 3)
  for (const evaluation of result.evaluations) {
    assert.deepEqual(evaluation.constraintViolations, [])
    assert.deepEqual(evaluation.stress[0].constraintViolations, [])
    assert.deepEqual(evaluation.stress[0].change.newlyUnassigned, ['ENGR-101-LAB'])
  }
})

test('comparison with the prior schedule explains each change by the constraint it now breaks', () => {
  const input = engineering()
  const [scenario] = scenarios(input)
  assert.deepEqual(compareToPriorSchedule(input, scenario, scenario.sections).summary, { unchanged: 2, changed: 0, removed: 0, added: 0 })

  const prior = scenario.sections.map((section) => (section.offeringId === 'ENGR-101' ? { ...section, instructorId: 'ghost' } : section))
  const forced = compareToPriorSchedule(input, scenario, prior)
  assert.equal(forced.changed[0].forced, true)
  assert.match(forced.changed[0].reasons[0], /instructor ghost is no longer in the planning input/)

  const feasible = scenario.sections.map((section) => (section.offeringId === 'ENGR-101' ? { ...section, slotId: section.slotId === 'mon-0900' ? 'wed-0900' : 'mon-0900' } : section))
  const choice = compareToPriorSchedule(input, scenario, feasible)
  assert.equal(choice.changed[0].forced, false)
  assert.match(choice.changed[0].reasons[0], /still feasible on its own/)

  const partial = compareToPriorSchedule(input, scenario, scenario.sections.filter((section) => section.offeringId === 'ENGR-101-LAB'))
  assert.deepEqual(partial.added.map((item) => item.offeringId), ['ENGR-101'])
})

test('evaluating metrics counts unassigned offerings and must-offer gaps', () => {
  const input = fixture('mixed-load')
  const [scenario] = scenarios(input)
  const metrics = evaluateScenarioMetrics(input, scenario)
  assert.equal(metrics.unassigned.length, 2)
  assert.ok(metrics.unassigned.every((item) => item.reason))
  assert.ok(metrics.demand.unmet >= 0)
})

test('only approved scenarios become Scheduler review drafts; rejected and superseded ones are retained', () => {
  let clock = 0
  const log = createScenarioDecisionLog({ now: () => `2027-01-12T00:00:0${clock++}Z` })
  const [access, balanced, margin] = scenarios(engineering())
  for (const scenario of [access, balanced, margin]) assert.deepEqual(log.record(scenario).errors, [])
  assert.match(log.record(access).errors[0], /already recorded/)
  assert.deepEqual(log.drafts(), [])

  assert.match(log.reject(margin.id, { rejectedBy: 'Dean Park' }).errors[0], /reason is required/)
  assert.deepEqual(log.reject(margin.id, { rejectedBy: 'Dean Park', reason: 'Margin goal harms access.' }).errors, [])
  assert.equal(log.approve(margin.id, { approvedBy: 'Registrar Lee' }).errors[0], 'only proposed scenarios may be approved')

  assert.match(log.approve(access.id, { approvedBy: '' }).errors[0], /approvedBy is required/)
  assert.deepEqual(log.approve(access.id, { approvedBy: 'Registrar Lee', note: 'Access first.' }).errors, [])
  assert.deepEqual(log.drafts().map((draft) => draft.scenarioId), [access.id])

  assert.deepEqual(log.approve(balanced.id, { approvedBy: 'Registrar Lee' }).errors, [])
  assert.deepEqual(log.drafts().map((draft) => draft.scenarioId), [balanced.id])
  assert.deepEqual(log.history().map((item) => [item.id, item.state]), [[access.id, 'superseded'], [balanced.id, 'approved'], [margin.id, 'rejected']])
  assert.equal(log.scenario(access.id).supersededBy, balanced.id)
  assert.equal(log.scenario(margin.id).rejectionReason, 'Margin goal harms access.')
  assert.deepEqual(log.audit().map((event) => event.type), [
    'scenario_recorded', 'scenario_recorded', 'scenario_recorded', 'scenario_rejected', 'scenario_approved', 'scenario_approved', 'scenario_superseded',
  ])
  assert.equal(log.snapshot().scenarios.length, 3)
})

test('a scenario with unassigned offerings is approved only when the approver names each of them', () => {
  const log = createScenarioDecisionLog()
  const [scenario] = scenarios(fixture('mixed-load'))
  const unassigned = scenario.unassigned.map((item) => item.offeringId)
  assert.equal(unassigned.length, 2)
  log.record(scenario)
  const refused = log.approve(scenario.id, { approvedBy: 'Registrar Lee', acknowledgeUnassigned: [unassigned[0]] })
  assert.match(refused.errors[0], new RegExp(unassigned[1]))
  assert.deepEqual(log.drafts(), [])
  assert.deepEqual(log.approve(scenario.id, { approvedBy: 'Registrar Lee', acknowledgeUnassigned: unassigned }).errors, [])
  assert.equal(log.drafts().length, 1)
  assert.match(log.approve('nope', { approvedBy: 'x' }).errors[0], /unknown scenario/)
})
