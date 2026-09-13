import test from 'node:test'
import assert from 'node:assert/strict'

import { applyNextTermPlanModification, buildNextTermPlans, buildNextTermPlannerView, spinNextTermPlans } from './next-term-plans.js'

const courseOptions = [
  {
    id: 'BIO-220', title: 'Human Physiology', credits: 3, priority: 10, requirementIds: ['BSN-science'],
    sections: [
      { id: 'BIO-early-friday', deliveryMode: 'in_person', meetings: [{ days: ['Fri'], start: '9:00 AM', end: '10:15 AM' }], openSeats: 20 },
      { id: 'BIO-afternoon', deliveryMode: 'hybrid', meetings: [{ days: ['Tue', 'Thu'], start: '1:00 PM', end: '2:15 PM' }], openSeats: 10 },
    ],
  },
  {
    id: 'STAT-200', title: 'Statistics', credits: 3, priority: 8, requirementIds: ['quantitative-reasoning'],
    sections: [
      { id: 'STAT-conflict', deliveryMode: 'in_person', meetings: [{ days: ['Tue'], start: '1:30 PM', end: '2:45 PM' }], openSeats: 18 },
      { id: 'STAT-online', deliveryMode: 'online', meetings: [], openSeats: 50 },
    ],
  },
  {
    id: 'ENG-215', title: 'Writing for Health Professions', credits: 3, priority: 5, requirementIds: ['writing'],
    sections: [{ id: 'ENG-evening', deliveryMode: 'hybrid', meetings: [{ days: ['Wed'], start: '5:00 PM', end: '6:15 PM' }], openSeats: 12 }],
  },
]

test('auto plans honor hard day, time, work, and meeting-conflict constraints', () => {
  const result = buildNextTermPlans({
    courseOptions,
    targetCredits: 6,
    minimumCredits: 6,
    constraints: { excludedDays: ['Friday'], earliestClassTime: '12:00 PM', workBlocks: ['Tue-Thu 8:00 AM-12:30 PM'] },
  })

  assert.ok(result.plans.length > 0)
  assert.equal(result.plans[0].courses.some((course) => course.sectionId === 'BIO-early-friday'), false)
  assert.equal(result.plans[0].courses.some((course) => course.sectionId === 'STAT-conflict'), false)
  assert.equal(result.plans[0].status, 'draft')
})

test('a spin returns another viable combination rather than replaying shown plans', () => {
  const initial = buildNextTermPlans({ courseOptions, targetCredits: 6, minimumCredits: 6, planCount: 1 })
  const spun = spinNextTermPlans({ courseOptions, targetCredits: 6, minimumCredits: 6, planCount: 2, previousPlans: initial.plans })

  assert.ok(initial.plans.length)
  assert.ok(spun.plans.every((plan) => plan.id !== initial.plans[0].id))
})

test('controlled NLP modifications change only recognized planning preferences', () => {
  const result = applyNextTermPlanModification({ message: 'No Fridays, nothing before 11 AM, and prefer online.' })
  assert.deepEqual(result.constraints.excludedDays, ['Fri'])
  assert.equal(result.constraints.earliestClassTime, '11:00 AM')
  assert.deepEqual(result.constraints.preferredModalities, ['online'])
  assert.deepEqual(applyNextTermPlanModification({ message: 'Make it nicer' }).unresolved, ['Should I adjust the day, time, format, or course load?'])
})

test('minimal planner UI exposes one plan and modification/spin controls only', () => {
  const view = buildNextTermPlannerView({ plans: [{ id: 'plan-a' }] })
  assert.equal(view.primaryPlan.id, 'plan-a')
  assert.deepEqual(view.controls.map((control) => control.id), ['modify_plan', 'spin_plan'])
  assert.deepEqual(view.excludedActions, ['reserve_seat', 'submit_registration', 'pay_now'])
})
