import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_HOUSING_RULE, applyHousingRuleChange, createHousingReadHandlers, createHousingService, maskSmallHousing } from './index.js'

const service = createHousingService()
const [placed] = service.tables.housingAssignments

test('a student sees their own placement, with roommates as a count and no names', () => {
  const found = service.assignmentFor(placed.studentId)
  assert.match(found.building, /\S/)
  assert.equal(typeof found.roommates, 'number')
  assert.doesNotMatch(JSON.stringify(found), /S1\d{6}/)
  assert.equal(service.assignmentFor('S0'), null)
})

test('the accessible reserve is held back from the general count', () => {
  const none = service.availability({ accessibleReserveBeds: 0 })
  const held = service.availability({ accessibleReserveBeds: 10 })
  assert.ok(held.generalOpen <= none.generalOpen)
  assert.equal(held.reserveShort, Math.max(0, 10 - held.openAccessible))
  assert.equal(held.open, none.open)
})

test('arrival counts are small-group floors and carry no student id', () => {
  const arrivals = service.arrivals()
  assert.doesNotMatch(JSON.stringify(arrivals), /S1\d{6}/)
  assert.equal(maskSmallHousing(3), 'fewer than 5')
  assert.equal(maskSmallHousing(0), 0)
})

test('the reserve rule stays between zero and ten whole beds', () => {
  assert.equal(applyHousingRuleChange(DEFAULT_HOUSING_RULE, { accessibleReserveBeds: -1 }).ok, false)
  assert.equal(applyHousingRuleChange(DEFAULT_HOUSING_RULE, { accessibleReserveBeds: 11 }).ok, false)
  assert.equal(applyHousingRuleChange(DEFAULT_HOUSING_RULE, { accessibleReserveBeds: 1.5 }).ok, false)
  assert.equal(applyHousingRuleChange(DEFAULT_HOUSING_RULE, { accessibleReserveBeds: 4 }).rule.accessibleReserveBeds, 4)
  assert.equal(applyHousingRuleChange(DEFAULT_HOUSING_RULE, { unknown: 9 }).rule.accessibleReserveBeds, 2)
})

test('read handlers answer a student for themself and report open beds to anyone', () => {
  const handlers = createHousingReadHandlers(service)
  assert.equal(handlers['highered.housing.assignment']({ subject: placed.studentId }).found, true)
  assert.equal(handlers['highered.housing.assignment']({ subject: 'S0' }).found, false)
  assert.ok(handlers['highered.housing.available-rooms']({}).open >= 0)
})
