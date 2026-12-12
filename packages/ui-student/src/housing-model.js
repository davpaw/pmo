/**
 * The dorm selection screen's data as pure functions. Residences, their kind and how many beds are open come from the
 * dorms read `highered.housing.available-rooms` (byBuilding: name, kind, open); where one student lives comes from
 * `highered.housing.assignment`. The demo has no platform, so it keeps a fixture in the same shape as that read, and every
 * function below takes the read's shape, never a list of its own. A student is shown a band, never a bed count, and never
 * anything about the accessible reserve. A housing choice is a request, not a room assignment.
 */
export const AVAILABLE_UNIT = 'highered.housing.available-rooms'
export const ASSIGNMENT_UNIT = 'highered.housing.assignment'
export const REQUEST_UNIT = 'highered.housing.housing-request'
/** Fewer open beds than this is Limited; none is Waitlist. Matches the dorms rule that a small count is not shown. */
export const LIMITED_BELOW = 5

/** The demo's stand-in for the dorms read: the same fields, invented residences, labelled as fixture data on screen. */
export const DEMO_AVAILABLE_ROOMS = Object.freeze({
  byBuilding: Object.freeze([
    Object.freeze({ name: 'Oak Hall', kind: 'first-year', open: 12 }),
    Object.freeze({ name: 'Elm House', kind: 'first-year', open: 3 }),
    Object.freeze({ name: 'River Court', kind: 'upper', open: 9 }),
    Object.freeze({ name: 'Cedar Lodge', kind: 'upper', open: 0 }),
  ]),
})

/** A stable id a request can carry, made from the residence's name. The same name always gives the same id. */
export const residenceId = (name) => String(name).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64)

export const bandOf = (open) => (!Number.isFinite(open) || open <= 0 ? 'waitlist' : open < LIMITED_BELOW ? 'limited' : 'available')

/** The residences in a read, as { id, name, kind, band }. A count never leaves this function; a malformed row is dropped. */
export const residencesFromRead = (read) => {
  const rows = Array.isArray(read?.byBuilding) ? read.byBuilding : []
  const seen = new Set()
  return rows.flatMap((row) => {
    if (typeof row?.name !== 'string' || !row.name.trim()) return []
    const id = residenceId(row.name)
    if (!id || seen.has(id)) return []
    seen.add(id)
    return [{ id, name: row.name.trim(), kind: typeof row.kind === 'string' ? row.kind : '', band: bandOf(row.open) }]
  })
}

export const DEMO_RESIDENCES = Object.freeze(residencesFromRead(DEMO_AVAILABLE_ROOMS).map((residence) => Object.freeze(residence)))

const held = (state, id) => { const entry = state?.resources?.[id]; return entry?.status === 'loaded' || entry?.data ? (entry.data?.data ?? entry.data) : null }

/** Which residences this screen may show: the platform's read when connected, the demo fixture otherwise. */
export const residencesOf = (state) => (state?.resources ? residencesFromRead(held(state, AVAILABLE_UNIT)) : DEMO_RESIDENCES)

/** Where the student lives: their own room, floor and a count of roommates, or that nothing is assigned yet. */
export const assignmentOf = (state) => {
  const read = state?.resources ? held(state, ASSIGNMENT_UNIT) : null
  if (!read || read.found !== true) return { found: false }
  return { found: true, building: String(read.building ?? ''), floor: Number.isFinite(read.floor) ? read.floor : null, roomId: String(read.roomId ?? ''), roommates: Number.isFinite(read.roommates) ? read.roommates : 0, moveInAt: typeof read.moveInAt === 'string' ? read.moveInAt : null, status: String(read.status ?? '') }
}

/** The rank each residence has in a list of chosen ids (1 to 3), or 0. */
export const rankOf = (ranks, id) => (ranks ?? []).indexOf(id) + 1
