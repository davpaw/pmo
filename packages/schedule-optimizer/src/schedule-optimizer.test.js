import test from 'node:test'
import assert from 'node:assert/strict'

import {
  approveScheduleScenario,
  advanceScheduleDecisionSimulation,
  buildOptimizedSchedules,
  createScheduleDecisionSimulation,
  buildSchedulerScheduleHandoff,
  simulateScheduleScenario,
} from './schedule-optimizer.js'
import { validateDemandForecast } from './forecasting.js'

const input = {
  id: 'engineering-fall-2027', termId: '2027-fall', catalogReleaseId: 'pitt-undergraduate-2027',
  scope: { type: 'major', ids: ['engineering-bs'] },
  sourceSnapshot: { catalog: 'release:pitt-undergraduate-2027', rooms: 'facilities:2027-01-12', instructors: 'hr:2027-01-12' },
  hardLimits: { minimumMargin: -200 },
  offerings: [
    {
      id: 'ENGR-101', courseId: 'ENGR 101', courseCode: 'ENGR 101', title: 'Engineering Foundations', kind: 'major',
      minClassSize: 20, maxClassSize: 40, instructorIds: ['ada'], allowedRoomTypes: ['lecture'], allowedBuildingTypes: ['academic'],
      availableSlotIds: ['mon-0900', 'wed-0900'], cohortGroupIds: ['engineering-year-1'], requirementCoverage: ['engineering-core'],
      programIds: ['engineering-bs'], requirementPriority: 10, mustOffer: true, revenuePerSeat: 900, instructorCost: 4000, roomCost: 500,
    },
    {
      id: 'ENGR-101-LAB', courseId: 'ENGR 101L', courseCode: 'ENGR 101L', title: 'Engineering Foundations Lab', kind: 'lab',
      minClassSize: 12, maxClassSize: 24, instructorIds: ['bea'], allowedRoomTypes: ['lab'], allowedBuildingTypes: ['laboratory'],
      availableSlotIds: ['mon-1300'], cohortGroupIds: ['engineering-year-1-lab'], requirementCoverage: ['engineering-core'],
      programIds: ['engineering-bs'], requirementPriority: 9, mustOffer: true, revenuePerSeat: 900, instructorCost: 3000, roomCost: 1000,
    },
  ],
  slots: [
    { id: 'mon-0900', campusId: 'main' }, { id: 'wed-0900', campusId: 'main' }, { id: 'mon-1300', campusId: 'main' },
  ],
  rooms: [
    { id: 'hall-101', capacity: 40, roomType: 'lecture', buildingType: 'academic', campusId: 'main', availableSlotIds: ['mon-0900', 'wed-0900'] },
    { id: 'lab-201', capacity: 24, roomType: 'lab', buildingType: 'laboratory', campusId: 'main', availableSlotIds: ['mon-1300'] },
  ],
  instructors: [
    { id: 'ada', availableSlotIds: ['mon-0900', 'wed-0900'], maxSections: 1 },
    { id: 'bea', availableSlotIds: ['mon-1300'], maxSections: 1 },
  ],
  demandForecast: {
    model: { id: 'demand-forecast', version: '2.1.0' }, dataAsOf: '2027-01-10T00:00:00Z',
    featureSources: ['historical_enrollment', 'declared_interest', 'degree_progress_gaps', 'waitlist_history'],
    predictions: [
      { offeringId: 'ENGR-101', predictedDemand: 34, lowDemand: 27, highDemand: 42, confidence: 0.82 },
      { offeringId: 'ENGR-101-LAB', predictedDemand: 18, lowDemand: 14, highDemand: 24, confidence: 0.78 },
    ],
  },
}

test('optimizer creates three constrained scenarios with traceable catalog and degree-audit metadata', () => {
  const result = buildOptimizedSchedules(input)
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.scenarios.map((scenario) => scenario.strategy), ['access', 'balanced', 'margin'])
  for (const scenario of result.scenarios) {
    assert.equal(scenario.state, 'proposed')
    assert.equal(scenario.catalogReleaseId, 'pitt-undergraduate-2027')
    assert.equal(scenario.solver.id, 'highered-constraint-heuristic')
    assert.equal(scenario.sections.length, 2)
    assert.equal(new Set(scenario.sections.map((section) => `${section.roomId}:${section.slotId}`)).size, 2)
    assert.ok(scenario.sections.every((section) => section.requirementCoverage.includes('engineering-core')))
    assert.ok(scenario.sections.every((section) => section.explanation.forecastModel?.id === 'demand-forecast'))
  }
})

test('optimizer refuses infeasible room, instructor, and cohort combinations instead of silently relaxing limits', () => {
  const impossible = {
    ...input,
    rooms: [{ ...input.rooms[0], capacity: 10 }],
    offerings: [input.offerings[0], { ...input.offerings[0], id: 'ENGR-102', courseId: 'ENGR 102', courseCode: 'ENGR 102', instructorIds: ['ada'] }],
  }
  const result = buildOptimizedSchedules(impossible)
  assert.equal(result.scenarios[0].sections.length, 0)
  assert.equal(result.scenarios[0].unassigned.length, 2)
  assert.match(result.scenarios[0].unassigned[0].reason, /No room, instructor, time/)
})

test('simulation exposes low-demand review and high-demand capacity pressure without changing assignments', () => {
  const scenario = buildOptimizedSchedules(input).scenarios[0]
  const result = simulateScheduleScenario(scenario)
  assert.deepEqual(result.errors, [])
  assert.equal(result.simulations.find((item) => item.case === 'low').risk, 'within_plan')
  assert.equal(result.simulations.find((item) => item.case === 'high').risk, 'capacity_pressure')
  assert.equal(scenario.state, 'proposed')
})

test('schedule decisions step through the shared Flow Designer and route a high-demand case to review', () => {
  const scenario = buildOptimizedSchedules(input).scenarios[0]
  const started = createScheduleDecisionSimulation({ scenario, demandCase: 'high' })
  assert.deepEqual(started.errors, [])
  let simulation = started.simulation
  while (simulation.state !== 'complete') simulation = advanceScheduleDecisionSimulation({ workspace: started.workspace, simulation, scenario, simulationCase: started.simulationCase }).simulation
  assert.equal(simulation.visitedNodeIds.at(-1), 'schedule-review')
  assert.equal(simulation.outcomes['risk-decision'].branch, 'YES')
})

test('only a named approval can send an optimized plan to Scheduler review', () => {
  const proposed = buildOptimizedSchedules(input).scenarios[1]
  assert.match(buildSchedulerScheduleHandoff(proposed).errors[0], /only approved/)
  const approved = approveScheduleScenario(proposed, { approvedBy: 'Registrar Lee', note: 'Reviewed capacity and accreditation.' })
  assert.deepEqual(approved.errors, [])
  const handoff = buildSchedulerScheduleHandoff(approved.scenario)
  assert.deepEqual(handoff.errors, [])
  assert.equal(handoff.handoff.status, 'draft_scheduler_review')
  assert.equal(handoff.handoff.sections.length, 2)
})

test('forecast validation rejects protected attributes as model features', () => {
  const errors = validateDemandForecast({
    ...input.demandForecast,
    featureSources: ['historical_enrollment', 'race'],
  })
  assert.ok(errors.some((error) => error.includes('prohibited feature')))
})
