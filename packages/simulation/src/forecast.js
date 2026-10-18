import { upcomingTerms } from './terms.js'

/**
 * Cohort forecast: where each student is (current), where they are likely to
 * end up given the seats that exist (probable), and where they want to be
 * (desired).
 *
 * This is a deterministic seat-allocation simulation, not a statistical model.
 * Each term, students are taken in a fixed order (earliest deadline, then
 * priority, then id) and each takes the courses they still need that fit their
 * credit load, so long as a seat is left. A student who is turned away keeps
 * the need and tries again next term. Running the same cohort with unlimited
 * seats gives the "no capacity limit" baseline, so a late graduation can be
 * attributed to supply rather than to the student's own plan.
 *
 * Assumptions, stated so an approver can weigh them:
 * - seats per term are those the twin reports, and repeat each term;
 * - a course with no scheduled section is unconstrained and listed as unscheduled;
 * - every student takes as many of their remaining courses as fit their load.
 *
 * The order is a placeholder for the institution's registration priority. It
 * uses no personal attribute beyond the id and the student's own deadline.
 */

export const FORECAST_MODEL = Object.freeze({ id: 'cohort-progress-simulation', version: '1.0.0' })
export const FORECAST_FEATURE_SOURCES = Object.freeze(['degree_requirements', 'completed_coursework', 'section_supply'])

const DEFAULT_CREDITS_PER_TERM = 15
const DEFAULT_COURSE_CREDITS = 4
const HORIZON_TERMS = 8

const byDeadlineThenId = (left, right) => (
  String(left.deadline ?? '9999-12-31').localeCompare(String(right.deadline ?? '9999-12-31'))
  || (left.priority ?? 0) - (right.priority ?? 0)
  || String(left.studentId).localeCompare(String(right.studentId))
)

const allocate = ({ cohort, terms, seatsFor, creditsOf }) => {
  const seatsLeft = new Map()
  const demand = new Map()
  const unscheduled = new Set()
  const outcome = new Map(cohort.map((student) => [student.studentId, {
    remaining: [...student.remainingCourseIds], plan: [], denied: [], finishedIn: null,
  }]))

  for (const term of terms) {
    for (const student of cohort) {
      const state = outcome.get(student.studentId)
      if (!state.remaining.length) continue
      const limit = student.creditsPerTerm ?? DEFAULT_CREDITS_PER_TERM
      let load = 0
      const taken = []
      for (const courseId of state.remaining) {
        const credits = creditsOf(courseId)
        if (load + credits > limit) continue
        const key = `${courseId}|${term.id}`
        demand.set(key, (demand.get(key) || 0) + 1)
        const seats = seatsFor(courseId, term.id)
        if (seats === null) unscheduled.add(courseId)
        else {
          if (!seatsLeft.has(key)) seatsLeft.set(key, seats)
          if (seatsLeft.get(key) < 1) { state.denied.push({ courseId, termId: term.id }); continue }
          seatsLeft.set(key, seatsLeft.get(key) - 1)
        }
        taken.push(courseId)
        load += credits
      }
      if (taken.length) {
        state.plan.push({ termId: term.id, courseIds: taken })
        state.remaining = state.remaining.filter((id) => !taken.includes(id))
        if (!state.remaining.length) state.finishedIn = term
      }
    }
  }
  return { outcome, demand, unscheduled: [...unscheduled].sort() }
}

const termsLateFor = (terms, finishedIn, deadline) => {
  if (!deadline || !finishedIn) return null
  const day = String(deadline).slice(0, 10)
  return terms.filter((term) => term.endsOn > day && term.endsOn <= finishedIn.endsOn).length
}

/**
 * @param {object} options
 * @param {{ studentId: string, remainingCourseIds: string[], deadline?: string, creditsPerTerm?: number, priority?: number, programId?: string }[]} options.cohort
 * @param {(courseId: string, termId: string) => number | null} options.supply seats in a term; null when no section is scheduled
 * @param {string} options.now ISO timestamp; only later terms are plannable
 * @param {(courseId: string) => number} [options.courseCredits]
 */
