import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_PARKING_RULE, applyParkingRuleChange, createParkingPermitView, createParkingReadHandlers, lotAvailability } from './index.js'

const view = createParkingPermitView()
const [permit] = view.tables.parkingPermits

test('a student sees their permit with the lot it is for', () => {
  const rows = view.permitsFor(permit.studentId)
  assert.ok(rows.length > 0)
  assert.match(rows[0].lot, /\S/)
  assert.deepEqual(view.permitsFor('S0'), [])
})

test('a lower threshold calls at least as many lots crowded', () => {
  assert.ok(view.availability({ crowdedPct: 70 }).crowded >= view.availability({ crowdedPct: 100 }).crowded)
  const lots = [{ id: 'a', name: 'A', capacity: 100, permitType: 'x', occupancyPct: 90 }]
  assert.equal(lotAvailability(lots, { crowdedPct: 90 }).lots[0].crowded, true)
  assert.equal(lotAvailability(lots, { crowdedPct: 91 }).lots[0].crowded, false)
  assert.equal(lotAvailability(lots).lots[0].spacesLeft, 10)
})

test('the permit summary is counts only', () => {
  assert.doesNotMatch(JSON.stringify(view.permitSummary()), /S1\d{6}|PERMIT-/)
})

test('the crowded threshold stays between seventy and one hundred whole percent', () => {
  assert.equal(applyParkingRuleChange(DEFAULT_PARKING_RULE, { crowdedPct: 69 }).ok, false)
  assert.equal(applyParkingRuleChange(DEFAULT_PARKING_RULE, { crowdedPct: 101 }).ok, false)
  assert.equal(applyParkingRuleChange(DEFAULT_PARKING_RULE, { crowdedPct: 85.5 }).ok, false)
  assert.equal(applyParkingRuleChange(DEFAULT_PARKING_RULE, { crowdedPct: 80 }).rule.crowdedPct, 80)
})

test('read handlers answer for the subject and list lots to anyone', () => {
  const handlers = createParkingReadHandlers(view)
  assert.equal(handlers['highered.parking.permit']({ subject: permit.studentId }).found, true)
  assert.equal(handlers['highered.parking.permit']({ subject: 'S0' }).found, false)
  assert.ok(handlers['highered.parking.availability']({}).lots.length > 0)
})
