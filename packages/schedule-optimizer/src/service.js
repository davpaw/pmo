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
  if (typeof gate.maxUnassignedPct !== 'number' || gate.maxUnassignedPct < 0) errors.push('maxUnassignedPct must be zero or more')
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

const share = (part, whole) => (whole ? Math.round((part / whole) * 1000) / 10 : 0)
const overlaps = (a, b) => a.meeting.days.some((day) => b.meeting.days.includes(day)) && a.meeting.start < b.meeting.end && b.meeting.start < a.meeting.end

export const createScheduleService = (dataset = defaultDataset()) => {
  const base = createServiceFacade(SCHEDULE_WORKSPACE_ID, dataset)
  const { sections, rooms } = base.tables
  const room = (id) => rooms.find((item) => item.id === id) || null
  const inTerm = (term) => sections.filter((item) => item.term === term)

  /** Pairs sharing a room or an instructor at the same time, and sections larger than their room. */
  const hardViolations = (list, withdrawnRooms = new Set()) => {
    const violations = []
    const placed = list.filter((item) => item.roomId && !withdrawnRooms.has(item.roomId))
    for (let i = 0; i < placed.length; i += 1) {
      for (let j = i + 1; j < placed.length; j += 1) {
        if (!overlaps(placed[i], placed[j])) continue
        if (placed[i].roomId === placed[j].roomId) violations.push({ kind: 'room-double-booked', sections: [placed[i].id, placed[j].id], roomId: placed[i].roomId })
        if (placed[i].instructorId && placed[i].instructorId === placed[j].instructorId) violations.push({ kind: 'instructor-double-booked', sections: [placed[i].id, placed[j].id] })
      }
    }
    for (const item of placed) if (room(item.roomId) && item.enrolled > room(item.roomId).capacity) violations.push({ kind: 'over-room-capacity', sections: [item.id], roomId: item.roomId })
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
    run: ({ query = {} }) => service.scenario(typeof query.term === 'string' ? query.term : undefined),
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
