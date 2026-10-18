import test from 'node:test'
import assert from 'node:assert/strict'
import { validateDemandForecast } from '@highered/schedule-optimizer'
import { buildDemoTwinSeed, createInstitutionTwin } from '@highered/institution-twin'
import { createEvent } from '../../../src/contracts/event.js'
import { buildDemoCohort, createCalibration, forecastCohort, recommendInterventions, toDemandForecast, twinSectionSeats, twinSupply, withAddedSeats } from './index.js'

const NOW = '2026-10-17T12:00:00.000Z'
const twin = () => createInstitutionTwin({ seed: buildDemoTwinSeed() })

test('with unlimited seats every student finishes in the first term', () => {
  const forecast = forecastCohort({ cohort: buildDemoCohort(), supply: () => null, now: NOW })
  assert.equal(forecast.summary.atRisk, 0)
  assert.equal(forecast.students[0].probable.graduationTerm, 'Spring 2027')
  assert.deepEqual(forecast.students[0].probable.plan, [{ termId: '2027-spring', courseIds: ['CS-201', 'CS-250', 'MATH-210'] }])
})

test('seat shortfalls make ten of thirty students late, and say which courses did it', () => {
  const forecast = forecastCohort({ cohort: buildDemoCohort(), supply: twinSupply(twin()), now: NOW })
  assert.deepEqual({ students: forecast.summary.students, onTrack: forecast.summary.onTrack, atRisk: forecast.summary.atRisk }, { students: 30, onTrack: 20, atRisk: 10 })
  assert.equal(forecast.summary.supplyLimited, 10, 'they would finish on time if seats were not a limit')
  assert.deepEqual(forecast.summary.byCourse.map(({ courseId, termId, studentsBlocked }) => [courseId, termId, studentsBlocked]), [
    ['CS-250', '2027-spring', 10], ['MATH-210', '2027-spring', 10], ['CS-201', '2027-spring', 5],
  ])

  const early = forecast.students.find((student) => student.studentId === 'cohort-01')
  const late = forecast.students.find((student) => student.studentId === 'cohort-30')
  assert.equal(early.onTrack, true)
  assert.equal(late.onTrack, false)
  assert.equal(late.current.remainingCredits, 12)
  assert.equal(late.desired.deadline, '2027-05-31')
  assert.equal(late.probable.graduationTerm, 'Fall 2027')
  assert.equal(late.termsLate, 1)
  assert.deepEqual(late.blockedBy.map((item) => item.courseId), ['CS-201', 'CS-250', 'MATH-210'])
})

test('the forecast is deterministic and does not depend on input order', () => {
  const cohort = buildDemoCohort()
  const supply = twinSupply(twin())
  const forward = forecastCohort({ cohort, supply, now: NOW })
  const backward = forecastCohort({ cohort: [...cohort].reverse(), supply, now: NOW })
  assert.deepEqual(forward, backward)
})

test('a course with no scheduled section is unconstrained and reported', () => {
  const forecast = forecastCohort({
    cohort: [{ studentId: 's1', remainingCourseIds: ['CS-340'], deadline: '2027-05-31', creditsPerTerm: 12 }],
    supply: twinSupply(twin()), now: NOW,
  })
  assert.equal(forecast.summary.atRisk, 0)
  assert.deepEqual(forecast.summary.unscheduledCourseIds, ['CS-340'])
})

test('a student who owes nothing is on track', () => {
  const forecast = forecastCohort({ cohort: [{ studentId: 's1', remainingCourseIds: [], deadline: '2027-05-31' }], supply: () => 0, now: NOW })
  assert.equal(forecast.students[0].onTrack, true)
  assert.equal(forecast.students[0].probable.graduationTerm, null)
})

test('credit load limits how many courses a student takes in a term', () => {
  const forecast = forecastCohort({
    cohort: [{ studentId: 's1', remainingCourseIds: ['CS-201', 'CS-250', 'MATH-210'], deadline: '2027-12-31', creditsPerTerm: 8 }],
    supply: () => null, now: NOW,
  })
  assert.deepEqual(forecast.students[0].probable.plan.map((item) => item.courseIds.length), [2, 1])
  assert.equal(forecast.students[0].probable.graduationTerm, 'Fall 2027')
  assert.equal(forecast.students[0].onTrack, true)
})

