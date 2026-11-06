import { buildStudentLifecycleFromRecord } from '../../../src/contracts/student-lifecycle.js'

/**
 * Projections: read models folded from events.
 *
 * A projection is `{ name, initial(ctx), reduce(state, event, ctx), view?(state, ref, ctx) }`.
 * `initial` builds the baseline from the seeded graph; `reduce` folds one
 * event into the state it owns; `view` contributes derived values to an entity.
 * They are applied in order, so a projection may read the ones listed before it
 * through `ctx.get(name)`. Replaying the same events always gives the same
 * state, which is what lets the twin rebuild and answer `asOf`.
 */

const clone = (value) => JSON.parse(JSON.stringify(value))
const RESET_EVENTS = ['scenario.loaded', 'scenario.reset']
const studentIdsOf = (event) => event.entityRefs.filter((ref) => ref.type === 'student').map((ref) => ref.id)

/* ------------------------------------------------------------ lifecycle */

const deriveStudent = (attributes, status) => {
  const lifecycle = buildStudentLifecycleFromRecord({ ...attributes, status })
  return { stage: lifecycle.lifecycleStage, blockingHold: !lifecycle.readiness.holdsCleared }
}

const baselineStudent = (entity) => {
  const { status = {}, ...identity } = entity.attributes
  return { identity, status: clone(status), ...deriveStudent(identity, status), since: null, history: [] }
}

/**
 * Where each student is in the lifecycle. The stage is never stored on an
 * event; it is derived from the status flags by the lifecycle contract, the
 * same way the portal derives it.
 */
export const lifecycleProjection = {
  name: 'lifecycle',
  initial: (ctx) => ({
    students: Object.fromEntries(ctx.graph.entities('student').map((entity) => [entity.id, baselineStudent(entity)])),
  }),
  reduce(state, event, ctx) {
    if (RESET_EVENTS.includes(event.type)) {
      // a new timeline: back to the seeded baseline, then the scenario's students
      state.students = lifecycleProjection.initial(ctx).students
      for (const [id, overlay] of Object.entries(event.payload?.students || {})) {
        const student = state.students[id]
        if (!student) continue
        student.status = { ...student.status, ...(overlay.status || {}) }
        Object.assign(student, deriveStudent(student.identity, student.status))
      }
      return state
    }
    const patch = event.payload?.statusPatch
    if (!patch) return state
    for (const id of studentIdsOf(event)) {
      const student = state.students[id]
      if (!student) continue
      const before = student.stage
      student.status = { ...student.status, ...patch }
      Object.assign(student, deriveStudent(student.identity, student.status))
      if (student.stage !== before) {
        student.history.push({ from: before, to: student.stage, at: event.at, eventId: event.id })
        student.since = event.at
      }
    }
    return state
  },
  view(state, ref) {
    const student = ref.type === 'student' ? state.students[ref.id] : null
    return student ? { stage: student.stage, blockingHold: student.blockingHold, since: student.since, history: clone(student.history) } : undefined
  },
  present: (state) => ({
    students: Object.fromEntries(Object.entries(state.students).map(([id, student]) => [id, {
      stage: student.stage, blockingHold: student.blockingHold, since: student.since, status: clone(student.status), history: clone(student.history),
    }])),
  }),
}

/* -------------------------------------------------------------- aid risk */

const PRE_ADMISSION = ['prospect', 'applicant', 'more_info_needed']
const AID_IN_ORDER = ['Active', 'Approved, not yet disbursed']

/**
 * How likely a student's aid is to be disrupted, and why. The rules are
 * deliberately plain: a blocking hold, and aid that is still unresolved once
 * the student has been admitted. Every point of score has a stated reason.
 */
