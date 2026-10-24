import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'

export const HOUSING_WORKSPACE_ID = 'dorms'

/** Counts below this are shown as a floor so a small group cannot be picked out. */
export const SMALL_HOUSING_COUNT = 5
export const maskSmallHousing = (count) => (count > 0 && count < SMALL_HOUSING_COUNT ? `fewer than ${SMALL_HOUSING_COUNT}` : count)

/** Accessible beds kept back from general assignment until students who need them have been placed. */
export const DEFAULT_HOUSING_RULE = Object.freeze({ accessibleReserveBeds: 2 })
export const HOUSING_RULE_LIMITS = Object.freeze({ accessibleReserveBeds: Object.freeze({ min: 0, max: 10 }) })

export const validateHousingRule = (rule) => {
  const { min, max } = HOUSING_RULE_LIMITS.accessibleReserveBeds
  return !Number.isInteger(rule?.accessibleReserveBeds) || rule.accessibleReserveBeds < min || rule.accessibleReserveBeds > max
    ? [`The accessible reserve is between ${min} and ${max} whole beds.`]
    : []
}

export const applyHousingRuleChange = (current, patch = {}) => {
  const next = { ...current, ...Object.fromEntries(Object.entries(patch).filter(([key]) => key in current)) }
  const errors = validateHousingRule(next)
  return errors.length ? { ok: false, errors } : { ok: true, rule: Object.freeze(next) }
}

export const createHousingService = (dataset = defaultDataset()) => {
  const base = createServiceFacade(HOUSING_WORKSPACE_ID, dataset)
  const { housingBuildings, housingRooms, housingAssignments } = base.tables
  const asOf = Date.parse(dataset.meta?.asOf ?? new Date().toISOString())
  const placeOf = (studentId) => {
    const row = housingAssignments.find((item) => item.studentId === studentId)
    const room = row && housingRooms.find((item) => item.id === row.roomId)
    const building = room && housingBuildings.find((item) => item.id === room.buildingId)
    return room && building ? { building, floor: room.floor } : null
  }
  const openBeds = (room) => Math.max(0, room.beds - room.occupied)

  return Object.freeze({
    ...base,
    /** Where one student lives. Roommates are a count: a name is shared by the roommate, not looked up. */
    assignmentFor: (studentId) => {
      const row = housingAssignments.find((item) => item.studentId === studentId)
      if (!row) return null
      const room = housingRooms.find((item) => item.id === row.roomId)
      const building = housingBuildings.find((item) => item.id === room?.buildingId)
      return {
        building: building?.name || 'Unknown', roomId: row.roomId, floor: room?.floor ?? null, bed: row.bed, status: row.status,
        moveInAt: row.moveInAt, moveInException: row.moveInException,
        roommates: housingAssignments.filter((item) => item.roomId === row.roomId && item.studentId !== studentId).length,
      }
    },
    /**
     * The resident assistant for one student's floor, from a `residentAssistants` table of { buildingId, floor, name,
     * reach } rows (`reach` is how to find them, such as the hall desk or office hours). The demonstration data has no
     * such table, so this is null until a college publishes one. A name and how to reach them: no personal email or phone
     * is returned, however a row was loaded.
     */
    residentAssistantsFor: (studentId) => {
      const rows = base.tables.residentAssistants
      if (!Array.isArray(rows)) return null
      const place = placeOf(studentId)
      if (!place) return []
      return rows.filter((row) => row.buildingId === place.building.id && (row.floor === undefined || row.floor === null || row.floor === place.floor))
        .map((row) => ({ name: String(row.name ?? '').slice(0, 80), building: place.building.name, floor: place.floor, reach: typeof row.reach === 'string' ? row.reach.slice(0, 160) : null }))
        .filter((row) => row.name)
    },
    /**
     * Packages waiting for one student, from a `packages` table of { id, studentId, buildingId, arrivedAt, pickedUpAt }
     * rows. Null until a college publishes one. Where to collect it and how long it has waited: never the sender, the
     * carrier, a tracking number or what is inside.
     */
    packagesFor: (studentId) => {
      const rows = base.tables.packages
      if (!Array.isArray(rows)) return null
      return rows.filter((row) => row.studentId === studentId && Number.isFinite(Date.parse(row.arrivedAt)))
        .sort((a, b) => Date.parse(b.arrivedAt) - Date.parse(a.arrivedAt))
        .map((row) => {
          const building = housingBuildings.find((item) => item.id === row.buildingId)
          const waiting = !row.pickedUpAt
          return {
            id: row.id, status: waiting ? 'waiting' : 'picked-up', arrivedAt: row.arrivedAt, pickedUpAt: row.pickedUpAt ?? null,
            collectAt: building ? `Front desk, ${building.name}` : null,
            daysWaiting: waiting ? Math.max(0, Math.floor((asOf - Date.parse(row.arrivedAt)) / 86400000)) : null,
          }
        })
    },
    /** Open beds, with the accessible reserve held back from the general count. */
    availability: (rule = DEFAULT_HOUSING_RULE) => {
      const open = housingRooms.reduce((sum, room) => sum + openBeds(room), 0)
      const openAccessible = housingRooms.filter((room) => room.accessible).reduce((sum, room) => sum + openBeds(room), 0)
      return {
        beds: housingRooms.reduce((sum, room) => sum + room.beds, 0),
        open,
        openAccessible,
        reserve: rule.accessibleReserveBeds,
        reserveShort: Math.max(0, rule.accessibleReserveBeds - openAccessible),
        generalOpen: open - openAccessible + Math.max(0, openAccessible - rule.accessibleReserveBeds),
        byBuilding: housingBuildings.map((building) => ({
          name: building.name, kind: building.kind,
          open: housingRooms.filter((room) => room.buildingId === building.id).reduce((sum, room) => sum + openBeds(room), 0),
        })),
      }
    },
    /** Counts only: who needs an accessible room, and which arrival exceptions are set. */
    arrivals: () => {
      const byException = {}
      for (const row of housingAssignments) if (row.moveInException) byException[row.moveInException] = (byException[row.moveInException] || 0) + 1
      return {
        assigned: housingAssignments.filter((row) => row.status === 'assigned').length,
        needAccessibleRoom: maskSmallHousing(housingAssignments.filter((row) => row.needsAccessibleRoom).length),
        arrivalExceptions: Object.fromEntries(Object.entries(byException).map(([key, count]) => [key, maskSmallHousing(count)])),
      }
    },
  })
}

