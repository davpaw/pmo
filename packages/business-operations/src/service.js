/**
 * Read answers about campus space. The service takes the dataset it reads (`{ meta, tables }`, the shape the synthetic
 * dataset has) instead of importing one, so this package needs no dependency; `scripts/serve-platform.mjs` hands it
 * the data. Everything here is operational fact about rooms and buildings. No person, no instructor and no course is
 * ever in an answer.
 */
const DAYS = Object.freeze(['M', 'Tu', 'W', 'Th', 'F', 'Sa', 'Su'])
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/
const minutes = (value) => { const match = TIME.exec(String(value ?? '')); return match ? Number(match[1]) * 60 + Number(match[2]) : null }
const clip = (value, length) => (typeof value === 'string' ? value.slice(0, length) : null)
const FACILITY_STATES = Object.freeze(['open', 'closed', 'limited'])
const WORK_STATES = Object.freeze(['scheduled', 'active'])
const MAX_ROOMS = 50

export const createOperationsService = (dataset) => {
  if (!dataset?.tables || typeof dataset.tables !== 'object') throw new TypeError('createOperationsService needs the dataset it reads ({ meta, tables }).')
  const { rooms = [], sections = [] } = dataset.tables
  const term = dataset.meta?.catalog?.academicPeriod ?? null

  const service = Object.freeze({
    days: DAYS,
    /**
     * Rooms with no class meeting at that time, from the class timetable of the current term. Events and one-off bookings
     * are not in the timetable, so a free room here is free of classes only.
     * @returns {{ ok: true, rooms: object[], total: number, free: number, busy: number, term: string|null } | { ok: false, message: string }}
     */
    freeRooms: ({ day, start, end, building, minCapacity } = {}) => {
      const from = minutes(start)
      const to = minutes(end)
      if (!DAYS.includes(day) || from === null || to === null || to <= from) return { ok: false, message: `Say a day (${DAYS.join(', ')}) and a start and end time, for example day=Tu, start=10:00, end=11:30.` }
      const busy = new Set(sections
        .filter((section) => (!term || section.term === term) && section.modality === 'In person' && section.status !== 'cancelled' && section.roomId
          && section.meeting?.days?.includes(day) && section.meeting.start < to && from < section.meeting.end)
        .map((section) => section.roomId))
      const place = typeof building === 'string' ? building.trim().toLowerCase().slice(0, 80) : ''
      const seats = Number.isInteger(Number(minCapacity)) && Number(minCapacity) > 0 ? Number(minCapacity) : 0
      const wanted = rooms.filter((room) => (!place || String(room.building).toLowerCase() === place) && room.capacity >= seats)
      const free = wanted.filter((room) => !busy.has(room.id)).sort((a, b) => a.capacity - b.capacity || String(a.id).localeCompare(String(b.id)))
      return {
        ok: true, term, total: wanted.length, free: free.length, busy: wanted.length - free.length,
        rooms: free.slice(0, MAX_ROOMS).map((room) => ({ id: room.id, building: room.building, number: room.number, capacity: room.capacity })),
      }
    },
    /**
     * Whether each building is open and what work is scheduled or under way, from a `facilityStatus` table of
     * { building, status, hours, note } rows and a `maintenanceWork` table of { building, kind, status, startsAt, endsAt,
     * impact } rows. Null until a college publishes a status table. Who is doing the work is never returned.
     */
    facilities: ({ building } = {}) => {
      const statuses = dataset.tables.facilityStatus
      if (!Array.isArray(statuses)) return null
      const work = Array.isArray(dataset.tables.maintenanceWork) ? dataset.tables.maintenanceWork : []
      const place = typeof building === 'string' ? building.trim().toLowerCase().slice(0, 80) : ''
      return statuses.filter((row) => !place || String(row.building).toLowerCase() === place).map((row) => ({
        building: String(row.building),
        status: FACILITY_STATES.includes(row.status) ? row.status : 'limited',
        hours: clip(row.hours, 120),
        note: clip(row.note, 240),
        maintenance: work.filter((item) => item.building === row.building && WORK_STATES.includes(item.status))
          .sort((a, b) => String(a.startsAt).localeCompare(String(b.startsAt)))
          .map((item) => ({ kind: clip(item.kind, 80), status: item.status, startsAt: item.startsAt ?? null, endsAt: item.endsAt ?? null, impact: clip(item.impact, 200) })),
      }))
    },
    /**
     * The numbers and the exceptions an operations lead looks at first: how much space there is and how much is in use
     * at a time, which buildings are not fully open, which maintenance is running late or affecting classes, and which
     * rooms are booked twice. `now` (an ISO time) dates the maintenance checks; `day` and `time` (campus-local) pick
     * the moment for room use and may be left out. What the data does not record is named in `notRecorded`, never
     * shown as zero. No person, instructor or course is ever in the answer.
     * @returns {{ term: string|null, kpis: object, exceptions: object[], notRecorded: string[] }}
     */
    dashboard: ({ now, day, time } = {}) => {
      const current = sections.filter((item) => (!term || item.term === term) && item.modality === 'In person' && item.status !== 'cancelled' && item.roomId)
      const from = minutes(time)
      const until = from === null ? null : Math.min(from + 60, 23 * 60 + 59)
      const clockText = (value) => `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`
      const answer = DAYS.includes(day) && from !== null && until > from ? service.freeRooms({ day, start: time, end: clockText(until) }) : null
      const moment = answer?.ok ? answer : null
      const statuses = Array.isArray(dataset.tables.facilityStatus) ? dataset.tables.facilityStatus : null
      const work = Array.isArray(dataset.tables.maintenanceWork) ? dataset.tables.maintenanceWork : null
      const notRecorded = [...(statuses ? [] : ['facilityStatus']), ...(work ? [] : ['maintenanceWork'])]
      const exceptions = []
      const known = new Set(rooms.map((room) => room.id))
      const seen = new Map()
      for (const item of current) {
        if (!known.has(item.roomId)) { exceptions.push({ kind: 'unknown-room', severity: 'review', building: null, message: `Section ${item.id} is placed in a room that is not in the room list.` }); continue }
        for (const meetingDay of item.meeting?.days ?? []) {
          const key = `${item.roomId}|${meetingDay}`
          seen.set(key, [...(seen.get(key) ?? []), item])
        }
      }
      for (const [key, list] of seen) {
        const ordered = [...list].sort((a, b) => a.meeting.start - b.meeting.start)
        for (let index = 1; index < ordered.length; index += 1) {
          if (ordered[index].meeting.start < ordered[index - 1].meeting.end) {
            const [roomId, meetingDay] = key.split('|')
            const room = rooms.find((candidate) => candidate.id === roomId)
            exceptions.push({ kind: 'double-booked', severity: 'high', building: room?.building ?? null, message: `${roomId} is booked twice on ${meetingDay}: sections ${ordered[index - 1].id} and ${ordered[index].id} overlap.` })
          }
        }
      }
      for (const row of statuses ?? []) {
        if (row.status === 'closed') exceptions.push({ kind: 'building-closed', severity: 'high', building: String(row.building), message: `${row.building} is closed.` })
        else if (row.status !== 'open') exceptions.push({ kind: 'building-limited', severity: 'review', building: String(row.building), message: `${row.building} is open with limits.` })
      }
      const clock = Date.parse(now)
      for (const item of work ?? []) {
        if (!WORK_STATES.includes(item.status)) continue
        const late = Number.isFinite(clock) && Number.isFinite(Date.parse(item.endsAt)) && Date.parse(item.endsAt) < clock
        if (late) exceptions.push({ kind: 'maintenance-overdue', severity: 'high', building: String(item.building), message: `${clip(item.kind, 80) ?? 'Work'} at ${item.building} was due to end ${item.endsAt} and is still ${item.status}.` })
        else if (item.status === 'active' && item.impact) exceptions.push({ kind: 'maintenance-impact', severity: 'review', building: String(item.building), message: `${clip(item.kind, 80) ?? 'Work'} at ${item.building} is under way: ${clip(item.impact, 200)}` })
      }
      const order = { high: 0, review: 1 }
      exceptions.sort((a, b) => order[a.severity] - order[b.severity] || a.kind.localeCompare(b.kind) || String(a.building).localeCompare(String(b.building)))
      const count = (state) => (statuses ?? []).filter((row) => (FACILITY_STATES.includes(row.status) ? row.status : 'limited') === state).length
      return {
        term,
        kpis: {
          rooms: rooms.length,
          seats: rooms.reduce((total, room) => total + (Number(room.capacity) || 0), 0),
          inPersonSections: current.length,
          roomsInUse: moment ? moment.busy : null,
          roomsFree: moment ? moment.free : null,
          buildings: statuses ? { open: count('open'), limited: count('limited'), closed: count('closed') } : null,
          activeWork: work ? work.filter((item) => item.status === 'active').length : null,
        },
        exceptions,
        notRecorded,
      }
    },
  })
  return service
}

