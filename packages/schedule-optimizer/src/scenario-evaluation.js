/**
 * Scenario evaluation and decision support: report the trade-offs between scenarios, stress them against demand,
 * instructor absence and room outage, compare them with the prior published schedule, and keep an audit trail of
 * which scenarios were approved, rejected or superseded.
 *
 * Nothing here relaxes a hard constraint. A disruption that makes an offering unplaceable shows up as an unassigned
 * offering with its reason; relaxing a constraint is a human choice made outside this module. Only aggregate
 * numbers are reported; no student-level data is read or kept. State in the decision log is in memory; the owner of
 * persistence wraps `snapshot()`.
 */
import { getDemandEstimate } from './forecasting.js'
import { checkScheduleConstraints } from './engine-contract.js'
import { heuristicEngineAdapter } from './engine-adapters.js'
import { approveScheduleScenario, buildSchedulerScheduleHandoff, scheduleMarginFor, validateSchedulePlanningInput } from './schedule-optimizer.js'

export const DEMAND_CASES = Object.freeze(['low', 'expected', 'high'])
export const DISRUPTION_TYPES = Object.freeze(['instructor_absence', 'room_outage'])

const text = (value) => String(value ?? '').trim()
const number = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback
const clone = (value) => JSON.parse(JSON.stringify(value))
const round = (value) => Number(value.toFixed(4))
const sum = (values) => values.reduce((total, value) => total + value, 0)
const ratio = (top, bottom) => bottom ? round(top / bottom) : 0

/** Demand served, coverage, fill, margin, utilisation and load for one scenario under one demand case. */
export const evaluateScenarioMetrics = (input = {}, scenario = {}, demandCase = 'expected') => {
  const offerings = new Map((input.offerings ?? []).map((item) => [item.id, item]))
  const sections = scenario.sections ?? []
  const demandOf = (offering) => number(getDemandEstimate(offering, input.demandForecast)[demandCase])
  const totalDemand = sum((input.offerings ?? []).map(demandOf))
  const served = sections.map((section) => {
    const offering = offerings.get(section.offeringId) ?? {}
    const seats = Math.min(number(section.capacity), demandOf(offering))
    return { section, offering, seats }
  })
  const seatsServed = sum(served.map((item) => item.seats))
  const capacity = sum(sections.map((section) => number(section.capacity)))

  const mustOffer = (input.offerings ?? []).filter((offering) => offering.mustOffer)
  const placed = new Set(sections.map((section) => section.offeringId))
  const required = [...new Set(mustOffer.flatMap((offering) => offering.requirementCoverage ?? []))]
  const covered = new Set(sections.flatMap((section) => section.requirementCoverage ?? []))

  const usableRoomSlots = sum((input.rooms ?? []).map((room) => (
    Array.isArray(room.availableSlotIds) ? (input.slots ?? []).filter((slot) => room.availableSlotIds.includes(slot.id)).length : (input.slots ?? []).length
  )))
  const perInstructor = new Map()
  for (const section of sections) perInstructor.set(section.instructorId, (perInstructor.get(section.instructorId) ?? 0) + 1)
  const loads = [...perInstructor.values()]

  return {
    demandCase,
    demand: { total: totalDemand, served: seatsServed, unmet: Math.max(0, totalDemand - seatsServed), servedRate: ratio(seatsServed, totalDemand) },
    requiredCoverage: {
      mustOffer: { total: mustOffer.length, scheduled: mustOffer.filter((offering) => placed.has(offering.id)).length, unscheduled: mustOffer.filter((offering) => !placed.has(offering.id)).map((offering) => offering.id) },
      requirements: { total: required.length, covered: required.filter((id) => covered.has(id)).length, uncovered: required.filter((id) => !covered.has(id)) },
    },
    unassigned: (scenario.unassigned ?? []).map((item) => ({ offeringId: item.offeringId, reason: item.reason })),
    fillRate: ratio(seatsServed, capacity),
    margin: Number(sum(served.map((item) => scheduleMarginFor(item.offering, item.seats))).toFixed(2)),
    roomUtilisation: { sections: sections.length, usableRoomSlots, rate: ratio(sections.length, usableRoomSlots) },
    instructorLoad: { instructors: loads.length, maxSections: loads.length ? Math.max(...loads) : 0, meanSections: loads.length ? round(sum(loads) / loads.length) : 0 },
  }
}

