import { forecastCohort } from './forecast.js'
import { twinSectionSeats, twinSupply, withAddedSeats } from './supply.js'

/**
 * Proposal simulation: what would happen if this proposal were approved?
 *
 * A simulator reads a drafted proposal and the twin and returns the
 * `{ scenarios, impacts, violations }` an approver sees. It never writes
 * anything. Each adapter owns the steps of the work units it understands and
 * reads only the payload and the twin, so a new kind of proposal gets a new
 * adapter and nothing else changes.
 *
 * Adapter: `{ id, workUnitIds, run({ proposal, steps, twin, services, now }) }`
 * returning `{ impacts?, scenarios?, violations? }`. Impacts merge by key.
 */

const COURSE_CREDITS_FALLBACK = 4

const ACADEMIC_PLAN = 'highered.academics.academic-plan'
const SCHEDULE_PLAN = 'highered.registration.schedule-plan'
const EXCEPTION_REVIEW = 'highered.aid-eligibility.exception-review'
const PAYMENT_PLAN = 'highered.finances.payment-plan'
const PLANNING_INPUT = 'highered.schedule-optimizer.planning-input'

const courseCreditsFrom = (services) => (courseId) => services?.catalog?.course?.(courseId)?.credits ?? COURSE_CREDITS_FALLBACK

/** Graduation timing for a plan change, given the seats that actually exist. */
export const academicAdapter = {
  id: 'academic',
  workUnitIds: [ACADEMIC_PLAN],
  run({ steps, twin, services, now }) {
    const graduation = []
    const violations = []
    const scenarios = []
    for (const { payload } of steps) {
      if (!Array.isArray(payload.plannedCourseIds)) continue
      const forecast = forecastCohort({
        cohort: [{ studentId: payload.studentId, remainingCourseIds: payload.plannedCourseIds, deadline: payload.deadline ?? null, creditsPerTerm: payload.creditsPerTerm }],
        supply: twinSupply(twin),
        now,
        courseCredits: courseCreditsFrom(services),
      })
      const [student] = forecast.students
      graduation.push({
        studentId: payload.studentId,
        graduationTerm: student.probable.graduationTerm,
        graduationEndsOn: student.probable.graduationEndsOn,
        deadline: payload.deadline ?? null,
        meetsDeadline: student.onTrack,
        termsLate: student.termsLate,
        blockedBy: student.blockedBy,
      })
      scenarios.push({
        id: `plan:${payload.studentId}`,
        label: `${payload.studentId} follows the planned courses with the seats that exist now`,
        outcome: { graduationTerm: student.probable.graduationTerm, meetsDeadline: student.onTrack },
        assumptions: forecast.assumptions,
      })
      if (payload.deadline && !student.onTrack) {
        violations.push({
          code: 'deadline-missed',
          severity: 'high',
          message: `${payload.studentId} would finish ${student.probable.graduationTerm ?? 'after the planning horizon'}, after the ${payload.deadline} deadline${student.supplyLimited ? ' because seats run out' : ''}.`,
        })
      }
    }
    return { impacts: { graduation }, scenarios, violations }
  },
}

/** Seat headroom for the courses a schedule plan asks for. */
export const scheduleAdapter = {
  id: 'schedule',
  workUnitIds: [SCHEDULE_PLAN],
  run({ steps, twin }) {
    const seats = []
    const violations = []
    for (const { payload } of steps) {
      for (const courseId of payload.courseIds || []) {
        const view = twin.getEntity({ type: 'course', id: courseId })?.derived.sectionDemand
        if (!view) continue
        seats.push({ courseId, seats: view.seats, demand: view.demand, remaining: view.remaining, status: view.status })
        if (view.status === 'full' || view.status === 'over') {
          violations.push({ code: 'no-seat', severity: 'medium', message: `${courseId} has no open seat; the student would start on a waitlist.` })
        }
      }
    }
    return { impacts: { seats }, violations }
  },
}

/** Aid exposure the plan change carries. */
export const aidAdapter = {
  id: 'aid',
  workUnitIds: [EXCEPTION_REVIEW],
  run({ steps }) {
    const aid = steps.map(({ payload }) => ({ studentId: payload.studentId, aidRisk: payload.aidRisk, sapStatus: payload.sapStatus ?? null, reasons: payload.reasons ?? [] }))
    const violations = aid.filter((item) => item.aidRisk === 'high')
      .map((item) => ({ code: 'aid-at-risk', severity: 'high', message: `${item.studentId} has high aid risk.` }))
    return { impacts: { aid }, violations }
  },
}

