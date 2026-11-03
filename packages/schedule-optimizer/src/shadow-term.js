import { DEFAULT_CHANGE_COSTS } from './schedule-stability.js'
/**
 * Shadow term and Scheduler hand-off.
 *
 * Shadow mode generates scenarios for a term, compares them with the registrar's plan of record, and hands nothing
 * off. Hand-off is a separate, named decision: once enabled it can create review-only drafts from approved
 * scenarios, each audited and each withdrawable in one action. The optimizer publishes no section, reserves no room
 * and enrolls no student; Scheduler and the Registrar stay the source of truth.
 *
 * The data here is synthetic. `buildShadowTermData` derives a Fall 2027 Pitt main-campus planning input and a
 * registrar plan of record from the synthetic institution, using only aggregate counts per section. A real term
 * replaces that function with an extract of the registrar's plan; nothing downstream changes.
 */
import { defaultDataset } from '@highered/synthetic-data'
import { checkScheduleConstraints } from './engine-contract.js'
import { getDemandEstimate } from './forecasting.js'
import { heuristicEngineAdapter } from './engine-adapters.js'
import { compareToPriorSchedule, evaluateScenarioMetrics, evaluateScenarios } from './scenario-evaluation.js'
import {
  assembleScheduleScenario, buildScheduleSection, buildSchedulerScheduleHandoff, normalizeObjectiveWeights, scheduleMarginFor,
} from './schedule-optimizer.js'

export const SHADOW_SCOPE = Object.freeze({ termId: '2027-fall', campusId: 'pitt-main', baseTermId: '2026-fall' })

/** Stated assumptions behind the synthetic shadow term. Each one is reported with the comparison. */
export const SHADOW_ASSUMPTIONS = Object.freeze({
  demandGrowth: 1.03,
  demandNoise: 0.05,
  lowFactor: 0.85,
  highFactor: 1.15,
  confidence: 0.7,
  minClassShare: 0.25,
  minClassFloor: 5,
  tuitionPerCredit: 1060,
  creditsPerSection: 3,
  instructorCost: 6000,
  roomCost: 0,
  mustOfferBelowLevel: 2000,
})

const text = (value) => String(value ?? '').trim()
const clone = (value) => JSON.parse(JSON.stringify(value))
const round = (value) => Number(value.toFixed(4))