const assessAidRisk = (student) => {
  const aid = String(student.status.financialAid ?? 'N/A')
  if (aid === 'N/A') return { level: 'none', score: 0, reasons: [], aidStatus: aid, blockingHold: false }
  const reasons = []
  let score = 0
  if (student.blockingHold) {
    const severity = student.status.holdSeverity && student.status.holdSeverity !== 'none' ? student.status.holdSeverity : 'unspecified'
    reasons.push(`a ${severity}-severity hold is blocking progression`)
    score += student.status.holdSeverity === 'high' ? 2 : 1
  }
  if (!AID_IN_ORDER.includes(aid) && !PRE_ADMISSION.includes(student.stage)) {
    reasons.push(`aid is ${aid.toLowerCase()}`)
    score += 1
  }
  return {
    level: score >= 2 ? 'high' : score === 1 ? 'medium' : 'low',
    score,
    reasons,
    aidStatus: aid,
    blockingHold: student.blockingHold,
  }
}

export const aidRiskProjection = {
  name: 'aidRisk',
  initial: (ctx) => ({
    students: Object.fromEntries(Object.entries(ctx.get('lifecycle').students).map(([id, student]) => [id, assessAidRisk(student)])),
  }),
  reduce(state, event, ctx) {
    const lifecycle = ctx.get('lifecycle').students
    const ids = RESET_EVENTS.includes(event.type) ? Object.keys(lifecycle) : studentIdsOf(event)
    for (const id of ids) if (lifecycle[id]) state.students[id] = assessAidRisk(lifecycle[id])
    return state
  },
  view: (state, ref) => (ref.type === 'student' && state.students[ref.id] ? clone(state.students[ref.id]) : undefined),
}

/* ---------------------------------------------------------- section demand */

const demandStatus = (seats, demand) => {
  if (!seats) return 'unknown'
  if (demand > seats) return 'over'
  if (demand === seats) return 'full'
  return demand / seats >= 0.85 ? 'tight' : 'open'
}

const summarize = (course) => ({ ...course, remaining: course.seats === null ? null : course.seats - course.demand, status: demandStatus(course.seats, course.demand) })

const baselineCourses = (graph) => Object.fromEntries(graph.entities('course').map((course) => {
  const sections = graph.related(course, 'offered_as')
  return [course.id, {
    seats: sections.length ? sections.reduce((sum, section) => sum + Number(section.attributes.capacity || 0), 0) : null,
    sections: sections.map((section) => section.id),
    students: [],
    opened: [],
  }]
}))

// seats added for one term only, by sections opened after the catalog release
const openedSeatsByTerm = (opened) => opened.reduce((byTerm, section) => ({ ...byTerm, [section.termId]: (byTerm[section.termId] || 0) + section.capacity }), {})

const courseView = ({ students, opened, ...course }) => summarize({ ...course, demand: students.length, addedSeatsByTerm: openedSeatsByTerm(opened) })

/**
 * Seats against registrations, per course. Registration events record courses,
 * not sections, so supply is the sum of its sections' capacity and demand is
 * the number of distinct students who registered for it.
 */
export const sectionDemandProjection = {
  name: 'sectionDemand',
  initial: (ctx) => ({ courses: baselineCourses(ctx.graph) }),
  reduce(state, event, ctx) {
    if (RESET_EVENTS.includes(event.type)) {
      // rosters start empty in every seeded scenario
      state.courses = baselineCourses(ctx.graph)
      return state
    }
    if (event.type === 'scheduling.sections_opened') {
      const { courseId, termId, sections = [] } = event.payload || {}
      const course = state.courses[courseId]
      if (!course || !termId) return state
      for (const section of sections) {
        if (course.opened.some((item) => item.id === section.id)) continue
        course.opened.push({ id: section.id, termId, capacity: Number(section.capacity) || 0 })
      }
      return state
    }
    if (event.type !== 'registration.submitted') return state
    const [studentId] = studentIdsOf(event)
    for (const courseId of event.payload?.courses || []) {
      // a course the catalog does not know still counts as demand; its supply is unknown
      state.courses[courseId] ||= { seats: null, sections: [], students: [], opened: [] }
      if (studentId && !state.courses[courseId].students.includes(studentId)) state.courses[courseId].students.push(studentId)
    }
    return state
  },
  view(state, ref) {
    if (ref.type !== 'course' || !state.courses[ref.id]) return undefined
    return courseView(state.courses[ref.id])
  },
  present: (state) => ({
    courses: Object.fromEntries(Object.entries(state.courses).map(([id, course]) => [id, courseView(course)])),
  }),
}

