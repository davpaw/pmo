/**
 * Engine-agnostic contract for schedule optimization engines.
 *
 * An engine adapter is `{ id, title, generate(input) }`, where `generate` returns (or resolves to)
 * `{ scenarios, errors }` for a planning input. The heuristic is one adapter; a solver is another. Every adapter
 * is held to the same checks, and the checks look only at the input and at what comes back, never at how
 * the engine got there: they do not import the heuristic's helpers and they do not read its internals.
 *
 * Section fields the contract relies on: offeringId, slotId, roomId, instructorId, capacity,
 * expectedEnrollment, margin. Unassigned entries: offeringId and a non-empty reason.
 */
import { approveScheduleScenario, buildSchedulerScheduleHandoff } from './schedule-optimizer.js'
import { assignmentMatches } from './schedule-stability.js'
import { CONTRACT_FIXTURES } from './engine-contract-fixtures.js'

const text = (value) => String(value ?? '').trim()
/** An omitted or empty list means "no restriction", as it does in the planning input. */
const allows = (list, value) => !Array.isArray(list) || !list.length || list.includes(value)

/** Which acceptance area each violation belongs to. */
export const CONSTRAINT_GROUPS = Object.freeze({
  overlap: ['room_double_booked', 'instructor_double_booked', 'instructor_over_limit', 'cohort_conflict', 'duplicate_section'],
  capacity: ['capacity_exceeds_room', 'capacity_exceeds_max', 'below_min_class_size', 'enrollment_exceeds_capacity', 'invalid_capacity'],
  mustOffer: ['must_offer_missing', 'offering_unaccounted', 'offering_both_assigned_and_unassigned', 'unassigned_without_reason', 'unknown_offering'],
  fit: ['pinned_assignment_changed', 'unknown_resource', 'slot_unavailable', 'room_unavailable', 'instructor_unavailable', 'instructor_not_eligible', 'room_type', 'building_type', 'margin_below_limit', 'metrics_mismatch'],
})

/**
 * Every hard-constraint violation in a scenario, independent of any engine.
 *
 * @returns {Array<{ rule: string, offeringId: string | null, detail: string }>}
 */
