import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultDataset } from '@highered/synthetic-data'
import { DEFAULT_HOUSING_RULE, DEFAULT_ROOMMATE_RULE, advanceMaintenance, applyHousingRuleChange, applyRoommateRuleChange, compatibility, createHousingReadHandlers, createHousingService, crewLoad, maintenanceStatusView, maskSmallHousing, matchRoommates, scheduleMaintenance } from './index.js'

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

const pref = (studentId, over = {}) => ({ studentId, sleep: 'early', cleanliness: 4, guests: 'rarely', smokes: false, ...over })

test('a smoking mismatch is a hard condition no score outweighs', () => {
  const fit = compatibility(pref('S1'), pref('S2', { smokes: true }))
  assert.deepEqual(fit.hard, ['smoking'])
  assert.equal(fit.compatible, false)
  assert.equal(compatibility(pref('S1'), pref('S2')).score, 100)
})

test('the score weighs sleep, cleanliness and guests as the rule says', () => {
  const different = compatibility(pref('S1'), pref('S2', { sleep: 'late', cleanliness: 1, guests: 'often' }))
  assert.equal(different.score, 8)
  assert.equal(different.compatible, false)
  const sleepMatters = { ...DEFAULT_ROOMMATE_RULE, sleepWeight: 5, cleanlinessWeight: 1, guestsWeight: 1 }
  assert.ok(compatibility(pref('S1'), pref('S2', { sleep: 'late' }), sleepMatters).score < compatibility(pref('S1'), pref('S2', { sleep: 'late' })).score)
  assert.equal(compatibility(pref('S1'), pref('S2', { sleep: 'flexible' })).score > 80, true)
})

test('matching pairs each student once, best first, and leaves the rest for the office', () => {
  const result = matchRoommates([pref('S3', { sleep: 'late' }), pref('S1'), pref('S2'), pref('S4', { smokes: true }), pref('S5', { needsAccessibleRoom: true }), { studentId: 'S6' }])
  assert.deepEqual(result.pairs.map((pair) => [pair.a, pair.b]), [['S1', 'S2']])
  assert.deepEqual(result.unmatched.sort(), ['S3', 'S4', 'S5'])
  assert.equal(result.skipped, 1)
  assert.deepEqual(matchRoommates([pref('S1'), pref('S2')]), matchRoommates([pref('S2'), pref('S1')]))
  assert.deepEqual(matchRoommates([pref('S1', { needsAccessibleRoom: true }), pref('S2', { needsAccessibleRoom: true })]).pairs.length, 1)
})

test('the matching rule stays inside its limits', () => {
  assert.equal(applyRoommateRuleChange(DEFAULT_ROOMMATE_RULE, { sleepWeight: 0 }).ok, false)
  assert.equal(applyRoommateRuleChange(DEFAULT_ROOMMATE_RULE, { minScore: 95 }).ok, false)
  assert.equal(applyRoommateRuleChange(DEFAULT_ROOMMATE_RULE, { minScore: 40.5 }).ok, false)
  assert.equal(applyRoommateRuleChange(DEFAULT_ROOMMATE_RULE, { minScore: 80 }).rule.minScore, 80)
})

const crews = [{ id: 'C1', name: 'Plumbing A', trade: 'plumbing', dailyCapacity: 1 }, { id: 'C2', name: 'Electric', trade: 'electrical', dailyCapacity: 2 }]
const request = (over = {}) => ({ id: 'M1', trade: 'plumbing', status: 'approved', ...over })
const when = { at: '2026-10-20T08:00:00Z', by: 'E1' }

test('an approved request gets a crew and a day, and the history keeps the change', () => {
  const result = scheduleMaintenance(request(), { crewId: 'C1', day: '2026-10-22', ...when }, crews)
  assert.equal(result.ok, true)
  assert.equal(result.request.status, 'scheduled')
  assert.equal(result.request.history.length, 1)
  assert.deepEqual(maintenanceStatusView(result.request), { id: 'M1', status: 'scheduled', scheduledFor: '2026-10-22', lastChangedAt: '2026-10-20T08:00:00Z' })
})

test('a crew takes its own trade, within capacity, on a day that is not past', () => {
  const schedule = (crewId, day = '2026-10-22', booked = []) => scheduleMaintenance(request(), { crewId, day, ...when }, crews, booked)
  assert.match(schedule('C2').errors[0], /does not take plumbing/)
  assert.match(schedule('C1', '2026-10-22', [{ id: 'M2', crewId: 'C1', scheduledFor: '2026-10-22' }]).errors.join(' '), /full/)
  assert.equal(schedule('C1', '2026-10-23', [{ id: 'M2', crewId: 'C1', scheduledFor: '2026-10-22' }]).ok, true)
  assert.equal(schedule('C1', '2026-10-01').ok, false)
  assert.equal(schedule('C9').ok, false)
  assert.equal(schedule('C1', 'tomorrow').ok, false)
  assert.equal(scheduleMaintenance(request({ status: 'completed' }), { crewId: 'C1', day: '2026-10-22', ...when }, crews).ok, false)
  assert.equal(scheduleMaintenance(request(), { crewId: 'C1', day: '2026-10-22', at: when.at }, crews).ok, false)
})

