import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'
import { CAMPUS_RULE_LIMITS, DEFAULT_CAMPUS_RULES } from '../../../src/contracts/campus-policies.js'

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

/**
 * Roommate matching as a rule, not a guess. Two students are compatible when no hard condition is broken and their
 * weighted score reaches `minScore`. The weights say how much each habit counts; they are limited so no habit can be
 * switched off or made to decide alone.
 */
export const DEFAULT_ROOMMATE_RULE = DEFAULT_CAMPUS_RULES.roommate
export const ROOMMATE_RULE_LIMITS = CAMPUS_RULE_LIMITS.roommate
export const SLEEP_HABITS = Object.freeze(['early', 'flexible', 'late'])
export const GUEST_HABITS = Object.freeze(['rarely', 'sometimes', 'often'])

export const validateRoommateRule = (rule) => Object.entries(ROOMMATE_RULE_LIMITS)
  .filter(([key, { min, max }]) => !Number.isInteger(rule?.[key]) || rule[key] < min || rule[key] > max)
  .map(([key, { min, max }]) => `${key} is a whole number from ${min} to ${max}.`)

export const applyRoommateRuleChange = (current, patch = {}) => {
  const next = { ...current, ...Object.fromEntries(Object.entries(patch).filter(([key]) => key in current)) }
  const errors = validateRoommateRule(next)
  return errors.length ? { ok: false, errors } : { ok: true, rule: Object.freeze(next) }
}

const closeness = (first, second, order) => {
  if (first === 'flexible' || second === 'flexible') return 0.75
  return 1 - Math.abs(order.indexOf(first) - order.indexOf(second)) / (order.length - 1)
}

/**
 * A preference is { studentId, sleep, cleanliness (1 to 5), guests, smokes, needsAccessibleRoom }. A mismatch on smoking
 * is a hard condition and no score outweighs it. The answer carries a score and the names of broken conditions, never the
 * other student's answers.
 */
export const compatibility = (first, second, rule = DEFAULT_ROOMMATE_RULE) => {
  const hard = []
  if (Boolean(first.smokes) !== Boolean(second.smokes)) hard.push('smoking')
  const total = rule.sleepWeight + rule.cleanlinessWeight + rule.guestsWeight
  const sleep = closeness(first.sleep, second.sleep, SLEEP_HABITS)
  const guests = closeness(first.guests, second.guests, GUEST_HABITS)
  const clean = 1 - Math.abs(first.cleanliness - second.cleanliness) / 4
  const score = Math.round(100 * (sleep * rule.sleepWeight + clean * rule.cleanlinessWeight + guests * rule.guestsWeight) / total)
  return { score, hard, compatible: hard.length === 0 && score >= rule.minScore }
}

export const validatePreference = (pref) => {
  const errors = []
  if (!pref?.studentId) errors.push('A preference belongs to a student.')
  if (!SLEEP_HABITS.includes(pref?.sleep)) errors.push(`Sleep is one of ${SLEEP_HABITS.join(', ')}.`)
  if (!GUEST_HABITS.includes(pref?.guests)) errors.push(`Guests is one of ${GUEST_HABITS.join(', ')}.`)
  if (!Number.isInteger(pref?.cleanliness) || pref.cleanliness < 1 || pref.cleanliness > 5) errors.push('Cleanliness is a whole number from 1 to 5.')
  return errors
}

/**
 * Pairs students for double rooms, best score first, each student at most once. Students who need an accessible room are
 * paired among themselves only when both do; otherwise they are left for the housing office. Ties break by student id so
 * the same input always gives the same pairs. A pair is a proposal for the office, not an assignment.
 */
