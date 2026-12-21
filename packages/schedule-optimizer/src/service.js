import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'

export const SCHEDULE_WORKSPACE_ID = 'schedule-optimizer'

/**
 * When a scenario may go to the registrar. The registrar sets these; the
 * ceilings are fixed in code, so the scheduler who builds a scenario cannot
 * loosen the gate that checks it.
 */
export const DEFAULT_SCENARIO_GATE = Object.freeze({ maxHardViolations: 0, maxUnassignedPct: 2 })
export const SCENARIO_GATE_CEILINGS = Object.freeze({ maxHardViolations: 0, maxUnassignedPct: 10 })

export const validateScenarioGate = (gate = {}) => {
  const errors = []
  if (!Number.isInteger(gate.maxHardViolations) || gate.maxHardViolations < 0) errors.push('maxHardViolations must be a whole number of zero or more')
  else if (gate.maxHardViolations > SCENARIO_GATE_CEILINGS.maxHardViolations) errors.push('A hard constraint cannot be traded away: maxHardViolations stays at zero')
  if (!Number.isFinite(gate.maxUnassignedPct) || gate.maxUnassignedPct < 0) errors.push('maxUnassignedPct must be zero or more')
  else if (gate.maxUnassignedPct > SCENARIO_GATE_CEILINGS.maxUnassignedPct) errors.push(`maxUnassignedPct cannot be more than ${SCENARIO_GATE_CEILINGS.maxUnassignedPct}`)
  return errors
}

/** Changes the scenario gate. Hard violations stay at zero; only the unassigned limit can move. */
export const applyScenarioGateChange = (gate, patch = {}) => {
  const locked = Object.keys(patch).filter((key) => key !== 'maxUnassignedPct')
  if (locked.length) return { ok: false, gate, errors: locked.map((key) => `${key} cannot be changed here`) }
  const next = Object.freeze({ ...gate, ...patch })
  const errors = validateScenarioGate(next)
  return errors.length ? { ok: false, gate, errors } : { ok: true, gate: next, errors: [] }
}

/**
 * The hard rules a section must meet, beyond a room or an instructor in two places at once. The registrar owns these
 * values; they are minutes after midnight. `maxSectionsPerInstructor` is off until a number is given.
 */
export const SCHEDULE_HARD_RULES = Object.freeze({
  teachingHours: Object.freeze({ start: 7 * 60, end: 22 * 60 }),
  minTravelMinutes: 10,
  maxSectionsPerInstructor: null,
})

export const HARD_VIOLATION_KINDS = Object.freeze([
  'room-double-booked', 'instructor-double-booked', 'over-room-capacity', 'capacity-over-room', 'over-section-capacity',
  'outside-teaching-hours', 'instructor-travel-gap', 'instructor-overloaded', 'invalid-meeting', 'unknown-room',
])

const share = (part, whole) => (whole ? Math.round((part / whole) * 1000) / 10 : 0)
const hasMeeting = (item) => Array.isArray(item.meeting?.days) && item.meeting.days.length > 0 && Number.isFinite(item.meeting.start) && Number.isFinite(item.meeting.end) && item.meeting.start < item.meeting.end
const sameDay = (a, b) => a.meeting.days.some((day) => b.meeting.days.includes(day))
const overlaps = (a, b) => sameDay(a, b) && a.meeting.start < b.meeting.end && b.meeting.start < a.meeting.end
const gapBetween = (a, b) => (a.meeting.end <= b.meeting.start ? b.meeting.start - a.meeting.end : a.meeting.start - b.meeting.end)