export const checkScheduleConstraints = (input = {}, scenario = {}) => {
  const violations = []
  const add = (rule, detail, offeringId = null) => violations.push({ rule, offeringId, detail })
  const offerings = new Map((input.offerings ?? []).map((item) => [item.id, item]))
  const rooms = new Map((input.rooms ?? []).map((item) => [item.id, item]))
  const instructors = new Map((input.instructors ?? []).map((item) => [item.id, item]))
  const slots = new Map((input.slots ?? []).map((item) => [item.id, item]))
  const sections = Array.isArray(scenario.sections) ? scenario.sections : []
  const unassigned = Array.isArray(scenario.unassigned) ? scenario.unassigned : []

  const roomSlots = new Set()
  const instructorSlots = new Set()
  const perInstructor = new Map()
  const cohortsBySlot = new Map()
  const assignedCount = new Map()
  const minimumMargin = Number(input.hardLimits?.minimumMargin)

  for (const section of sections) {
    const offering = offerings.get(section.offeringId)
    if (!offering) { add('unknown_offering', `section refers to offering ${text(section.offeringId)}`, text(section.offeringId)); continue }
    const id = offering.id
    assignedCount.set(id, (assignedCount.get(id) ?? 0) + 1)
    if (assignedCount.get(id) > 1) add('duplicate_section', 'offering has more than one section', id)

    const room = rooms.get(section.roomId)
    const instructor = instructors.get(section.instructorId)
    if (!slots.has(section.slotId) || !room || !instructor) {
      add('unknown_resource', 'slot, room or instructor is not in the planning input', id)
      continue
    }

    if (roomSlots.has(`${room.id}:${section.slotId}`)) add('room_double_booked', `room ${room.id} is used twice in ${section.slotId}`, id)
    roomSlots.add(`${room.id}:${section.slotId}`)
    if (instructorSlots.has(`${instructor.id}:${section.slotId}`)) add('instructor_double_booked', `instructor ${instructor.id} teaches twice in ${section.slotId}`, id)
    instructorSlots.add(`${instructor.id}:${section.slotId}`)
    perInstructor.set(instructor.id, (perInstructor.get(instructor.id) ?? 0) + 1)
    const sameSlot = cohortsBySlot.get(section.slotId) ?? new Map()
    for (const cohort of offering.cohortGroupIds ?? []) {
      if (sameSlot.has(cohort) && sameSlot.get(cohort) !== id) add('cohort_conflict', `cohort ${cohort} has two sections in ${section.slotId}`, id)
      sameSlot.set(cohort, id)
    }
    cohortsBySlot.set(section.slotId, sameSlot)

    if (!allows(offering.availableSlotIds, section.slotId)) add('slot_unavailable', `offering is not available in ${section.slotId}`, id)
    if (!allows(room.availableSlotIds, section.slotId)) add('room_unavailable', `room ${room.id} is not available in ${section.slotId}`, id)
    if (!Array.isArray(instructor.availableSlotIds) || !instructor.availableSlotIds.includes(section.slotId)) add('instructor_unavailable', `instructor ${instructor.id} is not available in ${section.slotId}`, id)
    if (!(offering.instructorIds ?? []).includes(instructor.id)) add('instructor_not_eligible', `instructor ${instructor.id} is not listed for the offering`, id)
    if (!allows(offering.allowedRoomTypes, room.roomType)) add('room_type', `room type ${room.roomType} is not allowed`, id)
    if (!allows(offering.allowedBuildingTypes, room.buildingType)) add('building_type', `building type ${text(room.buildingType)} is not allowed`, id)

    const capacity = Number(section.capacity)
    const enrollment = Number(section.expectedEnrollment)
    if (!Number.isInteger(capacity) || capacity < 1) add('invalid_capacity', 'capacity must be a positive whole number', id)
    else {
      if (capacity > Number(room.capacity)) add('capacity_exceeds_room', `capacity ${capacity} is above room capacity ${room.capacity}`, id)
      if (capacity > Number(offering.maxClassSize)) add('capacity_exceeds_max', `capacity ${capacity} is above the class-size limit ${offering.maxClassSize}`, id)
      if (capacity < Number(offering.minClassSize ?? 1)) add('below_min_class_size', `capacity ${capacity} is below the minimum class size ${offering.minClassSize}`, id)
      if (enrollment > capacity) add('enrollment_exceeds_capacity', `expected enrollment ${enrollment} is above capacity ${capacity}`, id)
    }
    if (!offering.mustOffer && Number.isFinite(minimumMargin) && Number(section.margin) < minimumMargin) add('margin_below_limit', 'section margin is below the hard limit', id)
  }
  for (const [instructorId, count] of perInstructor) {
    const limit = Number(instructors.get(instructorId)?.maxSections)
    if (Number.isFinite(limit) && count > limit) add('instructor_over_limit', `instructor ${instructorId} has ${count} sections; the limit is ${limit}`)
  }

  const unassignedCount = new Map()
  for (const entry of unassigned) {
    if (!offerings.has(entry.offeringId)) { add('unknown_offering', `unassigned entry refers to offering ${text(entry.offeringId)}`, text(entry.offeringId)); continue }
    unassignedCount.set(entry.offeringId, (unassignedCount.get(entry.offeringId) ?? 0) + 1)
    if (!text(entry.reason)) add('unassigned_without_reason', 'an unassigned offering must say why', entry.offeringId)
  }
  for (const offering of offerings.values()) {
    const placed = assignedCount.get(offering.id) ?? 0
    const refused = unassignedCount.get(offering.id) ?? 0
    if (placed && refused) add('offering_both_assigned_and_unassigned', 'offering is both placed and reported unassigned', offering.id)
    if (!placed && !refused) add(offering.mustOffer ? 'must_offer_missing' : 'offering_unaccounted', 'offering is neither placed nor reported unassigned', offering.id)
  }
  for (const offering of offerings.values()) if (offering.pinned) {
    const section = sections.find((item) => item.offeringId === offering.id)
    if (!section || !assignmentMatches(offering.priorAssignment, { slot: { id: section.slotId }, room: { id: section.roomId }, instructor: { id: section.instructorId } })) add('pinned_assignment_changed', 'pinned assignment must be preserved', offering.id)
  }
  if (scenario.metrics && (scenario.metrics.openedSections !== sections.length || scenario.metrics.unassignedOfferings !== unassigned.length)) {
    add('metrics_mismatch', 'metrics do not match the sections and unassigned lists')
  }
  return violations
}