export const matchRoommates = (preferences, rule = DEFAULT_ROOMMATE_RULE) => {
  const valid = preferences.filter((pref) => validatePreference(pref).length === 0).sort((a, b) => String(a.studentId).localeCompare(String(b.studentId)))
  const candidates = []
  for (let i = 0; i < valid.length; i += 1) {
    for (let j = i + 1; j < valid.length; j += 1) {
      const [a, b] = [valid[i], valid[j]]
      if (Boolean(a.needsAccessibleRoom) !== Boolean(b.needsAccessibleRoom)) continue
      const fit = compatibility(a, b, rule)
      if (fit.compatible) candidates.push({ a: a.studentId, b: b.studentId, score: fit.score })
    }
  }
  candidates.sort((x, y) => y.score - x.score || String(x.a).localeCompare(String(y.a)) || String(x.b).localeCompare(String(y.b)))
  const used = new Set()
  const pairs = []
  for (const pair of candidates) {
    if (used.has(pair.a) || used.has(pair.b)) continue
    used.add(pair.a)
    used.add(pair.b)
    pairs.push(pair)
  }
  return { pairs, unmatched: valid.filter((pref) => !used.has(pref.studentId)).map((pref) => pref.studentId), skipped: preferences.length - valid.length }
}

/**
 * A maintenance request after it is decided: a crew, a day and a status. Work moves one step at a time, a crew takes only
 * its own trade and no more than its daily capacity, and every change is kept in the request's history.
 */
export const MAINTENANCE_STATUSES = Object.freeze(['approved', 'scheduled', 'in-progress', 'completed', 'cancelled'])
const MAINTENANCE_NEXT = Object.freeze({ approved: ['scheduled', 'cancelled'], scheduled: ['in-progress', 'scheduled', 'cancelled'], 'in-progress': ['completed'], completed: [], cancelled: [] })
const isDay = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value)) && Number.isFinite(Date.parse(value))

export const scheduleMaintenance = (request, { crewId, day, at, by } = {}, crews = [], scheduled = []) => {
  const errors = []
  const crew = crews.find((item) => item.id === crewId)
  if (!MAINTENANCE_NEXT[request?.status]?.includes('scheduled')) errors.push('Only an approved or scheduled request can be given a day.')
  if (!crew) errors.push('Choose a crew.')
  else {
    if (crew.trade !== request?.trade) errors.push(`${crew.name ?? crew.id} does not take ${request?.trade} work.`)
    const sameDay = scheduled.filter((item) => item.id !== request?.id && item.crewId === crewId && item.scheduledFor === day).length
    if (isDay(day) && sameDay >= crew.dailyCapacity) errors.push('That crew is full that day.')
  }
  if (!isDay(day)) errors.push('Choose a day.')
  else if (Number.isFinite(Date.parse(at)) && day < String(at).slice(0, 10)) errors.push('A job is not scheduled in the past.')
  if (!by) errors.push('Name who scheduled it.')
  if (!Number.isFinite(Date.parse(at))) errors.push('A change has a date.')
  if (errors.length) return { ok: false, errors }
  const history = [...(request.history ?? []), { status: 'scheduled', at, by, crewId, day }]
  return { ok: true, request: Object.freeze({ ...request, status: 'scheduled', crewId, scheduledFor: day, history: Object.freeze(history) }) }
}

export const advanceMaintenance = (request, { to, at, by } = {}) => {
  const errors = []
  if (!MAINTENANCE_STATUSES.includes(to)) errors.push(`Status is one of ${MAINTENANCE_STATUSES.join(', ')}.`)
  else if (!MAINTENANCE_NEXT[request?.status]?.includes(to) || to === 'scheduled') errors.push(`A request that is ${request?.status} does not move to ${to} here.`)
  if (!by) errors.push('Name who changed it.')
  if (!Number.isFinite(Date.parse(at))) errors.push('A change has a date.')
  if (errors.length) return { ok: false, errors }
  return { ok: true, request: Object.freeze({ ...request, status: to, history: Object.freeze([...(request.history ?? []), { status: to, at, by }]) }) }
}