/** A student reads their own placement; the platform limits staff to a stated reason. */
export const createHousingReadHandlers = (service = createHousingService()) => Object.freeze({
  'highered.housing.assignment': ({ subject }) => {
    const found = service.assignmentFor(subject)
    return found ? { found: true, ...found } : { found: false, message: 'No housing assignment is on file for this person.' }
  },
  'highered.housing.available-rooms': () => {
    const { open, generalOpen, byBuilding } = service.availability()
    return { open, generalOpen, byBuilding }
  },
  /** A student reads about their own floor and their own packages; the platform limits staff to a stated reason. Reads only. */
  'highered.housing.resident-assistant': ({ subject }) => {
    if (!service.assignmentFor(subject)) return { found: false, message: 'No housing assignment is on file for this person.' }
    const assistants = service.residentAssistantsFor(subject)
    if (!assistants) return { found: false, message: 'Resident assistants are not recorded in the data yet, so there is nothing to show.' }
    if (!assistants.length) return { found: false, message: 'No resident assistant is listed for your floor.' }
    return { found: true, assistants }
  },
  'highered.housing.package-status': ({ subject }) => {
    if (!service.assignmentFor(subject)) return { found: false, message: 'No housing assignment is on file for this person.' }
    const packages = service.packagesFor(subject)
    if (!packages) return { found: false, message: 'Packages are not recorded in the data yet, so there is nothing to show.' }
    if (!packages.length) return { found: false, message: 'No package has arrived for this person.' }
    return { found: true, waiting: packages.filter((item) => item.status === 'waiting').length, packages: packages.slice(0, 20) }
  },
})
