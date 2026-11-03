import { assignmentMatches, assignmentChangeCost } from './schedule-stability.js'
/**
 * Turns a planning input into the model a CP-SAT solver service solves, and explains the result.
 *
 * Preprocessing is done here, in the host, so the solver sees only a small integer model:
 * - every feasible (offering, slot, room, instructor) option is listed once, with an integer value;
 * - every shared resource becomes an "at most `limit`" group over those options;
 * - each offering is covered by an "at most one option" group.
 * Options an offering cannot use are never sent, and the reasons are kept so an unplaced offering can say why.
 *
 * Wire format (`schedule-cpsat/1`), request:
 *   { protocol, seed, budget: { maxSeconds, maxNodes }, options: [{ id, offeringId, value }],
 *     groups: [{ id, kind, limit, optionIds }], hint: [optionId] }
 * response:
 *   { status: 'optimal' | 'feasible' | 'infeasible' | 'unknown', chosenOptionIds: [optionId],
 *     objective?, bound?, wallSeconds? }
 * The solver maximizes the sum of chosen option values subject to every group. It must return its best known
 * incumbent when the budget ends (status `feasible`), and `hint` is a valid assignment it may start from.
 */
import { getDemandEstimate } from './forecasting.js'
import { normalizeObjectiveWeights, scheduleMarginFor, scheduleOptionScore } from './schedule-optimizer.js'

export const CPSAT_PROTOCOL = 'schedule-cpsat/1'
export const SOLVER_STATUSES = Object.freeze(['optimal', 'feasible', 'infeasible', 'unknown'])

/** A must-offer outweighs any combination of other offerings; priority then score order the rest. */
export const MUST_OFFER_VALUE = 1_000_000
export const PRIORITY_VALUE = 1_000
export const SCORE_SCALE = 10_000

const text = (value) => String(value ?? '').trim()
const num = (value, fallback = 0) => value !== null && value !== '' && Number.isFinite(Number(value)) ? Number(value) : fallback
const unique = (values = []) => [...new Set((Array.isArray(values) ? values : []).map(text).filter(Boolean))]
const allows = (list, value) => !Array.isArray(list) || !list.length || list.includes(value)

const CAUSE_LABELS = Object.freeze({
  offering_slot_unavailable: 'the offering has no slot in the term',
  room_type: 'no room of an allowed type',
  building_type: 'no room in an allowed building type',
  room_too_small: 'room smaller than the minimum class size',
  room_unavailable: 'room not available in the slot',
  margin_below_limit: 'margin below the hard limit',
  instructor_unknown: 'no listed instructor is in the planning input',
  instructor_unavailable: 'instructor not available in the slot',
})
const BLOCK_LABELS = Object.freeze({ room_slot: 'room', instructor_slot: 'instructor', instructor_load: 'instructor section limit', cohort_slot: 'cohort' })

export const buildSolverModel = (input, strategy) => {
  const weights = normalizeObjectiveWeights({ ...input.objectiveWeights, ...strategy.weights })
  const minimumMargin = num(input.hardLimits?.minimumMargin, Number.NEGATIVE_INFINITY)
  const instructors = new Map(input.instructors.map((item) => [item.id, item]))
  const pinnedOfferings = new Set(input.offerings.filter((offering) => offering.pinned).map((offering) => offering.id))
  const options = []
  const byId = new Map()
  const byOffering = new Map()
  const rejected = new Map()
  const groups = new Map()
  const reject = (offeringId, cause) => {
    const counts = rejected.get(offeringId) ?? new Map()
    counts.set(cause, (counts.get(cause) ?? 0) + 1)
    rejected.set(offeringId, counts)
  }
  const join = (id, kind, limit, optionId) => {
    const group = groups.get(id) ?? { id, kind, limit, optionIds: [] }
    group.optionIds.push(optionId)
    groups.set(id, group)
  }

  for (const offering of input.offerings) {
    byOffering.set(offering.id, [])
    const demand = getDemandEstimate(offering, input.demandForecast)
    const slots = input.slots.filter((slot) => allows(offering.availableSlotIds, slot.id))
    if (!slots.length) reject(offering.id, 'offering_slot_unavailable')
    for (const slot of slots) {
      for (const room of input.rooms) {
        if (!allows(offering.allowedRoomTypes, room.roomType)) { reject(offering.id, 'room_type'); continue }
        if (!allows(offering.allowedBuildingTypes, room.buildingType)) { reject(offering.id, 'building_type'); continue }
        const capacity = Math.min(num(offering.maxClassSize), num(room.capacity))
        if (num(room.capacity) < num(offering.minClassSize, 1) || capacity < num(offering.minClassSize, 1)) { reject(offering.id, 'room_too_small'); continue }
        if (!allows(room.availableSlotIds, slot.id)) { reject(offering.id, 'room_unavailable'); continue }
        const expectedEnrollment = Math.min(demand.expected, capacity)
        const margin = scheduleMarginFor(offering, expectedEnrollment)
        if (!offering.mustOffer && minimumMargin > margin) { reject(offering.id, 'margin_below_limit'); continue }
        for (const instructorId of unique(offering.instructorIds)) {
          const instructor = instructors.get(instructorId)
          if (!instructor) { reject(offering.id, 'instructor_unknown'); continue }
          if (!Array.isArray(instructor.availableSlotIds) || !instructor.availableSlotIds.includes(slot.id)) { reject(offering.id, 'instructor_unavailable'); continue }
          const assignment = { slot, room, instructor }
          if (offering.pinned && !assignmentMatches(offering.priorAssignment, assignment)) continue
          const score = scheduleOptionScore({ offering, room, expectedEnrollment, capacity, margin, weights, strategy: strategy.id }) - assignmentChangeCost(offering, assignment, input)
          const option = {
            id: `opt-${options.length + 1}`, offeringId: offering.id, slot, room, instructor, capacity, expectedEnrollment, margin, demand, score,
            value: (offering.mustOffer ? MUST_OFFER_VALUE : 0) + Math.max(0, num(offering.requirementPriority)) * PRIORITY_VALUE + Math.round(score * SCORE_SCALE),
          }
          options.push(option)
          byId.set(option.id, option)
          byOffering.get(offering.id).push(option)
          join(`offering:${offering.id}`, 'offering', 1, option.id)
          join(`room:${room.id}:${slot.id}`, 'room_slot', 1, option.id)
          join(`instructor:${instructor.id}:${slot.id}`, 'instructor_slot', 1, option.id)
          const sectionLimit = num(instructor.maxSections, Number.POSITIVE_INFINITY)
          if (Number.isFinite(sectionLimit)) join(`load:${instructor.id}`, 'instructor_load', sectionLimit, option.id)
          for (const cohort of unique(offering.cohortGroupIds)) join(`cohort:${cohort}:${slot.id}`, 'cohort_slot', 1, option.id)
        }
      }
    }
  }

  const constrained = [...groups.values()].filter((group) => group.optionIds.length > group.limit).sort((left, right) => left.id.localeCompare(right.id))
  return {
    pinnedOptionIds: options.filter((option) => pinnedOfferings.has(option.offeringId)).map((option) => option.id),
    strategy, weights, options, byId, byOffering, rejected, groups: constrained,
    wire: {
      protocol: CPSAT_PROTOCOL,
      options: options.map(({ id, offeringId, value }) => ({ id, offeringId, value })),
      groups: constrained.map(({ id, kind, limit, optionIds }) => ({ id, kind, limit, optionIds: [...optionIds] })),
    },
  }
}