test('work moves one step at a time and a finished job does not reopen', () => {
  const scheduled = scheduleMaintenance(request(), { crewId: 'C1', day: '2026-10-22', ...when }, crews).request
  const started = advanceMaintenance(scheduled, { to: 'in-progress', ...when })
  assert.equal(started.ok, true)
  assert.equal(advanceMaintenance(scheduled, { to: 'completed', ...when }).ok, false)
  const done = advanceMaintenance(started.request, { to: 'completed', ...when }).request
  assert.equal(done.history.length, 3)
  assert.equal(advanceMaintenance(done, { to: 'in-progress', ...when }).ok, false)
  assert.equal(advanceMaintenance(scheduled, { to: 'unknown', ...when }).ok, false)
  assert.equal(advanceMaintenance(request(), { to: 'scheduled', ...when }).ok, false)
  assert.equal(advanceMaintenance(scheduled, { to: 'cancelled', at: when.at }).ok, false)
})

test('crew load counts booked jobs for a day against capacity', () => {
  const jobs = [{ crewId: 'C1', scheduledFor: '2026-10-22', status: 'scheduled' }, { crewId: 'C1', scheduledFor: '2026-10-22', status: 'completed' }, { crewId: 'C2', scheduledFor: '2026-10-22', status: 'in-progress' }]
  assert.deepEqual(crewLoad(jobs, crews, '2026-10-22'), [{ crewId: 'C1', trade: 'plumbing', booked: 1, capacity: 1, full: true }, { crewId: 'C2', trade: 'electrical', booked: 1, capacity: 2, full: false }])
})

const prefs = [
  { studentId: 'S1', sleep: 'early', cleanliness: 4, guests: 'rarely', smokes: false },
  { studentId: 'S2', sleep: 'early', cleanliness: 4, guests: 'rarely', smokes: false },
  { studentId: 'S3', sleep: 'late', cleanliness: 1, guests: 'often', smokes: true },
]
const MATCHES = 'highered.housing.roommate-matches'
const MAINT = 'highered.housing.maintenance-status'
const coordinator = { roles: ['housing-coordinator'] }

test('roommate matches are read for the housing coordinator only and say so when no preferences are recorded', () => {
  assert.deepEqual(createHousingReadHandlers(service)[MATCHES].roles, ['housing-coordinator'])
  assert.equal(createHousingReadHandlers(service)[MATCHES].run().found, false)
  const answer = handlersWith({ roommatePreferences: prefs })[MATCHES].run()
  assert.equal(answer.found, true)
  assert.deepEqual(answer.pairs.map((pair) => [pair.a, pair.b]), [['S1', 'S2']])
  assert.equal(answer.unmatched, 1)
  assert.doesNotMatch(JSON.stringify(answer), /"(sleep|cleanliness|smokes|guests)"/, 'the answer holds scores and ids, not habits')
})

test('the roommate rule given to the service decides who is paired', () => {
  const strict = createHousingReadHandlers(createHousingService({ ...dataset, tables: { ...dataset.tables, roommatePreferences: prefs } }, { roommateRule: { ...DEFAULT_ROOMMATE_RULE, minScore: 90 } }))
  assert.equal(strict[MATCHES].run().rule.minScore, 90)
})

test('a student reads only their own decided repairs; a coordinator reads a day crew load', () => {
  const requests = [
    { id: 'M1', studentId: 'S1', trade: 'plumbing', status: 'scheduled', crewId: 'C1', scheduledFor: '2026-11-10', history: [{ status: 'scheduled', at: '2026-11-06T10:00:00Z', by: 'staff-1' }] },
    { id: 'M2', studentId: 'S2', trade: 'plumbing', status: 'approved', history: [] },
  ]
  const crews = [{ id: 'C1', name: 'Plumbing A', trade: 'plumbing', dailyCapacity: 1 }]
  const handlers = handlersWith({ maintenanceRequests: requests, maintenanceCrews: crews })
  const own = handlers[MAINT]({ subject: 'S1', actor: { id: 'S1', roles: ['student'] }, query: { day: '2026-11-10' } })
  assert.equal(own.found, true)
  assert.deepEqual(own.requests.map((item) => item.id), ['M1'], 'a student never receives the crew load or another request')
  assert.equal('crews' in own, false)
  const load = handlers[MAINT]({ subject: 'S9', actor: coordinator, query: { day: '2026-11-10' } })
  assert.deepEqual(load.crews, [{ crewId: 'C1', trade: 'plumbing', booked: 1, capacity: 1, full: true }])
  assert.equal(handlers[MAINT]({ subject: 'S9', actor: { roles: ['student'] }, query: {} }).found, false)
  assert.equal(createHousingReadHandlers(service)[MAINT]({ subject: 'S1', actor: {}, query: {} }).found, false)
})
