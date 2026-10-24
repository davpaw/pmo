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

  return Object.freeze({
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
  })
}

/** Space answers for the platform API. Reads only. */
export const createOperationsReadHandlers = (service) => Object.freeze({
  'highered.operations.space-availability': ({ query }) => {
    const answer = service.freeRooms(query ?? {})
    if (!answer.ok) return { found: false, message: answer.message, days: service.days }
    if (!answer.rooms.length) return { found: false, message: 'No room matching that is free of classes at that time.', checked: answer.total }
    return {
      found: true, rooms: answer.rooms, free: answer.free, busy: answer.busy, term: answer.term, basis: 'class timetable',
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