export const createScheduleService = (dataset = defaultDataset(), { rules = {} } = {}) => {
  const limits = Object.freeze({ ...SCHEDULE_HARD_RULES, ...rules, teachingHours: { ...SCHEDULE_HARD_RULES.teachingHours, ...rules.teachingHours } })
  const base = createServiceFacade(SCHEDULE_WORKSPACE_ID, dataset)
  const { sections, rooms } = base.tables
  const room = (id) => rooms.find((item) => item.id === id) || null
  const inTerm = (term) => sections.filter((item) => item.term === term)

  /**
   * Every hard rule a section breaks, as a kind and the section ids involved. A cancelled section holds nothing; an
   * online section holds no room, so room rules skip it, but its instructor and its hours still count.
   */
  const hardViolations = (list, withdrawnRooms = new Set()) => {
    const violations = []
    const live = list.filter((item) => item.status !== 'cancelled')
    for (const item of live.filter((candidate) => !hasMeeting(candidate))) violations.push({ kind: 'invalid-meeting', sections: [item.id] })
    const timed = live.filter(hasMeeting)
    const physical = (item) => item.roomId && item.modality !== 'Online' && !withdrawnRooms.has(item.roomId)
    const placed = timed.filter(physical)
    for (let i = 0; i < timed.length; i += 1) {
      for (let j = i + 1; j < timed.length; j += 1) {
        const a = timed[i]
        const b = timed[j]
        if (overlaps(a, b) && a.instructorId && a.instructorId === b.instructorId) violations.push({ kind: 'instructor-double-booked', sections: [a.id, b.id] })
        if (overlaps(a, b) && physical(a) && physical(b) && a.roomId === b.roomId) violations.push({ kind: 'room-double-booked', sections: [a.id, b.id], roomId: a.roomId })
        else if (!overlaps(a, b) && sameDay(a, b) && physical(a) && physical(b) && a.instructorId && a.instructorId === b.instructorId
          && room(a.roomId) && room(b.roomId) && room(a.roomId).building !== room(b.roomId).building && gapBetween(a, b) < limits.minTravelMinutes) {
          violations.push({ kind: 'instructor-travel-gap', sections: [a.id, b.id] })
        }
      }
    }
    for (const item of placed) {
      const place = room(item.roomId)
      if (!place) violations.push({ kind: 'unknown-room', sections: [item.id], roomId: item.roomId })
      else {
        if (item.enrolled > place.capacity) violations.push({ kind: 'over-room-capacity', sections: [item.id], roomId: item.roomId })
        if (item.capacity > place.capacity) violations.push({ kind: 'capacity-over-room', sections: [item.id], roomId: item.roomId })
      }
    }
    for (const item of timed) {
      if (item.enrolled > item.capacity) violations.push({ kind: 'over-section-capacity', sections: [item.id] })
      if (item.meeting.start < limits.teachingHours.start || item.meeting.end > limits.teachingHours.end) violations.push({ kind: 'outside-teaching-hours', sections: [item.id] })
    }
    if (Number.isInteger(limits.maxSectionsPerInstructor)) {
      const byInstructor = new Map()
      for (const item of live.filter((candidate) => candidate.instructorId)) byInstructor.set(item.instructorId, [...(byInstructor.get(item.instructorId) || []), item.id])
      for (const ids of byInstructor.values()) if (ids.length > limits.maxSectionsPerInstructor) violations.push({ kind: 'instructor-overloaded', sections: ids })
    }
    return violations
  }

  const summarise = (term, { demandPct = 100, roomOutage = null } = {}) => {
    const list = inTerm(term)
    const out = new Set(roomOutage ? [roomOutage] : [])
    const unassigned = list.filter((item) => !item.roomId || out.has(item.roomId))
    const multiplier = demandPct / 100
    const short = list.filter((item) => Math.ceil(item.enrolled * multiplier) > item.capacity)
    const seatsShort = short.reduce((total, item) => total + (Math.ceil(item.enrolled * multiplier) - item.capacity), 0)
    const violations = hardViolations(list, out)
    return {
      term, sections: list.length,
      assigned: list.length - unassigned.length, unassigned: unassigned.length, unassignedPct: share(unassigned.length, list.length),
      unassignedSections: unassigned.slice(0, 25).map((item) => ({ id: item.id, courseId: item.courseId, reason: item.roomId ? 'room-unavailable' : 'no-room' })),
      hardViolations: violations.length, violationKinds: [...new Set(violations.map((item) => item.kind))],
      violationCounts: Object.fromEntries(HARD_VIOLATION_KINDS.filter((kind) => violations.some((item) => item.kind === kind)).map((kind) => [kind, violations.filter((item) => item.kind === kind).length])),
      seatUtilisationPct: share(list.reduce((total, item) => total + Math.min(item.capacity, Math.ceil(item.enrolled * multiplier)), 0), list.reduce((total, item) => total + item.capacity, 0)),
      sectionsOverCapacity: short.length, seatsShort,
    }
  }

  return Object.freeze({
    ...base,
    terms: () => [...new Set(sections.map((item) => item.term))],
    /** The scenario as it stands: assignments, hard violations, and seat use. Counts and section ids only. */
    scenario: (term = '2026-fall') => ({ basis: 'observed', ...summarise(term) }),
    /** A modeled what-if: more demand, or a room out of service. Nothing is changed. */
    simulate: ({ term = '2026-fall', demandPct = 100, roomOutage = null } = {}) => ({ basis: 'modeled', demandPct, roomOutage, ...summarise(term, { demandPct, roomOutage }) }),
    rooms: () => rooms.map((item) => ({ id: item.id, building: item.building, capacity: item.capacity })),
    /** Whether a scenario may go to the registrar, and every reason it may not. */
    approvalGate: (term = '2026-fall', gate = DEFAULT_SCENARIO_GATE, what = {}) => {
      const result = summarise(term, what)
      const blockers = []
      if (result.hardViolations > gate.maxHardViolations) blockers.push(`hard-violations:${result.hardViolations}>${gate.maxHardViolations}`)
      if (result.unassignedPct > gate.maxUnassignedPct) blockers.push(`unassigned:${result.unassignedPct}%>${gate.maxUnassignedPct}%`)
      return { allowed: blockers.length === 0, blockers, hardViolations: result.hardViolations, unassignedPct: result.unassignedPct, gate: { ...gate } }
    },
    /** What would go to the Scheduler for review, and why it is never published by this module. */
    handoff: (term = '2026-fall') => {
      const result = summarise(term)
      return {
        term, sections: result.sections, autoPublish: false,
        reasons: ['A person approves every scenario before the Scheduler sees it.', 'This module never publishes sections, reserves rooms or enrolls students.', 'The Scheduler and the Registrar each review the package.'],
        hardViolations: result.hardViolations,
      }
    },
  })
}

const STAFF_ROLES = ['scheduler', 'registrar', 'advisor', 'institution-admin']

/** Read handlers for the platform API: aggregate counts and section ids, for scheduling staff. */
export const createScheduleReadHandlers = (service = createScheduleService()) => Object.freeze({
  'highered.schedule-optimizer.scenario': {
    roles: STAFF_ROLES,
    run: ({ query = {} }) => query.view === 'rooms' ? { rooms: service.rooms() } : service.scenario(typeof query.term === 'string' ? query.term : undefined),
  },
  'highered.schedule-optimizer.simulation': {
    roles: STAFF_ROLES,
    run: ({ query = {} }) => {
      const demandPct = Number(query.demandPct)
      return service.simulate({
        term: typeof query.term === 'string' ? query.term : undefined,
        demandPct: Number.isFinite(demandPct) && demandPct >= 50 && demandPct <= 200 ? demandPct : 100,
        roomOutage: typeof query.roomOutage === 'string' ? query.roomOutage : null,
      })
    },
  },
})
