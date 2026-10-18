import test from 'node:test'
import assert from 'node:assert/strict'
import { buildDemoTwinSeed, createInstitutionTwin } from '@highered/institution-twin'
import { buildDemoCohort, createSimulator } from './index.js'

const NOW = '2026-10-17T12:00:00.000Z'
const twin = () => createInstitutionTwin({ seed: buildDemoTwinSeed() })
const simulator = createSimulator({ now: () => NOW })
const services = { cohort: buildDemoCohort, catalog: { course: () => ({ credits: 4 }) } }
const step = (workUnitId, payload) => ({ workUnitId, payload })

test('an academic plan that fits the seats projects its graduation term and raises no violation', () => {
  const result = simulator.simulate({ steps: [step('highered.academics.academic-plan', {
    studentId: 's1', plannedCourseIds: ['CS-101', 'CS-201'], creditsPerTerm: 12, deadline: '2027-05-31',
  })] }, { twin: twin(), services })
  assert.deepEqual(result.simulatedBy, ['academic'])
  assert.equal(result.impacts.graduation[0].graduationTerm, 'Spring 2027')
  assert.equal(result.impacts.graduation[0].meetsDeadline, true)
  assert.deepEqual(result.violations, [])
  assert.equal(result.scenarios[0].id, 'plan:s1')
})

test('an academic plan that cannot finish by the hard deadline is a violation', () => {
  const result = simulator.simulate({ steps: [step('highered.academics.academic-plan', {
    studentId: 's1', plannedCourseIds: ['CS-101', 'CS-201', 'CS-250', 'MATH-210'], creditsPerTerm: 12, deadline: '2027-05-31',
  })] }, { twin: twin(), services })
  assert.equal(result.impacts.graduation[0].meetsDeadline, false)
  assert.equal(result.impacts.graduation[0].termsLate, 1)
  assert.equal(result.violations[0].code, 'deadline-missed')
  assert.match(result.violations[0].message, /2027-05-31/)
})

test('a schedule plan reports seat headroom and flags a full course', () => {
  const result = simulator.simulate({ steps: [step('highered.registration.schedule-plan', { courseIds: ['CS-201', 'CS-340'] })] }, { twin: twin(), services })
  assert.deepEqual(result.impacts.seats.map((item) => [item.courseId, item.seats, item.remaining]), [['CS-201', 25, 25], ['CS-340', null, null]])
  assert.deepEqual(result.violations, [])
})

test('aid and cost steps are read, never changed', () => {
  const result = simulator.simulate({ steps: [
    step('highered.aid-eligibility.exception-review', { studentId: 's1', aidRisk: 'high', reasons: ['sap'] }),
    step('highered.finances.payment-plan', { studentId: 's1', deltaMinor: 120000, balanceMinor: 50000 }),
  ] }, { twin: twin(), services })
  assert.deepEqual(result.simulatedBy, ['aid', 'account'])
  assert.equal(result.violations[0].code, 'aid-at-risk')
  assert.equal(result.impacts.cost[0].deltaMinor, 120000)
})

test('opening sections is simulated against the cohort, before and after', () => {
  const open = (courseId, sectionsToOpen) => step('highered.schedule-optimizer.planning-input', { courseIds: [courseId], termId: '2027-spring', sectionsToOpen, seatsPerSection: courseId === 'CS-201' ? 25 : 20 })
  const some = simulator.simulate({ steps: [open('CS-250', 1)] }, { twin: twin(), services })
  assert.equal(some.impacts.capacity.atRiskBefore, 10)
  assert.equal(some.impacts.capacity.atRiskAfter, 10, 'one course alone rescues nobody')
  assert.equal(some.violations[0].code, 'students-still-late')

  const all = simulator.simulate({ steps: [open('CS-250', 1), open('MATH-210', 1), open('CS-201', 1)] }, { twin: twin(), services })
  assert.deepEqual(all.impacts.capacity, { sectionsOpened: 3, seatsAdded: 65, atRiskBefore: 10, atRiskAfter: 0, rescued: 10 })
  assert.deepEqual(all.violations, [])
  assert.deepEqual(all.scenarios.map((item) => item.id), ['capacity:before', 'capacity:after'])
})

test('a proposal no adapter understands comes back empty, and nothing is written', () => {
  const institution = twin()
  const before = JSON.stringify(institution.projection('sectionDemand'))
  const result = simulator.simulate({ steps: [step('highered.unknown.thing', {})] }, { twin: institution, services })
  assert.deepEqual(result, { scenarios: [], impacts: {}, violations: [], simulatedBy: [] })
  assert.equal(JSON.stringify(institution.projection('sectionDemand')), before)
})