/** What the student sees after a decision: the status and the day, no crew member and no other student's request. */
export const maintenanceStatusView = (request) => ({ id: request.id, status: request.status, scheduledFor: request.scheduledFor ?? null, lastChangedAt: request.history?.at(-1)?.at ?? null })

/** Jobs per crew for one day, against capacity. A crew is a team, so it is named. */
export const crewLoad = (requests, crews, day) => crews.map((crew) => {
  const booked = requests.filter((item) => item.crewId === crew.id && item.scheduledFor === day && ['scheduled', 'in-progress'].includes(item.status)).length
  return { crewId: crew.id, trade: crew.trade, booked, capacity: crew.dailyCapacity, full: booked >= crew.dailyCapacity }
})

export const createHousingService = (dataset = defaultDataset(), { roommateRule = DEFAULT_ROOMMATE_RULE } = {}) => {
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
    /**
     * Proposed roommate pairs from a `roommatePreferences` table. Null until a college publishes one. A pair is a proposal
     * for the housing office, never an assignment, and each answer holds a score and ids, not the other student's habits.
     */
    roommateMatches: () => {
      const rows = base.tables.roommatePreferences
      if (!Array.isArray(rows)) return null
      return { rule: roommateRule, ...matchRoommates(rows, roommateRule) }
    },
    /**
     * Where a student's decided repair requests stand, from a `maintenanceRequests` table. Null until a college publishes
     * one. A student sees the status and the day, never a crew member or another student's request.
     */
    maintenanceStatusFor: (studentId) => {
      const rows = base.tables.maintenanceRequests
      if (!Array.isArray(rows)) return null
      return rows.filter((row) => row.studentId === studentId).map(maintenanceStatusView)
    },
    /** Jobs per crew on one day against capacity, from `maintenanceCrews` and `maintenanceRequests`. Null until published. */
    crewLoadOn: (day) => {
      const crews = base.tables.maintenanceCrews
      const rows = base.tables.maintenanceRequests
      if (!Array.isArray(crews) || !Array.isArray(rows)) return null
      return crewLoad(rows, crews, day)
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
  /** Proposed pairs for the housing office. Pairs name students, so only the coordinator reads them. */
  'highered.housing.roommate-matches': {
    roles: ['housing-coordinator'],
    run: () => {
      const matches = service.roommateMatches()
      if (!matches) return { found: false, message: 'Roommate preferences are not recorded in the data yet, so there is nothing to match.' }
      return { found: true, rule: matches.rule, pairs: matches.pairs.slice(0, 50), pairCount: matches.pairs.length, unmatched: matches.unmatched.length, skipped: matches.skipped }
    },
  },
  /** A student reads the status of their own decided repairs; the housing coordinator may also ask for a day's crew load. */
  'highered.housing.maintenance-status': ({ actor, subject, query }) => {
    if (actor?.roles?.includes('housing-coordinator') && /^\d{4}-\d{2}-\d{2}$/.test(String(query?.day ?? ''))) {
      const load = service.crewLoadOn(query.day)
      if (!load) return { found: false, message: 'Maintenance crews are not recorded in the data yet, so there is no schedule to show.' }
      return { found: true, day: query.day, crews: load }
    }
    const requests = service.maintenanceStatusFor(subject)
    if (!requests) return { found: false, message: 'Repair requests are not recorded in the data yet, so there is nothing to show.' }
    if (!requests.length) return { found: false, message: 'No decided repair request is on file for this person.' }
    return { found: true, requests: requests.slice(0, 20) }
  },
  'highered.housing.package-status': ({ subject }) => {
    if (!service.assignmentFor(subject)) return { found: false, message: 'No housing assignment is on file for this person.' }
    const packages = service.packagesFor(subject)
    if (!packages) return { found: false, message: 'Packages are not recorded in the data yet, so there is nothing to show.' }
    if (!packages.length) return { found: false, message: 'No package has arrived for this person.' }
    return { found: true, waiting: packages.filter((item) => item.status === 'waiting').length, packages: packages.slice(0, 20) }
  },
})
