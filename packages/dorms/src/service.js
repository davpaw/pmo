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
})