export const forecastCohort = ({ cohort = [], supply, now, courseCredits = () => DEFAULT_COURSE_CREDITS, horizon = HORIZON_TERMS } = {}) => {
  const ordered = [...cohort].sort(byDeadlineThenId)
  const terms = upcomingTerms({ now, count: horizon })
  const probable = allocate({ cohort: ordered, terms, seatsFor: supply, creditsOf: courseCredits })
  const unlimited = allocate({ cohort: ordered, terms, seatsFor: () => null, creditsOf: courseCredits })

  const students = ordered.map((student) => {
    const chosen = probable.outcome.get(student.studentId)
    const free = unlimited.outcome.get(student.studentId)
    const meets = (finishedIn) => (student.deadline ? Boolean(finishedIn) && finishedIn.endsOn <= String(student.deadline).slice(0, 10) : Boolean(finishedIn))
    const complete = student.remainingCourseIds.length === 0
    const onTrack = complete || meets(chosen.finishedIn)
    const onTrackWithoutLimit = complete || meets(free.finishedIn)
    return {
      studentId: student.studentId,
      programId: student.programId ?? null,
      current: {
        remainingCourseIds: [...student.remainingCourseIds],
        remainingCredits: student.remainingCourseIds.reduce((total, id) => total + courseCredits(id), 0),
      },
      probable: {
        graduationTerm: chosen.finishedIn?.label ?? null,
        graduationEndsOn: chosen.finishedIn?.endsOn ?? null,
        plan: chosen.plan,
        unfinishedCourseIds: chosen.remaining,
      },
      desired: { deadline: student.deadline ?? null },
      onTrack,
      termsLate: onTrack ? 0 : termsLateFor(terms, chosen.finishedIn, student.deadline),
      // late only because of seats: with unlimited seats the same plan would make the deadline
      supplyLimited: !onTrack && onTrackWithoutLimit,
      blockedBy: chosen.denied,
    }
  })

  // seats short, per course and term, counting only students who end up late
  const shortfalls = new Map()
  for (const student of students.filter((item) => !item.onTrack)) {
    for (const { courseId, termId } of student.blockedBy) {
      const key = `${courseId}|${termId}`
      const entry = shortfalls.get(key) || { courseId, termId, blocked: [] }
      entry.blocked.push(student.studentId)
      shortfalls.set(key, entry)
    }
  }
  const byCourse = [...shortfalls.values()].map((entry) => ({
    courseId: entry.courseId,
    termId: entry.termId,
    seats: supply(entry.courseId, entry.termId),
    demand: probable.demand.get(`${entry.courseId}|${entry.termId}`) || 0,
    studentsBlocked: entry.blocked.length,
    blockedStudentIds: entry.blocked,
  })).sort((left, right) => right.studentsBlocked - left.studentsBlocked || left.termId.localeCompare(right.termId) || left.courseId.localeCompare(right.courseId))

  return {
    model: FORECAST_MODEL,
    asOf: now,
    terms,
    students,
    summary: {
      students: students.length,
      onTrack: students.filter((item) => item.onTrack).length,
      atRisk: students.filter((item) => !item.onTrack).length,
      supplyLimited: students.filter((item) => item.supplyLimited).length,
      unscheduledCourseIds: probable.unscheduled,
      byCourse,
    },
    assumptions: [
      'Seats per term repeat the sections the twin reports, plus any sections opened for a term.',
      'A course with no scheduled section is treated as available and listed as unscheduled.',
      'Each student takes every remaining course that fits their credit load.',
      'Students are served in order of deadline, then priority, then id.',
    ],
  }
}

/**
 * The forecast as demand estimates in the form the schedule optimizer takes,
 * so a recommended change can be checked against rooms and instructors.
 */
export const toDemandForecast = (forecast, { termId } = {}) => {
  const demand = new Map()
  for (const student of forecast.students) {
    for (const entry of student.blockedBy) {
      if (termId && entry.termId !== termId) continue
      demand.set(entry.courseId, (demand.get(entry.courseId) || 0) + 1)
    }
  }
  return {
    model: { ...FORECAST_MODEL },
    dataAsOf: forecast.asOf,
    featureSources: [...FORECAST_FEATURE_SOURCES],
    predictions: [...demand.entries()].map(([offeringId, blocked]) => ({
      offeringId, predictedDemand: blocked, lowDemand: Math.floor(blocked * 0.9), highDemand: Math.ceil(blocked * 1.1), confidence: 0.6,
    })),
  }
}
