import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultDataset } from '@highered/synthetic-data'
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

const dataset = defaultDataset()
const handlersWith = (extra) => createHousingReadHandlers(createHousingService({ ...dataset, tables: { ...dataset.tables, ...extra } }))
const resident = dataset.tables.housingAssignments[0].studentId
const home = (() => {
  const row = dataset.tables.housingAssignments.find((item) => item.studentId === resident)
  const room = dataset.tables.housingRooms.find((item) => item.id === row.roomId)
  return { buildingId: room.buildingId, floor: room.floor, building: dataset.tables.housingBuildings.find((item) => item.id === room.buildingId).name }
})()
const PRIVATE = { email: 'ra.private@example.edu', phone: '412-555-0100', carrier: 'UPS', tracking: '1Z999AA10123456784', sender: 'Pharmacy Direct', contents: 'prescription' }
const RA = 'highered.housing.resident-assistant'
const PKG = 'highered.housing.package-status'

test('with no resident assistant or package data the handlers say so and invent nothing', () => {
  const handlers = createHousingReadHandlers(service)
  for (const id of [RA, PKG]) {
    const answer = handlers[id]({ subject: resident })
    assert.equal(answer.found, false, id)
    assert.match(answer.message, /not recorded/)
    assert.deepEqual(Object.keys(answer).sort(), ['found', 'message'])
    assert.equal(handlers[id]({ subject: 'S0' }).message, 'No housing assignment is on file for this person.')
  }
})

test('the resident assistant is the one for the student\u2019s own floor, as a name and how to reach them', () => {
  const rows = [
    { buildingId: home.buildingId, floor: home.floor, name: 'Priya N.', reach: 'Hall desk, evenings', ...PRIVATE },
    { buildingId: home.buildingId, floor: home.floor + 5, name: 'Another Floor', reach: 'x' },
    { buildingId: 'B-other', floor: home.floor, name: 'Another Hall', reach: 'x' },
  ]
  const answer = handlersWith({ residentAssistants: rows })[RA]({ subject: resident })
  assert.equal(answer.found, true)
  assert.deepEqual(answer.assistants, [{ name: 'Priya N.', building: home.building, floor: home.floor, reach: 'Hall desk, evenings' }])
  for (const secret of [PRIVATE.email, PRIVATE.phone, 'Another']) assert.equal(JSON.stringify(answer).includes(secret), false, secret)
  const empty = handlersWith({ residentAssistants: [] })[RA]({ subject: resident })
  assert.equal(empty.found, false)
  assert.match(empty.message, /No resident assistant is listed/)
})

test('a package answer is where to collect it, how long it has waited and its state, and nothing about its sender or contents', () => {
  const asOf = Date.parse(dataset.meta.asOf)
  const day = (days) => new Date(asOf - days * 86400000).toISOString()
  const rows = [
    { id: 'P1', studentId: resident, buildingId: home.buildingId, arrivedAt: day(3), ...PRIVATE },
    { id: 'P2', studentId: resident, buildingId: home.buildingId, arrivedAt: day(9), pickedUpAt: day(8), ...PRIVATE },
    { id: 'P3', studentId: 'someone-else', buildingId: home.buildingId, arrivedAt: day(1) },
    { id: 'P4', studentId: resident, buildingId: home.buildingId, arrivedAt: 'yesterday' },
  ]
  const answer = handlersWith({ packages: rows })[PKG]({ subject: resident })
  assert.equal(answer.found, true)
  assert.equal(answer.waiting, 1)
  assert.deepEqual(answer.packages.map((item) => item.id), ['P1', 'P2'], 'newest first, this student only, an unreadable date ignored')
  assert.deepEqual(answer.packages[0], { id: 'P1', status: 'waiting', arrivedAt: day(3), pickedUpAt: null, collectAt: `Front desk, ${home.building}`, daysWaiting: 3 })
  assert.equal(answer.packages[1].status, 'picked-up')
  assert.equal(answer.packages[1].daysWaiting, null)
  for (const secret of Object.values(PRIVATE)) assert.equal(JSON.stringify(answer).includes(secret), false, secret)
  const none = handlersWith({ packages: [rows[2]] })[PKG]({ subject: resident })
  assert.match(none.message, /No package has arrived/)
})

test('reading changes nothing', () => {
  const residentAssistants = [{ buildingId: home.buildingId, floor: home.floor, name: 'Priya N.', reach: 'Hall desk' }]
  const packages = [{ id: 'P1', studentId: resident, buildingId: home.buildingId, arrivedAt: dataset.meta.asOf }]
  const before = JSON.stringify([residentAssistants, packages])
  const handlers = handlersWith({ residentAssistants, packages })
  handlers[RA]({ subject: resident }).assistants.push({ name: 'forged' })
  handlers[PKG]({ subject: resident }).packages.length = 0
  assert.equal(JSON.stringify([residentAssistants, packages]), before)
})
