import test from 'node:test'
import assert from 'node:assert/strict'
import { buildHousingOptions, buildHousingSelectionView, createResidenceInventory, proposeHousingAssignment, submitHousingPreferences } from './housing.js'

const inventory = () => createResidenceInventory({
  id: 'oakland-fall', termId: 'fall-2026', campusId: 'oakland', status: 'published',
  halls: [
    { id: 'north', name: 'North Hall', walkMinutes: 4, amenities: ['quiet', 'study lounge'], audience: { classLevels: ['first_year'] } },
    { id: 'oak', name: 'Oak Terrace', walkMinutes: 7, amenities: ['kitchen'], audience: {} },
  ],
  rooms: [{ id: 'north-101', hallId: 'north', label: '101', occupancyType: 'double' }, { id: 'oak-201', hallId: 'oak', label: '201', occupancyType: 'suite' }],
  bedSpaces: [{ id: 'north-101-a', roomId: 'north-101' }, { id: 'north-101-b', roomId: 'north-101' }, { id: 'oak-201-a', roomId: 'oak-201', availability: 'unavailable' }],
})
const student = () => ({ id: 'student-1', lifecycleStage: 'admitted', campusId: 'oakland', classLevel: 'first_year' })

test('housing choices are eligibility-aware, ranked, and do not reserve a bed', () => {
  const result = buildHousingOptions({ inventory: inventory(), student: student(), preferences: { hallIds: ['north'], amenities: ['quiet'], maximumWalkMinutes: 5 } })
  assert.equal(result.options.length, 1)
  assert.equal(result.options[0].id, 'north-101')
  assert.equal(result.options[0].availableBedCount, 2)
  assert.deepEqual(result.options[0].factors, ['ranked preference 1', 'matches quiet', 'within 5-minute walk preference'])
  assert.equal(inventory().bedSpaces[0].availability, 'available')
})

test('preference and assignment flows retain a review handoff and recheck availability', () => {
  const preference = submitHousingPreferences({ inventory: inventory(), student: student(), termId: 'fall-2026', hallIds: ['north'] }).preference
  assert.equal(preference.state, 'preference_submitted')
  const proposed = proposeHousingAssignment({ inventory: inventory(), student: student(), preference, bedSpaceId: 'north-101-a', proposedBy: 'housing_admin' })
  assert.equal(proposed.assignment.state, 'assignment_proposed')
  assert.equal(proposed.assignment.handoff.action, 'confirm_inventory_assignment')
  assert.equal(proposeHousingAssignment({ inventory: inventory(), student: student(), preference, bedSpaceId: 'oak-201-a' }).assignment, null)
})

test('the student housing view asks for campus before showing inventory', () => {
  const view = buildHousingSelectionView({ inventory: inventory(), student: { id: 'student-1', lifecycleStage: 'admitted' } })
  assert.equal(view.nextAction, 'collect_campus')
  assert.match(view.question, /campus/i)
})

test('draft inventory cannot guide preferences or assignment review', () => {
  const draft = inventory()
  draft.status = 'draft'
  assert.match(submitHousingPreferences({ inventory: draft, student: student(), termId: 'fall-2026', hallIds: ['north'] }).errors.join(' '), /published/)
  const preference = { id: 'preference', studentId: 'student-1', termId: 'fall-2026', state: 'preference_submitted' }
  assert.match(proposeHousingAssignment({ inventory: draft, student: student(), preference, bedSpaceId: 'north-101-a' }).errors.join(' '), /published/)
})