/* ------------------------------------------------------------------ adapter contract */

export const validateEngineAdapter = (adapter) => {
  const errors = []
  if (!adapter || typeof adapter !== 'object') return ['adapter must be an object']
  if (!text(adapter.id)) errors.push('adapter.id is required')
  if (typeof adapter.generate !== 'function') errors.push('adapter.generate must be a function')
  return errors
}

const stable = (scenarios) => JSON.stringify(scenarios.map(({ audit, ...rest }) => rest))
const SECTION_FIELDS = ['offeringId', 'slotId', 'roomId', 'instructorId']

/**
 * Runs an adapter once per fixture and keeps the outcome, so each check reads the same run and a slow solver
 * is not asked the same question many times.
 */
export const createEngineContractContext = (adapter, fixtures = CONTRACT_FIXTURES) => {
  const runs = new Map()
  const run = (fixture) => {
    if (!runs.has(fixture.id)) {
      runs.set(fixture.id, (async () => {
        const given = structuredClone(fixture.input)
        const before = JSON.stringify(given)
        try {
          const first = await adapter.generate(given)
          const second = await adapter.generate(structuredClone(fixture.input))
          return { first, second, mutated: JSON.stringify(given) !== before, thrown: null }
        } catch (error) {
          return { first: null, second: null, mutated: false, thrown: String(error?.message ?? error) }
        }
      })())
    }
    return runs.get(fixture.id)
  }
  return { adapter, fixtures, run }
}

const eachScenario = async (context, visit) => {
  const problems = []
  for (const fixture of context.fixtures) {
    const outcome = await context.run(fixture)
    if (outcome.thrown) { problems.push(`${fixture.id}: adapter threw: ${outcome.thrown}`); continue }
    for (const scenario of outcome.first?.scenarios ?? []) problems.push(...visit({ fixture, scenario, outcome }).map((item) => `${fixture.id}/${text(scenario.id)}: ${item}`))
  }
  return problems
}

const violationsIn = (groupName) => ({ fixture, scenario }) => checkScheduleConstraints(fixture.input, scenario)
  .filter((violation) => CONSTRAINT_GROUPS[groupName].includes(violation.rule))
  .map((violation) => `${violation.rule}${violation.offeringId ? ` (${violation.offeringId})` : ''}: ${violation.detail}`)

/**
 * The contract. Each check returns a list of problems; an empty list means the adapter conforms. A new adapter is
 * listed in engine-adapters.js and is picked up here with no change to the checks or their tests.
 */