/** Problems that make a returned assignment unusable: unknown options or a group over its limit. */
export const checkSolverSolution = (model, chosenOptionIds) => {
  const problems = []
  const chosen = new Set()
  for (const id of chosenOptionIds) {
    if (!model.byId.has(id)) problems.push(`unknown option ${text(id)}`)
    else if (chosen.has(id)) problems.push(`option ${id} chosen twice`)
    chosen.add(id)
  }
  for (const id of model.pinnedOptionIds ?? []) if (!chosen.has(id)) problems.push(`pinned option ${id} is missing`)
  for (const group of model.groups) {
    const used = group.optionIds.filter((id) => chosen.has(id)).length
    if (used > group.limit) problems.push(`${group.id} used ${used} times; the limit is ${group.limit}`)
  }
  return problems
}

/** Option ids for the sections of a known-good scenario (used to warm-start the solver). */
export const optionIdsForSections = (model, sections) => {
  const found = []
  for (const section of sections) {
    const option = (model.byOffering.get(section.offeringId) ?? []).find((item) => item.slot.id === section.slotId && item.room.id === section.roomId && item.instructor.id === section.instructorId)
    if (option) found.push(option.id)
  }
  return found
}

/**
 * Why each unplaced offering is unplaced, as data: either no option existed (with counted causes), or every option
 * hit a resource that a chosen option already uses (with the kinds of resource), or the solver left one open.
 */
export const explainUnassigned = (model, chosenOptionIds, offerings) => {
  const chosen = new Set(chosenOptionIds)
  const placed = new Set([...chosen].map((id) => model.byId.get(id)?.offeringId))
  const used = new Map(model.groups.map((group) => [group.id, group.optionIds.filter((id) => chosen.has(id)).length]))
  const groupsByOption = new Map()
  for (const group of model.groups) for (const id of group.optionIds) groupsByOption.set(id, [...(groupsByOption.get(id) ?? []), group])

  return offerings.filter((offering) => !placed.has(offering.id)).map((offering) => {
    const options = model.byOffering.get(offering.id) ?? []
    const base = { offeringId: offering.id, courseId: offering.courseId, mustOffer: Boolean(offering.mustOffer) }
    if (!options.length) {
      const causes = [...(model.rejected.get(offering.id) ?? [])].map(([cause, count]) => ({ cause, count })).sort((a, b) => b.count - a.count || a.cause.localeCompare(b.cause))
      const top = causes.slice(0, 3).map((item) => CAUSE_LABELS[item.cause] ?? item.cause).join('; ')
      return { ...base, kind: 'no_candidate', causes, blockedBy: [], reason: `No room, instructor, time, capacity, cohort, or margin-compliant assignment was feasible${top ? `: ${top}` : ''}.` }
    }
    const blocked = new Map()
    let open = 0
    for (const option of options) {
      const full = (groupsByOption.get(option.id) ?? []).filter((group) => group.kind !== 'offering' && used.get(group.id) >= group.limit)
      if (!full.length) { open += 1; continue }
      for (const kind of new Set(full.map((group) => group.kind))) blocked.set(kind, (blocked.get(kind) ?? 0) + 1)
    }
    const blockedBy = [...blocked].map(([kind, count]) => ({ kind, options: count })).sort((a, b) => b.options - a.options || a.kind.localeCompare(b.kind))
    if (open) return { ...base, kind: 'not_selected', causes: [], blockedBy, reason: 'A feasible assignment remained open, but the solver did not select it within its budget.' }
    const names = blockedBy.map((item) => BLOCK_LABELS[item.kind] ?? item.kind).join(', ')
    return { ...base, kind: 'conflict', causes: [], blockedBy, reason: `Every feasible assignment conflicts with a placement that is worth more (${names}).` }
  })
}