/** A copy of the planning input with one instructor absence or room outage applied. The original is untouched. */
export const applyDisruption = (input = {}, disruption = {}) => {
  if (!DISRUPTION_TYPES.includes(disruption.type)) return { input: null, errors: [`disruption type must be one of ${DISRUPTION_TYPES.join(', ')}`] }
  const next = clone(input)
  const allSlots = (next.slots ?? []).map((slot) => slot.id)
  const lost = Array.isArray(disruption.slotIds) && disruption.slotIds.length ? disruption.slotIds.map(text) : allSlots
  if (disruption.type === 'instructor_absence') {
    const instructor = (next.instructors ?? []).find((item) => item.id === disruption.instructorId)
    if (!instructor) return { input: null, errors: [`unknown instructor: ${text(disruption.instructorId)}`] }
    instructor.availableSlotIds = (instructor.availableSlotIds ?? []).filter((id) => !lost.includes(id))
  } else {
    const room = (next.rooms ?? []).find((item) => item.id === disruption.roomId)
    if (!room) return { input: null, errors: [`unknown room: ${text(disruption.roomId)}`] }
    room.availableSlotIds = (Array.isArray(room.availableSlotIds) ? room.availableSlotIds : allSlots).filter((id) => !lost.includes(id))
  }
  return { input: next, errors: [] }
}

const placement = (section) => ({ slotId: section.slotId, roomId: section.roomId, instructorId: section.instructorId })

/** Why an assignment from an earlier schedule is no longer valid against the current input; empty when it still is. */
const invalidReasons = (input, offeringId, assignment) => {
  const offering = (input.offerings ?? []).find((item) => item.id === offeringId)
  const room = (input.rooms ?? []).find((item) => item.id === assignment.roomId)
  const instructor = (input.instructors ?? []).find((item) => item.id === assignment.instructorId)
  const reasons = []
  if (!offering) return ['offering is no longer in the planning input']
  if (!(input.slots ?? []).some((slot) => slot.id === assignment.slotId) || (offering.availableSlotIds?.length && !offering.availableSlotIds.includes(assignment.slotId))) reasons.push(`slot ${assignment.slotId} is no longer offered`)
  if (!room) reasons.push(`room ${assignment.roomId} is no longer in the inventory`)
  else {
    if (Array.isArray(room.availableSlotIds) && !room.availableSlotIds.includes(assignment.slotId)) reasons.push(`room ${room.id} is unavailable in ${assignment.slotId}`)
    if (number(room.capacity) < number(offering.minClassSize, 1)) reasons.push(`room ${room.id} cannot hold the minimum class`)
  }
  if (!instructor) reasons.push(`instructor ${assignment.instructorId} is no longer in the planning input`)
  else if (!Array.isArray(instructor.availableSlotIds) || !instructor.availableSlotIds.includes(assignment.slotId)) reasons.push(`instructor ${instructor.id} is unavailable in ${assignment.slotId}`)
  return reasons
}

/**
 * What changed between a prior schedule (an array of sections, or an object with `sections`) and a scenario, with a
 * reason for each change. A reason is a constraint that the prior assignment now breaks when there is one; otherwise
 * the change is reported as a choice of the scenario's objective, not as something forced.
 */