test('added seats reach the supply a twin reports, for the term they were opened in', () => {
  const institution = twin()
  const supply = twinSupply(institution)
  assert.equal(supply('CS-250', '2027-spring'), 20)
  assert.equal(supply('CS-340', '2027-spring'), null)
  institution.apply(createEvent({
    type: 'scheduling.sections_opened', entityRefs: [{ type: 'course', id: 'CS-250' }],
    payload: { courseId: 'CS-250', termId: '2027-spring', sections: [{ id: 'CS-250-N1', capacity: 12 }] },
  }))
  assert.equal(supply('CS-250', '2027-spring'), 32)
  assert.equal(supply('CS-250', '2027-fall'), 20)
  assert.equal(twinSectionSeats(institution)('CS-250'), 20)
  assert.equal(twinSectionSeats(institution)('CS-340'), 30, 'an unscheduled course falls back to the default')
  assert.equal(withAddedSeats(supply, [{ courseId: 'CS-250', termId: '2027-fall', seats: 5 }])('CS-250', '2027-fall'), 25)
  assert.equal(withAddedSeats(supply, [{ courseId: 'CS-340', termId: '2027-fall', seats: 5 }])('CS-340', '2027-fall'), null)
})

test('the demand forecast satisfies the schedule optimizer contract', () => {
  const forecast = forecastCohort({ cohort: buildDemoCohort(), supply: twinSupply(twin()), now: NOW })
  const demand = toDemandForecast(forecast)
  assert.deepEqual(validateDemandForecast(demand), [])
  assert.deepEqual(demand.predictions.map((item) => [item.offeringId, item.predictedDemand]).sort(), [['CS-201', 5], ['CS-250', 10], ['MATH-210', 10]])
  assert.equal(demand.model.id, 'cohort-progress-simulation')
})

/* ----------------------------------------------- interventions */

const plan = (calibration = null) => {
  const supply = twinSupply(twin())
  const cohort = buildDemoCohort()
  const forecast = forecastCohort({ cohort, supply, now: NOW })
  return recommendInterventions({ forecast, cohort, supply, sectionSeats: twinSectionSeats(twin()), calibration })
}

test('sections are ranked by students blocked per section, and together they rescue everyone', () => {
  const result = plan()
  assert.deepEqual(result.interventions.map(({ rank, courseId, sectionsToOpen, studentsBlocked }) => [rank, courseId, sectionsToOpen, studentsBlocked]), [
    [1, 'CS-250', 1, 10], [2, 'MATH-210', 1, 10], [3, 'CS-201', 1, 5],
  ])
  assert.deepEqual(result.resolved, { atRiskBefore: 10, atRiskAfter: 0, rescued: 10 })
  // one student is short of several courses, so the benefit only appears once the set is complete
  assert.deepEqual(result.cumulative.map((item) => item.atRisk), [10, 5, 0])
})

test('calibration discounts what earlier recommendations delivered, and only re-ranks', () => {
  const calibration = createCalibration()
  calibration.record({ kind: 'open_section', expected: 10, actual: 6 })
  const result = plan(calibration)
  assert.equal(result.calibrationFactor, 0.6)
  assert.equal(result.interventions[0].benefit, 6)
  assert.deepEqual(result.interventions.map((item) => item.courseId), ['CS-250', 'MATH-210', 'CS-201'])
  assert.equal(result.interventions[0].studentsBlocked, 10, 'the evidence itself is unchanged')
})

test('calibration is clamped, needs real numbers, and only suggests a policy review', () => {
  const calibration = createCalibration()
  assert.equal(calibration.factor('open_section'), 1)
  assert.throws(() => calibration.record({ kind: 'open_section', expected: 'x', actual: 1 }), TypeError)
  calibration.record({ kind: 'open_section', expected: 10, actual: 0 })
  assert.equal(calibration.factor('open_section'), 0.5)
  assert.equal(calibration.suggestPolicyReview('open_section'), null, 'too few outcomes to suggest anything')
  calibration.record({ kind: 'open_section', expected: 10, actual: 1 }).record({ kind: 'open_section', expected: 10, actual: 2 })
  const suggestion = calibration.suggestPolicyReview('open_section')
  assert.equal(suggestion.requiresApproval, true)
  assert.equal(suggestion.samples, 3)
  calibration.record({ kind: 'other', expected: 1, actual: 5 })
  assert.equal(calibration.factor('other'), 1.5)
})