/* ------------------------------------------------------------- program */

const baselinePrograms = (graph) => Object.fromEntries(graph.entities('student').map((student) => [
  student.id, { programId: graph.related(student, 'pursues')[0]?.id ?? null, since: null, history: [] },
]))

/**
 * Which program each student pursues. The seed says where they start; an
 * `academics.program_changed` event (payload `programChange: { to }`) moves them.
 */
export const programProjection = {
  name: 'program',
  initial: (ctx) => ({ students: baselinePrograms(ctx.graph) }),
  reduce(state, event, ctx) {
    if (RESET_EVENTS.includes(event.type)) return programProjection.initial(ctx)
    const to = event.payload?.programChange?.to
    if (event.type !== 'academics.program_changed' || !to) return state
    for (const id of studentIdsOf(event)) {
      const student = state.students[id]
      if (!student || student.programId === to) continue
      student.history.push({ from: student.programId, to, at: event.at, eventId: event.id })
      student.programId = to
      student.since = event.at
    }
    return state
  },
  view: (state, ref) => (ref.type === 'student' && state.students[ref.id] ? clone(state.students[ref.id]) : undefined),
}

/* ------------------------------------------------------------- finance */

const wholeCents = (value) => (Number.isInteger(value) && value > 0 ? value : 0)
const blankFinance = () => ({ paymentsCents: 0, aidDisbursedCents: 0, planStatus: null, since: null })

/**
 * Money that moved since the timeline began, folded from events: payments posted, aid disbursed and where a payment
 * plan request stands. It starts at zero and never reads a ledger, so it shows activity, not a balance; the balance is
 * the finance service's answer. Payloads carry `amountCents` (a whole number above zero) or `decision`; an amount
 * that is not is ignored. The overall view is counts and totals only.
 */
export const financeProjection = {
  name: 'finance',
  initial: () => ({ students: {}, termsChanges: 0, lastTermsChangeAt: null }),
  reduce(state, event, ctx) {
    if (RESET_EVENTS.includes(event.type)) return financeProjection.initial()
    if (event.type === 'finances.plan_terms_changed') {
      state.termsChanges += 1
      state.lastTermsChangeAt = event.at
      return state
    }
    const known = ctx.get('lifecycle').students
    const change = {
      'finances.payment_posted': (row) => { row.paymentsCents += wholeCents(event.payload?.amountCents) },
      'student_aid.aid_disbursed': (row) => { row.aidDisbursedCents += wholeCents(event.payload?.amountCents) },
      'finances.payment_plan_proposed': (row) => { row.planStatus = 'proposed' },
      'finances.payment_plan_decided': (row) => { row.planStatus = event.payload?.decision === 'approved' ? 'approved' : event.payload?.decision === 'declined' ? 'declined' : row.planStatus },
    }[event.type]
    if (!change) return state
    for (const id of studentIdsOf(event)) {
      if (!known[id]) continue
      const row = (state.students[id] ||= blankFinance())
      change(row)
      row.since ??= event.at
    }
    return state
  },
  view: (state, ref) => (ref.type === 'student' && state.students[ref.id] ? clone(state.students[ref.id]) : undefined),
  present: (state) => {
    const rows = Object.values(state.students)
    return {
      basis: 'events',
      students: rows.length,
      paymentsCents: rows.reduce((total, row) => total + row.paymentsCents, 0),
      aidDisbursedCents: rows.reduce((total, row) => total + row.aidDisbursedCents, 0),
      plans: { proposed: rows.filter((row) => row.planStatus === 'proposed').length, approved: rows.filter((row) => row.planStatus === 'approved').length, declined: rows.filter((row) => row.planStatus === 'declined').length },
      termsChanges: state.termsChanges,
      lastTermsChangeAt: state.lastTermsChangeAt,
    }
  },
}

export const DEFAULT_PROJECTIONS = Object.freeze([lifecycleProjection, aidRiskProjection, sectionDemandProjection, programProjection, financeProjection])