/** A small deterministic generator, so the same seed and term give the same data. */
const seeded = (seed) => {
  let state = 0
  for (const char of String(seed)) state = (state * 31 + char.charCodeAt(0)) >>> 0
  return () => {
    state = (state + 0x6D2B79F5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const patternId = (meeting) => `${meeting.days.join('')}-${meeting.start}-${meeting.end}`
const levelOf = (courseId) => Number((String(courseId).match(/(\d{4})/) ?? [])[1] ?? Infinity)
const idFor = (termId, section) => section.id.replace(SHADOW_SCOPE.baseTermId, termId)

/**
 * The planning input and registrar plan for a shadow term. Demand per section is last term's headcount, waitlist
 * and denied seat requests (counts only, no student identifiers) grown by an assumed rate with seeded noise.
 */
export const buildShadowTermData = ({ dataset = defaultDataset(), seed = 2027, assumptions = {}, scope = SHADOW_SCOPE } = {}) => {
  const rules = { ...SHADOW_ASSUMPTIONS, ...assumptions }
  const { sections, rooms, seatRequests = [] } = dataset.tables
  const base = sections.filter((section) => section.term === scope.baseTermId)
  const random = seeded(`${seed}:${scope.termId}`)
  const denied = new Map()
  for (const request of seatRequests) if (request.status === 'denied') denied.set(request.sectionId, (denied.get(request.sectionId) ?? 0) + 1)

  const patterns = new Map()
  for (const section of base) patterns.set(patternId(section.meeting), { id: patternId(section.meeting), campusId: scope.campusId, ...section.meeting })
  const slots = [...patterns.values()].sort((left, right) => left.id.localeCompare(right.id))
  const length = (slot) => slot.end - slot.start
  const planRooms = rooms.map((room) => ({ id: room.id, capacity: room.capacity, roomType: 'classroom', buildingType: 'academic', campusId: scope.campusId, building: room.building }))
  const instructorIds = [...new Set(base.map((section) => section.instructorId))].sort()

  const offerings = []
  const predictions = []
  const registrar = []
  for (const section of base) {
    const id = idFor(scope.termId, section)
    const demand = Math.max(1, Math.round((section.enrolled + (section.waitlisted ?? 0) + (denied.get(section.id) ?? 0)) * rules.demandGrowth * (1 + (random() * 2 - 1) * rules.demandNoise)))
    const credits = rules.creditsPerSection
    offerings.push({
      id, courseId: section.courseId, courseCode: section.courseId, title: section.courseId, kind: 'course',
      minClassSize: Math.min(section.capacity, Math.max(rules.minClassFloor, Math.ceil(section.capacity * rules.minClassShare))),
      maxClassSize: section.capacity, instructorIds: [section.instructorId],
      availableSlotIds: slots.filter((slot) => slot.days.length === section.meeting.days.length && length(slot) === section.meeting.end - section.meeting.start).map((slot) => slot.id),
      requirementCoverage: [`requirement:${section.courseId}`], programIds: [],
      requirementPriority: Math.max(1, 5 - Math.floor(levelOf(section.courseId) / 1000)),
      mustOffer: levelOf(section.courseId) < rules.mustOfferBelowLevel,
      revenuePerSeat: credits * rules.tuitionPerCredit, instructorCost: rules.instructorCost, roomCost: rules.roomCost,
    })
    predictions.push({
      offeringId: id, predictedDemand: demand, lowDemand: Math.floor(demand * rules.lowFactor), highDemand: Math.ceil(demand * rules.highFactor), confidence: rules.confidence,
    })
    registrar.push({ offeringId: id, slotId: patternId(section.meeting), roomId: section.roomId, instructorId: section.instructorId, capacity: section.capacity })
  }

  const planningInput = {
    id: `shadow-${scope.campusId}-${scope.termId}`, termId: scope.termId, catalogReleaseId: dataset.tables.catalogReleases?.[0]?.id ?? 'synthetic-catalog',
    scope: { type: 'campus', ids: [scope.campusId] },
    sourceSnapshot: { source: 'synthetic', baseTerm: scope.baseTermId, seed: String(seed) },
    offerings, slots, rooms: planRooms,
    instructors: instructorIds.map((id) => ({ id, availableSlotIds: slots.map((slot) => slot.id) })),
    demandForecast: {
      model: { id: 'shadow-rollover-baseline', version: '1.0.0' }, dataAsOf: dataset.meta?.asOf ?? '2026-10-18',
      featureSources: ['historical_enrollment', 'waitlist_history', 'seat_request_history'], predictions,
    },
  }
  return { planningInput, registrarPlan: registrar, assumptions: rules, scope: { ...scope }, provenance: { data: 'synthetic', baseSections: base.length, seed: String(seed) } }
}

/** The registrar's plan of record as a scenario, so it is measured and checked exactly like a generated one. */
export const registrarPlanScenario = (input, registrarPlan) => {
  const offerings = new Map(input.offerings.map((item) => [item.id, item]))
  const slots = new Map(input.slots.map((item) => [item.id, item]))
  const rooms = new Map(input.rooms.map((item) => [item.id, item]))
  const instructors = new Map(input.instructors.map((item) => [item.id, item]))
  const sections = registrarPlan.map((entry) => {
    const offering = offerings.get(entry.offeringId)
    const demand = getDemandEstimate(offering, input.demandForecast)
    const expectedEnrollment = Math.min(demand.expected, entry.capacity)
    return buildScheduleSection(offering, {
      slot: slots.get(entry.slotId), room: rooms.get(entry.roomId), instructor: instructors.get(entry.instructorId),
      capacity: entry.capacity, expectedEnrollment, demand, margin: scheduleMarginFor(offering, expectedEnrollment), score: 0,
    })
  })
  return assembleScheduleScenario({
    input, strategy: { id: 'registrar-plan', label: 'Registrar plan of record' }, weights: normalizeObjectiveWeights(),
    solver: { id: 'registrar-plan', version: input.termId, type: 'registrar_plan' }, sections, unassigned: [], id: `registrar-plan-${input.id}`,
    auditDetail: `${sections.length} section(s) in the registrar plan of record.`,
  })
}

const countBy = (violations) => violations.reduce((counts, item) => ({ ...counts, [item.rule]: (counts[item.rule] ?? 0) + 1 }), {})

/**
 * Run the optimizer on a term without handing anything off, and compare each scenario with the registrar plan. The
 * comparison is plan against plan under the same demand forecast; outcomes for a future term are not known.
 */
export const runShadowTerm = async ({ data = buildShadowTermData(), engine = heuristicEngineAdapter, disruptions = [], now = () => new Date().toISOString() } = {}) => {
  const { planningInput, registrarPlan } = data
  const prior = new Map(registrarPlan.map((entry) => [entry.offeringId, entry]))
  const input = { ...planningInput, offerings: planningInput.offerings.map((offering) => ({ ...offering, priorAssignment: offering.priorAssignment ?? prior.get(offering.id) })) }
  const withoutCost = await evaluateScenarios({ input: { ...input, changeCostWeight: 0 }, engine, priorSchedule: registrarPlan })
  if (withoutCost.errors.length) return { report: null, scenarios: [], errors: withoutCost.errors }
  const result = await evaluateScenarios({ input, engine, disruptions, priorSchedule: registrarPlan })
  if (result.errors.length) return { report: null, scenarios: [], errors: result.errors }
  const registrar = registrarPlanScenario(input, registrarPlan)
  const registrarMetrics = Object.fromEntries(['low', 'expected', 'high'].map((demandCase) => [demandCase, evaluateScenarioMetrics(input, registrar, demandCase)]))
  const registrarViolations = checkScheduleConstraints(input, registrar)
  const base = registrarMetrics.expected

  const scenarios = result.evaluations.map((evaluation) => {
    const expected = evaluation.metrics.expected
    const changes = evaluation.againstPrior.summary
    return {
      scenarioId: evaluation.scenarioId, strategy: evaluation.strategy, engine: evaluation.engine,
      metrics: expected,
      constraintViolations: evaluation.constraintViolations.length,
      againstRegistrar: {
        demandServed: expected.demand.served - base.demand.served,
        unmetDemand: expected.demand.unmet - base.demand.unmet,
        fillRate: round(expected.fillRate - base.fillRate),
        margin: Number((expected.margin - base.margin).toFixed(2)),
        mustOfferScheduled: expected.requiredCoverage.mustOffer.scheduled - base.requiredCoverage.mustOffer.scheduled,
        unassigned: expected.unassigned.length - base.unassigned.length,
      },
      changes,
      movementComparison: {
        withChangeCost: { ...evaluation.againstPrior, demandServed: expected.demand.served },
        withoutChangeCost: { ...withoutCost.evaluations.find((item) => item.strategy === evaluation.strategy).againstPrior, demandServed: withoutCost.evaluations.find((item) => item.strategy === evaluation.strategy).metrics.expected.demand.served },
        changeCostWeight: input.changeCostWeight ?? 1,
        changeCosts: { ...DEFAULT_CHANGE_COSTS, ...input.changeCosts },
      },
      forcedChanges: evaluation.againstPrior.changed.filter((item) => item.forced).length,
      stress: evaluation.stress.map((item) => ({ disruption: item.disruption, change: item.change, constraintViolations: item.constraintViolations.length })),
    }
  })

  const report = {
    id: `shadow-report-${input.id}`, termId: input.termId, campusId: data.scope.campusId, generatedAt: now(),
    mode: 'shadow', handedOff: false, published: false,
    provenance: { ...data.provenance, forecast: 'rollover baseline; not a registry-approved model', planningInputId: input.id },
    assumptions: clone(data.assumptions),
    registrar: {
      sections: registrar.sections.length, metrics: registrarMetrics,
      constraintViolations: { count: registrarViolations.length, byRule: countBy(registrarViolations) },
    },
    scenarios, leaders: result.leaders,
    notes: ['Plan against plan under one forecast; actual Fall 2027 enrollment is not known yet.', 'No scenario was handed off and no section was published.'],
  }
  return { report, scenarios: result.scenarios, registrarScenario: registrar, errors: [] }
}

/**
 * Hand-off control. It starts in shadow mode, where nothing can be handed off. Enabling it is a named decision that
 * needs a shadow report; after that an approved scenario can become a review-only draft. Every draft can be withdrawn
 * in one action, and hand-off can be switched off again without touching drafts already created.
 */
export const createSchedulerHandoffControl = ({ decisionLog, now = () => new Date().toISOString() } = {}) => {
  let enabled = false
  const drafts = new Map()
  const events = []
  const log = (type, actor, detail, draftId = null) => events.push({ type, at: now(), actor: text(actor) || null, draftId, detail })

  return {
    mode: () => (enabled ? 'handoff' : 'shadow'),
    enable({ enabledBy, report } = {}) {
      if (!text(enabledBy)) return { ok: false, errors: ['enabledBy is required'] }
      if (!report || report.mode !== 'shadow' || !report.registrar || !report.scenarios?.length) return { ok: false, errors: ['a shadow report with a registrar comparison is required to enable hand-off'] }
      enabled = true
      log('handoff_enabled', enabledBy, `Enabled after ${report.id}.`)
      return { ok: true, errors: [] }
    },
    disable({ disabledBy, reason } = {}) {
      if (!text(disabledBy) || !text(reason)) return { ok: false, errors: ['disabledBy and a reason are required'] }
      enabled = false
      log('handoff_disabled', disabledBy, text(reason))
      return { ok: true, errors: [] }
    },
    /** A review-only draft from an approved scenario. Nothing is published, reserved or enrolled. */
    createDraft(scenarioId, { requestedBy } = {}) {
      if (!enabled) return { draft: null, errors: ['hand-off is not enabled: the term is in shadow mode'] }
      if (!text(requestedBy)) return { draft: null, errors: ['requestedBy is required'] }
      const scenario = decisionLog?.scenario(scenarioId)
      if (!scenario) return { draft: null, errors: [`unknown scenario: ${text(scenarioId)}`] }
      const built = buildSchedulerScheduleHandoff(scenario)
      if (built.errors.length) return { draft: null, errors: built.errors }
      if ([...drafts.values()].some((item) => item.scenarioId === scenarioId && item.status === 'draft_scheduler_review')) return { draft: null, errors: [`a draft already exists for ${scenarioId}`] }
      const id = `draft-${drafts.size + 1}-${built.handoff.id}`
      const draft = { id, scenarioId, status: 'draft_scheduler_review', createdAt: now(), createdBy: text(requestedBy), published: false, handoff: built.handoff }
      drafts.set(id, draft)
      log('draft_created', requestedBy, `Draft from ${scenarioId}.`, id)
      return { draft: clone(draft), errors: [] }
    },
    /** One action: the draft is withdrawn and the optimizer holds nothing further for it. */
    rollback(draftId, { by, reason } = {}) {
      const draft = drafts.get(draftId)
      if (!draft) return { draft: null, errors: [`unknown draft: ${text(draftId)}`] }
      if (draft.status !== 'draft_scheduler_review') return { draft: null, errors: ['only an open draft can be rolled back'] }
      if (!text(by) || !text(reason)) return { draft: null, errors: ['by and a reason are required'] }
      draft.status = 'withdrawn'
      draft.withdrawnAt = now()
      draft.withdrawnBy = text(by)
      draft.withdrawnReason = text(reason)
      log('draft_withdrawn', by, text(reason), draftId)
      return { draft: clone(draft), errors: [] }
    },
    drafts: () => [...drafts.values()].map(clone),
    openDrafts: () => [...drafts.values()].filter((draft) => draft.status === 'draft_scheduler_review').map(clone),
    audit: () => clone(events),
    snapshot: () => clone({ enabled, drafts: [...drafts.values()], events }),
  }
}
