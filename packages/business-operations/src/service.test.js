import test from 'node:test'
import assert from 'node:assert/strict'
import { createOperationsReadHandlers, createOperationsService } from './index.js'

const SPACE = 'highered.operations.space-availability'
const FACILITY = 'highered.operations.facility-status'
const meeting = (days, start, end) => ({ days, start, end })
const section = (id, roomId, m, extra = {}) => ({ id, term: '2026-fall', courseId: 'SECRET101', instructorId: 'E-SECRET', modality: 'In person', status: 'open', roomId, meeting: m, ...extra })
const dataset = (tables = {}) => ({
  meta: { catalog: { academicPeriod: '2026-fall' } },
  tables: {
    rooms: [
      { id: 'A-101', building: 'Alpha Hall', number: '101', capacity: 20 },
      { id: 'A-102', building: 'Alpha Hall', number: '102', capacity: 60 },
      { id: 'B-201', building: 'Beta Hall', number: '201', capacity: 35 },
    ],
    sections: [
      section('S1', 'A-101', meeting(['Tu', 'Th'], 600, 690)), // 10:00-11:30
      section('S2', 'A-102', meeting(['M'], 600, 690)),
      section('S3', 'B-201', meeting(['Tu'], 690, 780)), // starts when S1 ends
      section('S4', 'A-102', meeting(['Tu'], 600, 690), { modality: 'Online' }),
      section('S5', 'B-201', meeting(['Tu'], 600, 690), { status: 'cancelled' }),
      section('S6', 'B-201', meeting(['Tu'], 600, 690), { term: '2025-fall' }),
    ],
    ...tables,
  },
})
const run = (id, tables, query) => createOperationsReadHandlers(createOperationsService(dataset(tables)))[id]({ query })
const ids = (answer) => answer.rooms.map((room) => room.id)

test('the service needs the dataset it reads', () => {
  assert.throws(() => createOperationsService(), TypeError)
  assert.throws(() => createOperationsService({}), TypeError)
})

test('rooms with a class at that time are not free; online, cancelled and other-term sections do not hold a room; back-to-back is free', () => {
  const tuesday = run(SPACE, {}, { day: 'Tu', start: '10:30', end: '11:00' })
  assert.equal(tuesday.found, true)
  assert.deepEqual(ids(tuesday), ['B-201', 'A-102'], 'smallest first; A-101 has S1, A-102 only has an online section, B-201 only a cancelled and an old-term one')
  assert.equal(tuesday.busy, 1)
  assert.equal(tuesday.free, 2)
  assert.equal(tuesday.basis, 'class timetable')
  assert.match(tuesday.notice, /events and one-off bookings are not included/)
  assert.equal(run(SPACE, {}, { day: 'Tu', start: '11:30', end: '12:00' }).rooms.some((room) => room.id === 'A-101'), true, 'S1 ended at 11:30')
  assert.equal(run(SPACE, {}, { day: 'Tu', start: '09:00', end: '10:00' }).rooms.some((room) => room.id === 'A-101'), true, 'S1 had not started')
  assert.equal(ids(run(SPACE, {}, { day: 'Tu', start: '11:00', end: '12:00' })).includes('B-201'), false, 'S3 meets 11:30 onward, which overlaps')
})

test('a building or a size narrows the answer, smallest room first, and nothing free says so', () => {
  assert.deepEqual(ids(run(SPACE, {}, { day: 'W', start: '10:00', end: '11:00' })), ['A-101', 'B-201', 'A-102'])
  assert.deepEqual(ids(run(SPACE, {}, { day: 'W', start: '10:00', end: '11:00', building: 'beta hall' })), ['B-201'])
  assert.deepEqual(ids(run(SPACE, {}, { day: 'W', start: '10:00', end: '11:00', minCapacity: '30' })), ['B-201', 'A-102'])
  const none = run(SPACE, {}, { day: 'M', start: '10:00', end: '11:00', building: 'Alpha Hall', minCapacity: '50' })
  assert.equal(none.found, false)
  assert.match(none.message, /free of classes/)
  assert.equal(none.checked, 1)
})

test('the free count is the real count even when the list is capped', () => {
  const rooms = Array.from({ length: 80 }, (_, index) => ({ id: `R-${String(index).padStart(3, '0')}`, building: 'Big Hall', number: String(index), capacity: 10 + index }))
  const big = { meta: { catalog: { academicPeriod: '2026-fall' } }, tables: { rooms, sections: [] } }
  const answer = createOperationsReadHandlers(createOperationsService(big))[SPACE]({ query: { day: 'M', start: '09:00', end: '10:00' } })
  assert.equal(answer.rooms.length, 50)
  assert.equal(answer.free, 80)
  assert.equal(answer.busy, 0)
})