/** Cost change and open balance. */
export const accountAdapter = {
  id: 'account',
  workUnitIds: [PAYMENT_PLAN],
  run({ steps }) {
    return { impacts: { cost: steps.map(({ payload }) => ({ studentId: payload.studentId, deltaMinor: payload.deltaMinor, balanceMinor: payload.balanceMinor })) } }
  },
}

/**
 * The cohort before and after opening sections. Needs `services.cohort()`; a
 * proposal with no cohort to measure against is left unsimulated.
 */
export const capacityAdapter = {
  id: 'capacity',
  workUnitIds: [PLANNING_INPUT],
  run({ steps, twin, services, now }) {
    const opening = steps.filter(({ payload }) => payload.sectionsToOpen > 0 && payload.termId)
    const cohort = services?.cohort?.()
    if (!opening.length || !cohort?.length) return {}
    const supply = twinSupply(twin)
    const seatsPerSection = twinSectionSeats(twin)
    const additions = opening.flatMap(({ payload }) => (payload.courseIds || []).map((courseId) => ({
      courseId, termId: payload.termId, seats: payload.sectionsToOpen * (payload.seatsPerSection ?? seatsPerSection(courseId)),
    })))
    const common = { cohort, now, courseCredits: courseCreditsFrom(services) }
    const before = forecastCohort({ ...common, supply })
    const after = forecastCohort({ ...common, supply: withAddedSeats(supply, additions) })
    const violations = after.summary.atRisk
      ? [{ code: 'students-still-late', severity: 'medium', message: `${after.summary.atRisk} students would still miss their deadline after these sections open.` }]
      : []
    return {
      impacts: {
        capacity: {
          sectionsOpened: opening.reduce((total, { payload }) => total + payload.sectionsToOpen, 0),
          seatsAdded: additions.reduce((total, item) => total + item.seats, 0),
          atRiskBefore: before.summary.atRisk,
          atRiskAfter: after.summary.atRisk,
          rescued: before.summary.atRisk - after.summary.atRisk,
        },
      },
      scenarios: [
        { id: 'capacity:before', label: 'Cohort with the seats that exist now', outcome: { onTrack: before.summary.onTrack, atRisk: before.summary.atRisk }, assumptions: before.assumptions },
        { id: 'capacity:after', label: 'Cohort after the proposed sections open', outcome: { onTrack: after.summary.onTrack, atRisk: after.summary.atRisk }, assumptions: after.assumptions },
      ],
      violations,
    }
  },
}

export const DEFAULT_ADAPTERS = Object.freeze([academicAdapter, scheduleAdapter, aidAdapter, accountAdapter, capacityAdapter])

const mergeImpacts = (target, incoming = {}) => {
  for (const [key, value] of Object.entries(incoming)) {
    target[key] = Array.isArray(value) && Array.isArray(target[key]) ? [...target[key], ...value] : value
  }
}

/**
 * @param {{ adapters?: object[], now?: () => string }} [options]
 */
export const createSimulator = ({ adapters = DEFAULT_ADAPTERS, now = () => new Date().toISOString() } = {}) => ({
  adapters: adapters.map(({ id, workUnitIds }) => ({ id, workUnitIds: [...workUnitIds] })),
  /**
   * @param {{ steps: { workUnitId: string, payload: object }[] }} proposal
   * @param {{ twin: object, services?: object }} context
   * @returns {{ scenarios: object[], impacts: object, violations: object[], simulatedBy: string[] }}
   */
  simulate(proposal, { twin, services = {} } = {}) {
    const result = { scenarios: [], impacts: {}, violations: [], simulatedBy: [] }
    for (const adapter of adapters) {
      const steps = proposal.steps.filter((step) => adapter.workUnitIds.includes(step.workUnitId))
      if (!steps.length) continue
      const output = adapter.run({ proposal, steps, twin, services, now: now() })
      if (!output || !Object.keys(output).length) continue
      mergeImpacts(result.impacts, output.impacts)
      result.scenarios.push(...(output.scenarios || []))
      result.violations.push(...(output.violations || []))
      result.simulatedBy.push(adapter.id)
    }
    return result
  },
})
