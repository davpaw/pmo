import { assignmentMatches, assignmentChangeCost, validateStabilityInput } from './schedule-stability.js'
import { getDemandEstimate, validateDemandForecast } from './forecasting.js'
import { advanceFlowDesignerSimulation, createFlowDesignerSimulation, createFlowDesignerWorkspace } from '@highered/flow-designer'

export const SCHEDULE_SCOPE_TYPES = Object.freeze(['major', 'minor', 'elective', 'lab', 'school', 'campus', 'institution'])
export const SCHEDULE_SCENARIO_STATES = Object.freeze(['proposed', 'approved', 'rejected', 'superseded'])
export const DEFAULT_OBJECTIVE_WEIGHTS = Object.freeze({ access: 0.35, fill: 0.25, margin: 0.2, choice: 0.1, resourceEfficiency: 0.1 })
export const SCHEDULE_SOLVER = Object.freeze({ id: 'highered-constraint-heuristic', version: '1.0.0', type: 'deterministic_constraint_heuristic' })

const clone = (value) => JSON.parse(JSON.stringify(value))
const text = (value) => String(value ?? '').trim()
const number = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback
const unique = (values = []) => [...new Set((Array.isArray(values) ? values : []).map(text).filter(Boolean))]
const has = (values, value) => !Array.isArray(values) || !values.length || values.includes(value)
const overlap = (left = [], right = []) => left.some((value) => right.includes(value))
const slug = (value = '') => text(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export const normalizeObjectiveWeights = (weights = {}) => {
  const candidate = { ...DEFAULT_OBJECTIVE_WEIGHTS, ...weights }
  const total = Object.values(candidate).reduce((sum, value) => sum + Math.max(0, number(value)), 0)
  return total ? Object.fromEntries(Object.entries(candidate).map(([key, value]) => [key, Math.max(0, number(value)) / total])) : { ...DEFAULT_OBJECTIVE_WEIGHTS }
}

export const validateSchedulePlanningInput = (input = {}) => {
  const errors = []
  if (!text(input.id)) errors.push('planning input id is required')
  if (!text(input.termId)) errors.push('termId is required')
  if (!text(input.catalogReleaseId)) errors.push('catalogReleaseId is required')
  if (!SCHEDULE_SCOPE_TYPES.includes(input.scope?.type)) errors.push('scope.type is invalid')
  if (!unique(input.scope?.ids).length) errors.push('scope.ids are required')
  if (!Array.isArray(input.offerings) || !input.offerings.length) errors.push('offerings are required')
  if (!Array.isArray(input.rooms) || !input.rooms.length) errors.push('rooms are required')
  if (!Array.isArray(input.slots) || !input.slots.length) errors.push('slots are required')
  if (!Array.isArray(input.instructors) || !input.instructors.length) errors.push('instructors are required')
  const ids = new Set()
  for (const offering of input.offerings || []) {
    if (!text(offering.id)) errors.push('offering.id is required')
    if (ids.has(offering.id)) errors.push(`duplicate offering.id: ${offering.id}`)
    ids.add(offering.id)
    const lower = number(offering.minClassSize, 1)
    const upper = number(offering.maxClassSize)
    if (!text(offering.courseId)) errors.push(`${offering.id || 'offering'}: courseId is required`)
    if (!Number.isInteger(lower) || lower < 1) errors.push(`${offering.id || 'offering'}: minClassSize must be at least one`)
    if (!Number.isInteger(upper) || upper < lower) errors.push(`${offering.id || 'offering'}: maxClassSize must be at least minClassSize`)
    if (!unique(offering.instructorIds).length) errors.push(`${offering.id || 'offering'}: instructorIds are required`)
  }
  for (const room of input.rooms || []) {
    if (!text(room.id)) errors.push('room.id is required')
    if (!Number.isInteger(number(room.capacity)) || number(room.capacity) < 1) errors.push(`${room.id || 'room'}: capacity must be at least one`)
    if (!text(room.roomType)) errors.push(`${room.id || 'room'}: roomType is required`)
  }
  for (const instructor of input.instructors || []) {
    if (!text(instructor.id)) errors.push('instructor.id is required')
    if (!Array.isArray(instructor.availableSlotIds)) errors.push(`${instructor.id || 'instructor'}: availableSlotIds are required`)
  }
  if (input.demandForecast) errors.push(...validateDemandForecast(input.demandForecast))
  errors.push(...validateStabilityInput(input))
  return unique(errors)
}

export const SCHEDULE_STRATEGIES = Object.freeze([
  { id: 'access', label: 'Access first', weights: { access: 0.55, fill: 0.2, margin: 0.05, choice: 0.1, resourceEfficiency: 0.1 } },
  { id: 'balanced', label: 'Balanced plan', weights: DEFAULT_OBJECTIVE_WEIGHTS },
  { id: 'margin', label: 'Margin protected', weights: { access: 0.15, fill: 0.2, margin: 0.5, choice: 0.05, resourceEfficiency: 0.1 } },
])

const getOfferingSlots = (offering, slots) => slots.filter((slot) => has(offering.availableSlotIds, slot.id))
const roomMatchesOffering = (room, offering) => (
  has(offering.allowedRoomTypes, room.roomType)
  && has(offering.allowedBuildingTypes, room.buildingType)
  && room.capacity >= number(offering.minClassSize, 1)
)
const roomAvailable = (room, slotId) => has(room.availableSlotIds, slotId)
const instructorAvailable = (instructor, slotId) => Array.isArray(instructor.availableSlotIds) && instructor.availableSlotIds.includes(slotId)

export const scheduleMarginFor = (offering, expectedEnrollment) => (
  expectedEnrollment * number(offering.revenuePerSeat)
  - number(offering.instructorCost)
  - number(offering.materialCost)
  - number(offering.roomCost)
)

export const scheduleOptionScore = ({ offering, room, expectedEnrollment, capacity, margin, weights, strategy }) => {
  const fill = capacity ? Math.min(1, expectedEnrollment / capacity) : 0
  const access = Math.min(1, capacity / Math.max(number(offering.maxClassSize), expectedEnrollment, 1))
  const normalizedMargin = Math.max(0, margin) / Math.max(1, expectedEnrollment * Math.max(number(offering.revenuePerSeat), 1))
  const choice = strategy === 'access' ? room.capacity / Math.max(1, number(offering.maxClassSize)) : 1 / Math.max(1, room.capacity)
  const resourceEfficiency = fill
  return weights.access * access + weights.fill * fill + weights.margin * normalizedMargin + weights.choice * choice + weights.resourceEfficiency * resourceEfficiency
}

const candidateOptions = ({ offering, input, state, weights, strategy }) => {
  const demand = getDemandEstimate(offering, input.demandForecast)
  const options = []
  for (const slot of getOfferingSlots(offering, input.slots)) {
    for (const room of input.rooms.filter((candidate) => roomMatchesOffering(candidate, offering) && roomAvailable(candidate, slot.id))) {
      if (state.roomSlots.has(`${room.id}:${slot.id}`)) continue
      if (overlap(unique(offering.cohortGroupIds), state.cohortGroupsBySlot.get(slot.id) || [])) continue
      const capacity = Math.min(number(offering.maxClassSize), number(room.capacity))
      if (capacity < number(offering.minClassSize, 1)) continue
      const expectedEnrollment = Math.min(demand.expected, capacity)
      const margin = scheduleMarginFor(offering, expectedEnrollment)
      if (!offering.mustOffer && number(input.hardLimits?.minimumMargin, Number.NEGATIVE_INFINITY) > margin) continue
      for (const instructor of input.instructors.filter((candidate) => offering.instructorIds.includes(candidate.id) && instructorAvailable(candidate, slot.id))) {
        if (state.instructorSlots.has(`${instructor.id}:${slot.id}`)) continue
        const maxSections = number(instructor.maxSections, Number.POSITIVE_INFINITY)
        if ((state.instructorSections.get(instructor.id) || 0) >= maxSections) continue
        const assignment = { slot, room, instructor }
        if (offering.pinned && !assignmentMatches(offering.priorAssignment, assignment)) continue
        const score = scheduleOptionScore({ offering, room, expectedEnrollment, capacity, margin, weights, strategy }) - assignmentChangeCost(offering, assignment, input)
        options.push({ slot, room, instructor, capacity, expectedEnrollment, margin, demand, score })
      }
    }
  }
  return options.sort((left, right) => right.score - left.score || left.slot.id.localeCompare(right.slot.id) || left.room.id.localeCompare(right.room.id) || left.instructor.id.localeCompare(right.instructor.id))
}

const offeringPriority = (offering, input, strategy) => {
  const demand = getDemandEstimate(offering, input.demandForecast)
  const requirement = number(offering.requirementPriority) + (offering.mustOffer ? 10_000 : 0)
  const financial = scheduleMarginFor(offering, demand.expected)
  return strategy === 'margin' ? requirement * 1000 + financial : requirement * 1000 + demand.expected
}

const summarizeScenario = (sections, unassigned) => {
  const expectedEnrollment = sections.reduce((sum, section) => sum + section.expectedEnrollment, 0)
  const capacity = sections.reduce((sum, section) => sum + section.capacity, 0)
  const margin = sections.reduce((sum, section) => sum + section.margin, 0)
  return {
    openedSections: sections.length,
    unassignedOfferings: unassigned.length,
    expectedEnrollment,
    plannedCapacity: capacity,
    expectedFillRate: capacity ? Number((expectedEnrollment / capacity).toFixed(4)) : 0,
    expectedMargin: Number(margin.toFixed(2)),
  }
}

/** One section for a chosen option; shared by every engine so sections look the same whoever solved them. */
export const buildScheduleSection = (offering, option) => ({
  id: `optimized-${slug(offering.id)}-${slug(option.slot.id)}-${slug(option.room.id)}`,
  offeringId: offering.id,
  courseId: offering.courseId,
  courseCode: offering.courseCode || offering.courseId,
  title: offering.title || offering.courseId,
  kind: offering.kind || 'course',
  slotId: option.slot.id,
  roomId: option.room.id,
  roomType: option.room.roomType,
  buildingType: option.room.buildingType || null,
  campusId: option.room.campusId || option.slot.campusId || null,
  instructorId: option.instructor.id,
  capacity: option.capacity,
  minClassSize: number(offering.minClassSize, 1),
  expectedEnrollment: option.expectedEnrollment,
  demandRange: { low: option.demand.low, expected: option.demand.expected, high: option.demand.high, confidence: option.demand.confidence },
  margin: Number(option.margin.toFixed(2)),
  requirementCoverage: unique(offering.requirementCoverage),
  programIds: unique(offering.programIds),
  explanation: {
    reason: `Assigned ${option.room.id}, ${option.slot.id}, and ${option.instructor.id} while satisfying room type, room capacity, availability, instructor availability, cohort conflict, and class-size limits.`,
    forecastModel: option.demand.model,
    objectiveScore: Number(option.score.toFixed(4)),
  },
})

/** The scenario envelope for a set of sections; engines supply the solver identity and any extra fields. */
export const assembleScheduleScenario = ({ input, strategy, weights, solver, sections, unassigned, id, auditDetail, extra = {} }) => ({
  id: id || `scenario-${slug(input.id)}-${strategy.id}`,
  state: 'proposed', strategy: strategy.id, strategyLabel: strategy.label,
  planningInputId: input.id, catalogReleaseId: input.catalogReleaseId, termId: input.termId, scope: clone(input.scope),
  sourceSnapshot: clone(input.sourceSnapshot || {}), objectiveWeights: weights, solver,
  sections, unassigned, metrics: summarizeScenario(sections, unassigned),
  ...extra,
  audit: [{ type: 'scenario_generated', at: new Date().toISOString(), detail: auditDetail || `${sections.length} feasible section(s) generated.` }],
})

const buildScenario = (input, strategy) => {
  const weights = normalizeObjectiveWeights({ ...input.objectiveWeights, ...strategy.weights })
  const state = { roomSlots: new Set(), instructorSlots: new Set(), instructorSections: new Map(), cohortGroupsBySlot: new Map() }
  const sections = []
  const unassigned = []
  const offerings = [...input.offerings].sort((left, right) => Number(Boolean(right.pinned)) - Number(Boolean(left.pinned)) || offeringPriority(right, input, strategy.id) - offeringPriority(left, input, strategy.id) || left.id.localeCompare(right.id))
  for (const offering of offerings) {
    const option = candidateOptions({ offering, input, state, weights, strategy: strategy.id })[0]
    if (!option) {
      unassigned.push({ offeringId: offering.id, courseId: offering.courseId, reason: 'No room, instructor, time, capacity, cohort, or margin-compliant assignment was feasible.' })
      continue
    }
    state.roomSlots.add(`${option.room.id}:${option.slot.id}`)
    state.instructorSlots.add(`${option.instructor.id}:${option.slot.id}`)
    state.instructorSections.set(option.instructor.id, (state.instructorSections.get(option.instructor.id) || 0) + 1)
    state.cohortGroupsBySlot.set(option.slot.id, unique([...(state.cohortGroupsBySlot.get(option.slot.id) || []), ...unique(offering.cohortGroupIds)]))
    sections.push(buildScheduleSection(offering, option))
  }
  return assembleScheduleScenario({ input, strategy, weights, solver: SCHEDULE_SOLVER, sections, unassigned })
}

/** Generate access, balanced, and margin-focused feasible scenarios from one immutable planning snapshot. */
export const buildOptimizedSchedules = (input = {}) => {
  const errors = validateSchedulePlanningInput(input)
  if (errors.length) return { scenarios: [], errors }
  const scenarios = SCHEDULE_STRATEGIES.map((strategy) => buildScenario(input, strategy))
  const pinned = new Set(input.offerings.filter((offering) => offering.pinned).map((offering) => offering.id))
  const pinErrors = [...new Set(scenarios.flatMap((scenario) => scenario.unassigned.filter((entry) => pinned.has(entry.offeringId)).map((entry) => `${entry.offeringId}: pinned assignment violates a hard constraint`)))]
  return pinErrors.length ? { scenarios: [], errors: pinErrors } : { scenarios, errors: [] }
}

/** Stress a scenario against low, expected, and high demand without changing its approved assignments. */
export const simulateScheduleScenario = (scenario = {}) => {
  if (!scenario.id || !Array.isArray(scenario.sections)) return { simulations: [], errors: ['a schedule scenario with sections is required'] }
  const simulations = ['low', 'expected', 'high'].map((caseId) => {
    const enrollment = scenario.sections.reduce((sum, section) => sum + Math.min(section.capacity, number(section.demandRange?.[caseId])), 0)
    const capacity = scenario.sections.reduce((sum, section) => sum + section.capacity, 0)
    const belowMinimum = scenario.sections.filter((section) => number(section.demandRange?.[caseId]) < section.minClassSize).map((section) => section.offeringId)
    return {
      case: caseId,
      enrollment,
      capacity,
      fillRate: capacity ? Number((enrollment / capacity).toFixed(4)) : 0,
      belowMinimum,
      risk: belowMinimum.length ? 'review_required' : caseId === 'high' && enrollment >= capacity ? 'capacity_pressure' : 'within_plan',
    }
  })
  return { simulations, errors: [] }
}

/** Map a generated schedule scenario to the shared Scheduler-style decision graph. */
export const buildScheduleDecisionFlowDesign = (scenario = {}) => {
  if (!scenario.id || !Array.isArray(scenario.sections)) return { workspace: null, errors: ['a schedule scenario with sections is required'] }
  return createFlowDesignerWorkspace({
    id: `schedule-decision-${slug(scenario.id)}`,
    title: `Schedule decision · ${scenario.id}`,
    nodes: [
      { id: 'snapshot-input', label: 'Read approved planning snapshot', type: 'input' },
      { id: 'feasibility-decision', label: 'Are all offerings feasible?', type: 'decision' },
      { id: 'demand-simulation', label: 'Simulate selected demand case', type: 'calculation' },
      { id: 'risk-decision', label: 'Does the case need operational review?', type: 'decision' },
      { id: 'schedule-ready', label: 'Prepare Scheduler review draft', type: 'output' },
      { id: 'schedule-review', label: 'Route to planning review', type: 'output' },
    ],
    edges: [
      { id: 'snapshot-to-feasibility', source: 'snapshot-input', target: 'feasibility-decision', label: 'then' },
      { id: 'feasible-to-simulation', source: 'feasibility-decision', target: 'demand-simulation', label: 'YES' },
      { id: 'infeasible-to-review', source: 'feasibility-decision', target: 'schedule-review', label: 'NO' },
      { id: 'simulation-to-risk', source: 'demand-simulation', target: 'risk-decision', label: 'then' },
      { id: 'risk-to-review', source: 'risk-decision', target: 'schedule-review', label: 'YES' },
      { id: 'risk-to-ready', source: 'risk-decision', target: 'schedule-ready', label: 'NO' },
    ],
    repositoryElements: [
      { logical_id: 'schedule.snapshot', name: 'Read planning snapshot', execution_type: 'mapper' },
      { logical_id: 'schedule.feasibility', name: 'Check schedule feasibility', execution_type: 'decision' },
      { logical_id: 'schedule.demand', name: 'Simulate demand case', execution_type: 'mapper' },
      { logical_id: 'schedule.review', name: 'Route planning review', execution_type: 'task' },
    ],
    inputPrompts: [{ name: 'demand_case', label: 'Demand case', required: true, options: ['low', 'expected', 'high'] }],
    policies: ['Simulation does not assign rooms, activate Scheduler, publish a schedule, or enroll a student.'],
  })
}

/** Start a step-through schedule decision simulation for low, expected, or high demand. */
export const createScheduleDecisionSimulation = ({ scenario, demandCase = 'expected' } = {}) => {
  const design = buildScheduleDecisionFlowDesign(scenario)
  if (design.errors.length) return { workspace: null, simulation: null, simulationCase: null, errors: design.errors }
  const simulated = simulateScheduleScenario(scenario)
  const simulationCase = simulated.simulations.find((item) => item.case === demandCase)
  if (!simulationCase) return { workspace: null, simulation: null, simulationCase: null, errors: ['demand case is invalid'] }
  const started = createFlowDesignerSimulation({ workspace: design.workspace, scenario: { scenarioId: scenario.id, demandCase, ...simulationCase } })
  return { workspace: design.workspace, simulation: started.simulation, simulationCase, errors: started.errors }
}

/** Advance one schedule decision node using actual scenario feasibility and simulated risk. */
export const advanceScheduleDecisionSimulation = ({ workspace, simulation, scenario, simulationCase } = {}) =>
  advanceFlowDesignerSimulation({
    workspace,
    simulation,
    evaluateNode: ({ node }) => {
      if (node.id === 'feasibility-decision') return { branch: scenario?.unassigned?.length ? 'NO' : 'YES', explanation: scenario?.unassigned?.length ? `${scenario.unassigned.length} offering(s) are unassigned.` : 'Every offering has a feasible assignment.' }
      if (node.id === 'risk-decision') return { branch: simulationCase?.risk === 'within_plan' ? 'NO' : 'YES', explanation: simulationCase?.risk || 'review_required' }
      if (node.id === 'demand-simulation') return { explanation: `${simulationCase?.case || 'selected'} demand: ${simulationCase?.enrollment || 0}/${simulationCase?.capacity || 0} planned seats.` }
      return { explanation: 'Read-only schedule decision stage.' }
    },
  })

/** Approval is explicit and creates an audit record; it does not activate Scheduler. */
export const approveScheduleScenario = (scenario = {}, { approvedBy, note = '', approvedAt = new Date().toISOString() } = {}) => {
  if (scenario.state !== 'proposed') return { scenario: null, errors: ['only proposed scenarios may be approved'] }
  if (!text(approvedBy)) return { scenario: null, errors: ['approvedBy is required'] }
  return {
    scenario: {
      ...clone(scenario), state: 'approved', approvedBy: text(approvedBy), approvedAt,
      audit: [...(scenario.audit || []), { type: 'scenario_approved', at: approvedAt, actor: text(approvedBy), detail: text(note) || 'Approved for Scheduler review.' }],
    },
    errors: [],
  }
}

/** Build a review-only Scheduler handoff; downstream publication remains Scheduler/Registrar-owned. */
export const buildSchedulerScheduleHandoff = (scenario = {}) => {
  if (scenario.state !== 'approved') return { handoff: null, errors: ['only approved scenarios may be handed to Scheduler'] }
  return {
    handoff: {
      id: `schedule-handoff-${slug(scenario.id)}`,
      status: 'draft_scheduler_review',
      catalogReleaseId: scenario.catalogReleaseId,
      termId: scenario.termId,
      scope: clone(scenario.scope),
      scenarioId: scenario.id,
      approvedBy: scenario.approvedBy,
      approvedAt: scenario.approvedAt,
      sections: scenario.sections.map((section) => ({
        sectionId: section.id, courseId: section.courseId, offeringId: section.offeringId, slotId: section.slotId,
        roomId: section.roomId, instructorId: section.instructorId, capacity: section.capacity,
      })),
      policy: 'Scheduler and Registrar must validate and publish this draft; this handoff does not create a section, reserve a room, or enroll a student.',
    },
    errors: [],
  }
}