test('without a usable day and time the answer says how to ask, and a bad one is not guessed at', () => {
  for (const query of [undefined, {}, { day: 'Tu' }, { day: 'Xx', start: '10:00', end: '11:00' }, { day: 'Tu', start: '25:00', end: '26:00' }, { day: 'Tu', start: '11:00', end: '10:00' }, { day: 'Tu', start: '10:00; DROP', end: '11:00' }]) {
    const answer = run(SPACE, {}, query)
    assert.equal(answer.found, false, JSON.stringify(query))
    assert.match(answer.message, /Say a day/)
    assert.deepEqual(answer.days, ['M', 'Tu', 'W', 'Th', 'F', 'Sa', 'Su'])
  }
})

test('a space answer is rooms and counts only, never a course, an instructor or a section', () => {
  const text = JSON.stringify(run(SPACE, {}, { day: 'W', start: '10:00', end: '11:00' }))
  for (const secret of ['SECRET101', 'E-SECRET', 'S1', 'courseId', 'instructor']) assert.equal(text.includes(secret), false, secret)
  assert.deepEqual(Object.keys(run(SPACE, {}, { day: 'W', start: '10:00', end: '11:00' }).rooms[0]).sort(), ['building', 'capacity', 'id', 'number'])
})

const FACILITIES = [
  { building: 'Alpha Hall', status: 'open', hours: '7:00-22:00', note: 'Main entrance only after 18:00' },
  { building: 'Beta Hall', status: 'closed', hours: null, note: 'Closed for a water leak', crew: 'Acme Plumbing' },
]
const WORK = [
  { building: 'Beta Hall', kind: 'Water main repair', status: 'active', startsAt: '2026-10-18T08:00:00.000Z', endsAt: '2026-10-20T20:00:00.000Z', impact: 'Floors 1-2 closed', contractor: 'Acme Plumbing', workOrder: 'WO-9981', technician: 'J. Rivera' },
  { building: 'Beta Hall', kind: 'Painting', status: 'scheduled', startsAt: '2026-11-01T08:00:00.000Z', endsAt: '2026-11-02T20:00:00.000Z' },
  { building: 'Beta Hall', kind: 'Old repair', status: 'completed', startsAt: '2026-01-01T08:00:00.000Z' },
  { building: 'Alpha Hall', kind: 'Lighting', status: 'completed' },
]

test('with no building status data the handler says so and invents nothing', () => {
  const answer = run(FACILITY, {}, {})
  assert.equal(answer.found, false)
  assert.match(answer.message, /not recorded/)
  assert.deepEqual(Object.keys(answer).sort(), ['found', 'message'])
})

test('a building answer is its state, hours and note, with active and scheduled work soonest first, and no one who is doing it', () => {
  const answer = run(FACILITY, { facilityStatus: FACILITIES, maintenanceWork: WORK }, {})
  assert.equal(answer.found, true)
  assert.deepEqual(answer.buildings.map((item) => [item.building, item.status]), [['Alpha Hall', 'open'], ['Beta Hall', 'closed']])
  assert.deepEqual(answer.buildings[1].maintenance.map((item) => item.kind), ['Water main repair', 'Painting'], 'completed work is not shown')
  assert.equal(answer.buildings[0].maintenance.length, 0)
  assert.equal(answer.activeWork, 1)
  const text = JSON.stringify(answer)
  for (const secret of ['Acme Plumbing', 'WO-9981', 'J. Rivera']) assert.equal(text.includes(secret), false, secret)
  assert.deepEqual(Object.keys(answer.buildings[1].maintenance[0]).sort(), ['endsAt', 'impact', 'kind', 'startsAt', 'status'])
})

test('one building can be asked for, an unknown one is said not to match, and an odd state is shown as limited', () => {
  const tables = { facilityStatus: [...FACILITIES, { building: 'Gamma Hall', status: 'on fire' }], maintenanceWork: WORK }
  assert.deepEqual(run(FACILITY, tables, { building: 'beta hall' }).buildings.map((item) => item.building), ['Beta Hall'])
  assert.equal(run(FACILITY, tables, { building: 'Nowhere Hall' }).found, false)
  assert.equal(run(FACILITY, tables, { building: 'Gamma Hall' }).buildings[0].status, 'limited')
})