/** Space answers for the platform API. Reads only. */
export const createOperationsReadHandlers = (service) => Object.freeze({
  'highered.operations.space-availability': ({ query, includeRoomDetails = false }) => {
    const answer = service.freeRooms(query ?? {})
    if (!answer.ok) return { found: false, message: answer.message, days: service.days }
    if (!answer.rooms.length) return { found: false, message: 'No room matching that is free of classes at that time.', checked: answer.total }
    const facilities = new Map((includeRoomDetails ? service.facilities() ?? [] : []).map(row => [row.building, row]))
    return {
      found: true, rooms: includeRoomDetails ? answer.rooms.map(room => {
        const facility = facilities.get(room.building)
        return { ...room, hours: facility?.hours ?? null, maintenanceNotes: facility?.note ?? null }
      }) : answer.rooms, free: answer.free, busy: answer.busy, term: answer.term, basis: 'class timetable',
      notice: 'Based on the class timetable only; events and one-off bookings are not included.',
    }
  },
  'highered.operations.facility-status': ({ query }) => {
    const buildings = service.facilities({ building: query?.building })
    if (buildings === null) return { found: false, message: 'Building status is not recorded in the data yet, so there is nothing to show.' }
    if (!buildings.length) return { found: false, message: 'No building matches that.' }
    return { found: true, buildings, activeWork: buildings.reduce((total, item) => total + item.maintenance.filter((work) => work.status === 'active').length, 0) }
  },
})