export const compareToPriorSchedule = (input = {}, scenario = {}, prior = []) => {
  const priorSections = Array.isArray(prior) ? prior : (prior?.sections ?? [])
  const priorBy = new Map(priorSections.map((section) => [section.offeringId, section]))
  const nextBy = new Map((scenario.sections ?? []).map((section) => [section.offeringId, section]))
  const unassignedBy = new Map((scenario.unassigned ?? []).map((item) => [item.offeringId, item.reason]))
  const changed = []
  const removed = []
  const added = []
  let unchanged = 0
  for (const [offeringId, before] of priorBy) {
    const after = nextBy.get(offeringId)
    const forced = invalidReasons(input, offeringId, placement(before))
    if (!after) {
      removed.push({ offeringId, from: placement(before), reasons: forced.length ? forced : [], unassignedReason: unassignedBy.get(offeringId) ?? 'not scheduled in this scenario' })
      continue
    }
    const fields = ['slotId', 'roomId', 'instructorId'].filter((field) => before[field] !== after[field])
    if (!fields.length) { unchanged += 1; continue }
    changed.push({
      offeringId, from: placement(before), to: placement(after), fields,
      forced: forced.length > 0,
      reasons: forced.length ? forced : [`the prior assignment is still feasible on its own; the ${scenario.strategyLabel || scenario.strategy || 'scenario'} objective chose another, or the move resolves a conflict`],
    })
  }
  for (const [offeringId, after] of nextBy) if (!priorBy.has(offeringId)) added.push({ offeringId, to: placement(after), reason: 'not in the prior schedule' })
  return { unchanged, changed, removed, added, summary: { unchanged, changed: changed.length, removed: removed.length, added: added.length } }
}

const METRIC_LEADERS = Object.freeze({
  demandServed: (evaluation) => evaluation.metrics.expected.demand.served,
  mustOfferScheduled: (evaluation) => evaluation.metrics.expected.requiredCoverage.mustOffer.scheduled,
  fillRate: (evaluation) => evaluation.metrics.expected.fillRate,
  margin: (evaluation) => evaluation.metrics.expected.margin,
})

/** Which scenarios lead on each metric. There is no overall winner: choosing among them is the planner's decision. */
const leadersOf = (evaluations) => Object.fromEntries(Object.entries(METRIC_LEADERS).map(([metric, read]) => {
  const best = Math.max(...evaluations.map(read))
  return [metric, evaluations.filter((evaluation) => read(evaluation) === best).map((evaluation) => evaluation.scenarioId)]
}))

/**
 * Generate scenarios with an engine and evaluate each one: metrics under low, expected and high demand, hard-constraint
 * check, the effect of each disruption (re-solved by the same engine), and the comparison with the prior schedule.
 * The input and the prior schedule are never changed.
 */
export const evaluateScenarios = async ({ input, engine = heuristicEngineAdapter, disruptions = [], priorSchedule = null } = {}) => {
  const inputErrors = validateSchedulePlanningInput(input ?? {})
  if (inputErrors.length) return { evaluations: [], leaders: {}, errors: inputErrors }
  const disrupted = []
  for (const disruption of disruptions) {
    const applied = applyDisruption(input, disruption)
    if (applied.errors.length) return { evaluations: [], leaders: {}, errors: applied.errors }
    disrupted.push({ disruption, input: applied.input })
  }
  const generated = await engine.generate(input)
  if (generated.errors?.length) return { evaluations: [], leaders: {}, errors: generated.errors }

  const resolved = []
  for (const item of disrupted) {
    const result = await engine.generate(item.input)
    if (result.errors?.length) return { evaluations: [], leaders: {}, errors: result.errors.map((error) => `after ${item.disruption.type}: ${error}`) }
    resolved.push({ ...item, scenarios: result.scenarios })
  }

  const evaluations = generated.scenarios.map((scenario) => {
    const metrics = Object.fromEntries(DEMAND_CASES.map((demandCase) => [demandCase, evaluateScenarioMetrics(input, scenario, demandCase)]))
    const stress = resolved.map((item) => {
      const after = item.scenarios.find((candidate) => candidate.strategy === scenario.strategy)
      const afterMetrics = after ? evaluateScenarioMetrics(item.input, after, 'expected') : null
      return {
        disruption: item.disruption,
        constraintViolations: after ? checkScheduleConstraints(item.input, after) : [],
        metrics: afterMetrics,
        change: after ? {
          demandServed: afterMetrics.demand.served - metrics.expected.demand.served,
          margin: Number((afterMetrics.margin - metrics.expected.margin).toFixed(2)),
          newlyUnassigned: afterMetrics.unassigned.map((entry) => entry.offeringId).filter((id) => !metrics.expected.unassigned.some((entry) => entry.offeringId === id)),
        } : null,
        againstUndisruptedPlan: after ? compareToPriorSchedule(item.input, after, scenario) : null,
      }
    })
    return {
      scenarioId: scenario.id, strategy: scenario.strategy, engine: scenario.solver ?? null,
      constraintViolations: checkScheduleConstraints(input, scenario),
      metrics, stress,
      againstPrior: priorSchedule ? compareToPriorSchedule(input, scenario, priorSchedule) : null,
    }
  })
  return { evaluations, scenarios: generated.scenarios, leaders: leadersOf(evaluations), errors: [] }
}