test('reading changes nothing', () => {
  const data = dataset({ facilityStatus: structuredClone(FACILITIES), maintenanceWork: structuredClone(WORK) })
  const before = JSON.stringify(data)
  const handlers = createOperationsReadHandlers(createOperationsService(data))
  handlers[SPACE]({ query: { day: 'Tu', start: '10:00', end: '11:00' } }).rooms.length = 0
  const facility = handlers[FACILITY]({ query: {} })
  facility.buildings[1].maintenance.length = 0
  facility.buildings.length = 0
  assert.equal(JSON.stringify(data), before)
})

const BOARD_TABLES = {
  facilityStatus: [
    { building: 'Alpha Hall', status: 'open' },
    { building: 'Beta Hall', status: 'closed', note: 'Water main' },
    { building: 'Gamma Hall', status: 'limited' },
  ],
  maintenanceWork: [
    { building: 'Alpha Hall', kind: 'Elevator service', status: 'active', startsAt: '2026-10-18T08:00:00Z', endsAt: '2026-10-20T08:00:00Z', impact: 'Ground floor only', crew: 'E-SECRET' },
    { building: 'Beta Hall', kind: 'Pipe repair', status: 'active', startsAt: '2026-10-10T08:00:00Z', endsAt: '2026-10-17T08:00:00Z' },
    { building: 'Gamma Hall', kind: 'Painting', status: 'done', startsAt: '2026-10-01T08:00:00Z', endsAt: '2026-10-02T08:00:00Z', impact: 'None' },
  ],
}
const NOW = '2026-10-18T14:00:00Z'

test('the dashboard counts space and room use at the chosen time', () => {
  const board = createOperationsService(dataset()).dashboard({ now: NOW, day: 'Tu', time: '10:00' })
  assert.equal(board.term, '2026-fall')
  assert.equal(board.kpis.rooms, 3)
  assert.equal(board.kpis.seats, 115)
  assert.equal(board.kpis.inPersonSections, 3, 'online, cancelled and other-term sections are not counted')
  assert.equal(board.kpis.roomsInUse, 1, 'only A-101 has a class from 10:00 to 11:00 on Tuesday')
  assert.equal(board.kpis.roomsFree, 2)
})

test('without a time the room-use figures are null, not zero', () => {
  const board = createOperationsService(dataset()).dashboard({ now: NOW })
  assert.equal(board.kpis.roomsInUse, null)
  assert.equal(board.kpis.roomsFree, null)
  assert.equal(createOperationsService(dataset()).dashboard({ day: 'Xx', time: '10:00' }).kpis.roomsFree, null)
})

test('without facility tables the dashboard says what is not recorded and shows no building figures', () => {
  const board = createOperationsService(dataset()).dashboard({ now: NOW })
  assert.deepEqual(board.notRecorded, ['facilityStatus', 'maintenanceWork'])
  assert.equal(board.kpis.buildings, null)
  assert.equal(board.kpis.activeWork, null)
  assert.deepEqual(board.exceptions, [])
})

test('closed and limited buildings, late and impactful maintenance become exceptions, worst first', () => {
  const board = createOperationsService(dataset(BOARD_TABLES)).dashboard({ now: NOW })
  assert.deepEqual(board.notRecorded, [])
  assert.deepEqual(board.kpis.buildings, { open: 1, limited: 1, closed: 1 })
  assert.equal(board.kpis.activeWork, 2)
  assert.deepEqual(board.exceptions.map((item) => [item.kind, item.severity, item.building]), [
    ['building-closed', 'high', 'Beta Hall'],
    ['maintenance-overdue', 'high', 'Beta Hall'],
    ['building-limited', 'review', 'Gamma Hall'],
    ['maintenance-impact', 'review', 'Alpha Hall'],
  ])
})

test('a room booked twice, or a section in an unlisted room, is an exception', () => {
  const tables = { sections: [
    section('S1', 'A-101', meeting(['Tu'], 600, 690)),
    section('S2', 'A-101', meeting(['Tu'], 660, 720)),
    section('S3', 'A-102', meeting(['Tu'], 600, 660)),
    section('S4', 'A-102', meeting(['Tu'], 660, 720)),
    section('S5', 'Z-999', meeting(['M'], 600, 660)),
  ] }
  const board = createOperationsService(dataset(tables)).dashboard({ now: NOW })
  assert.deepEqual(board.exceptions.map((item) => item.kind), ['double-booked', 'unknown-room'])
  assert.match(board.exceptions[0].message, /A-101/)
})

test('the dashboard never names a person, instructor or course', () => {
  const text = JSON.stringify(createOperationsService(dataset(BOARD_TABLES)).dashboard({ now: NOW, day: 'Tu', time: '10:00' }))
  assert.doesNotMatch(text, /E-SECRET|SECRET101/)
})