export const ENGINE_CONTRACT = Object.freeze([
  {
    id: 'adapter-shape', title: 'declares an id and a generate function',
    run: async ({ adapter }) => validateEngineAdapter(adapter),
  },
  {
    id: 'valid-input-gives-proposed-scenarios', title: 'valid input gives well-formed proposed scenarios and no errors',
    run: async (context) => {
      const problems = []
      for (const fixture of context.fixtures) {
        const { first, thrown } = await context.run(fixture)
        if (thrown) { problems.push(`${fixture.id}: adapter threw: ${thrown}`); continue }
        if (!Array.isArray(first?.errors) || first.errors.length) problems.push(`${fixture.id}: expected no errors, got ${JSON.stringify(first?.errors)}`)
        if (!Array.isArray(first?.scenarios) || !first.scenarios.length) problems.push(`${fixture.id}: expected at least one scenario`)
      }
      problems.push(...await eachScenario(context, ({ fixture, scenario }) => {
        const found = []
        if (!text(scenario.id)) found.push('scenario.id is required')
        if (scenario.state !== 'proposed') found.push(`state must be proposed, got ${scenario.state}`)
        if (scenario.planningInputId !== fixture.input.id) found.push('planningInputId must echo the input id')
        if (scenario.termId !== fixture.input.termId || scenario.catalogReleaseId !== fixture.input.catalogReleaseId) found.push('termId and catalogReleaseId must echo the input')
        if (scenario.solver?.id !== context.adapter.id) found.push('solver.id must equal the adapter id')
        if (!Array.isArray(scenario.sections) || !Array.isArray(scenario.unassigned)) found.push('sections and unassigned must be lists')
        if (!Array.isArray(scenario.audit) || !scenario.audit.length) found.push('an audit trail is required')
        for (const section of scenario.sections ?? []) {
          for (const field of SECTION_FIELDS) if (!text(section[field])) found.push(`section.${field} is required`)
          for (const field of ['capacity', 'expectedEnrollment', 'margin']) if (!Number.isFinite(Number(section[field]))) found.push(`section.${field} must be a number`)
        }
        return found
      }))
      return problems
    },
  },
  {
    id: 'invalid-input-is-refused', title: 'invalid input is refused with errors and no scenarios, without throwing',
    run: async ({ adapter, fixtures }) => {
      const base = fixtures[0].input
      const bad = [{}, { ...structuredClone(base), rooms: [] }, { ...structuredClone(base), offerings: [] }, { ...structuredClone(base), termId: '' }]
      const problems = []
      for (const [index, input] of bad.entries()) {
        try {
          const result = await adapter.generate(input)
          if (!Array.isArray(result?.errors) || !result.errors.length) problems.push(`invalid input ${index + 1}: errors must name the problem`)
          if (result?.scenarios?.length) problems.push(`invalid input ${index + 1}: no scenario may be produced`)
        } catch (error) {
          problems.push(`invalid input ${index + 1}: adapter threw: ${error?.message ?? error}`)
        }
      }
      return problems
    },
  },
  { id: 'no-overlap', title: 'no room, instructor or cohort is booked twice, and instructor limits hold', run: (context) => eachScenario(context, violationsIn('overlap')) },
  { id: 'capacity', title: 'section capacity respects the room, the class-size limits and expected enrollment', run: (context) => eachScenario(context, violationsIn('capacity')) },
  { id: 'must-offer', title: 'every offering is placed or reported unassigned with a reason; a must-offer is never dropped', run: (context) => eachScenario(context, violationsIn('mustOffer')) },
  { id: 'resource-fit', title: 'rooms, instructors and slots are available and eligible, and margin limits hold', run: (context) => eachScenario(context, violationsIn('fit')) },
  {
    id: 'feasible-work-is-done', title: 'a scenario places at least what is provably feasible and never more than is possible',
    run: (context) => eachScenario(context, ({ fixture, scenario }) => {
      const found = []
      const placed = (scenario.sections ?? []).length
      if (fixture.minAssigned !== undefined && placed < fixture.minAssigned) found.push(`placed ${placed}; at least ${fixture.minAssigned} are feasible`)
      if (fixture.maxAssigned !== undefined && placed > fixture.maxAssigned) found.push(`placed ${placed}; at most ${fixture.maxAssigned} are possible`)
      return found
    }),
  },
  {
    id: 'deterministic', title: 'the same input gives the same scenarios',
    run: async (context) => {
      const problems = []
      for (const fixture of context.fixtures) {
        const { first, second, thrown } = await context.run(fixture)
        if (!thrown && stable(first?.scenarios ?? []) !== stable(second?.scenarios ?? [])) problems.push(`${fixture.id}: two runs on the same input differ`)
      }
      return problems
    },
  },
  {
    id: 'input-unchanged', title: 'the planning input is not modified',
    run: async (context) => {
      const problems = []
      for (const fixture of context.fixtures) if ((await context.run(fixture)).mutated) problems.push(`${fixture.id}: the adapter modified its input`)
      return problems
    },
  },
  {
    id: 'downstream-handoff', title: 'an approved scenario becomes a Scheduler review draft with the same sections',
    run: (context) => eachScenario(context, ({ scenario }) => {
      const approved = approveScheduleScenario(scenario, { approvedBy: 'Contract Reviewer', approvedAt: '2027-01-12T00:00:00.000Z' })
      if (approved.errors.length) return approved.errors
      const { handoff, errors } = buildSchedulerScheduleHandoff(approved.scenario)
      if (errors.length) return errors
      const same = handoff.sections.length === scenario.sections.length
        && handoff.sections.every((item, index) => item.offeringId === scenario.sections[index].offeringId && item.roomId === scenario.sections[index].roomId && item.slotId === scenario.sections[index].slotId)
      return same ? [] : ['the handoff does not carry the scenario sections']
    }),
  },
])

/** Run every check; returns `{ id, title, problems }` for each. */
export const runEngineContract = async (adapter, fixtures = CONTRACT_FIXTURES) => {
  const context = createEngineContractContext(adapter, fixtures)
  const results = []
  for (const check of ENGINE_CONTRACT) results.push({ id: check.id, title: check.title, problems: await check.run(context) })
  return results
}