/**
 * Keep every scenario for audit and expose only approved ones as Scheduler review drafts. A scenario with unassigned
 * offerings can be approved only when the approver names each of them, so an incomplete schedule is a stated choice.
 */
export const createScenarioDecisionLog = ({ now = () => new Date().toISOString() } = {}) => {
  const records = new Map()
  const events = []
  const log = (scenarioId, type, actor, detail) => events.push({ scenarioId, type, at: now(), actor: text(actor) || null, detail })
  const find = (id) => records.get(id) ?? null
  const missing = (id) => ({ scenario: null, errors: [`unknown scenario: ${text(id)}`] })

  return {
    record(scenario) {
      if (!scenario?.id || scenario.state !== 'proposed') return { scenario: null, errors: ['only a proposed scenario with an id can be recorded'] }
      if (records.has(scenario.id)) return { scenario: null, errors: [`scenario already recorded: ${scenario.id}`] }
      records.set(scenario.id, clone(scenario))
      log(scenario.id, 'scenario_recorded', null, `Recorded ${scenario.strategy ?? 'scenario'} for ${scenario.planningInputId}.`)
      return { scenario: clone(records.get(scenario.id)), errors: [] }
    },
    approve(id, { approvedBy, note = '', acknowledgeUnassigned = [] } = {}) {
      const current = find(id)
      if (!current) return missing(id)
      const open = (current.unassigned ?? []).map((item) => item.offeringId).filter((offeringId) => !acknowledgeUnassigned.includes(offeringId))
      if (open.length) return { scenario: null, errors: [`approval must acknowledge each unassigned offering: ${open.join(', ')}`] }
      const approved = approveScheduleScenario(current, { approvedBy, note, approvedAt: now() })
      if (approved.errors.length) return approved
      records.set(id, approved.scenario)
      log(id, 'scenario_approved', approvedBy, text(note) || 'Approved for Scheduler review.')
      for (const other of records.values()) {
        if (other.id !== id && other.state === 'approved' && other.planningInputId === current.planningInputId) {
          other.state = 'superseded'
          other.supersededBy = id
          other.audit = [...(other.audit ?? []), { type: 'scenario_superseded', at: now(), actor: text(approvedBy), detail: `Superseded by ${id}.` }]
          log(other.id, 'scenario_superseded', approvedBy, `Superseded by ${id}.`)
        }
      }
      return { scenario: clone(records.get(id)), errors: [] }
    },
    reject(id, { rejectedBy, reason } = {}) {
      const current = find(id)
      if (!current) return missing(id)
      if (current.state !== 'proposed') return { scenario: null, errors: ['only proposed scenarios may be rejected'] }
      if (!text(rejectedBy)) return { scenario: null, errors: ['rejectedBy is required'] }
      if (!text(reason)) return { scenario: null, errors: ['a reason is required to reject a scenario'] }
      current.state = 'rejected'
      current.rejectedBy = text(rejectedBy)
      current.rejectedAt = now()
      current.rejectionReason = text(reason)
      current.audit = [...(current.audit ?? []), { type: 'scenario_rejected', at: current.rejectedAt, actor: current.rejectedBy, detail: current.rejectionReason }]
      log(id, 'scenario_rejected', rejectedBy, current.rejectionReason)
      return { scenario: clone(current), errors: [] }
    },
    /** Review-only drafts for approved scenarios; rejected and superseded ones are never drafts. */
    drafts: () => [...records.values()].filter((item) => item.state === 'approved').map((item) => buildSchedulerScheduleHandoff(item).handoff),
    scenario: (id) => (find(id) ? clone(find(id)) : null),
    history: () => [...records.values()].map((item) => ({ id: item.id, state: item.state, strategy: item.strategy, planningInputId: item.planningInputId })),
    audit: () => clone(events),
    snapshot: () => clone({ scenarios: [...records.values()], events }),
  }
}
