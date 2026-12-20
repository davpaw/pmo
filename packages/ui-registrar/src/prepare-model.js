/**
 * Where the term is in the academic lifecycle, from the college's recorded calendar (8.23.18), and what a registrar usually needs to know
 * in that phase. The phases and their checks follow docs/plans/registrar-information-needs.md (section 2): a design framework for a
 * conventional semester, not a rule for every college. The phase comes only from dates the college recorded; with none, or without a
 * term start and end, there is no phase and nothing is assumed. A count is shown only where this screen has read one.
 *
 * The calendar is `{ term, termStart, termEnd, addDropEnd?, census?, midterm?, conferral? }` with ISO days (YYYY-MM-DD).
 */
export const PHASE_CHECKS = Object.freeze({"curriculum": ["curriculumChanges", "newPrograms", "calendar", "policyChanges", "projectedEnrollment"], "demand": ["courseDemand", "degreeRequirements", "facultyAvailability", "classroomCapacity"], "schedule": ["proposedSchedules", "registrationPriorities", "schedulingConflicts", "graduatingRequirements"], "registration": ["registrationRates", "waitlists", "unmetDemand", "transferCredits", "studentHolds"], "final": ["unregisteredStudents", "undersubscribed", "overcapacity", "registrationExceptions"], "start": ["attendanceExceptions", "rosterDiscrepancies", "lateRegistrations", "enrollmentChanges", "creditLoads", "petitions"], "census": ["certifiedEnrollment", "reportingDiscrepancies", "enrollmentClassifications"], "midterm": ["academicRisk", "earlyGrades", "withdrawals", "progressionProblems"], "endprep": ["examConflicts", "graduationReadiness", "outstandingRequirements"], "end": ["missingGrades", "incompleteGrades", "academicStanding", "graduationEligibility"], "post": ["conferral", "transcripts", "reporting", "recordReconciliation"]})
const DAY = 86400000
const dayMs = (value) => (/^\d{4}-\d{2}-\d{2}$/.test(String(value ?? '')) ? Date.parse(`${value}T00:00:00Z`) : null)
const ONE_YEAR = 365, SIX_MONTHS = 182, THREE_MONTHS = 91, FOUR_WEEKS = 28, SIX_WEEKS = 42
export const MILESTONES = Object.freeze(['termStart', 'addDropEnd', 'census', 'midterm', 'termEnd', 'conferral'])

/** The recorded calendar with its days read as dates, or null when it lacks a term start and end, or its dates are out of order. */
export const readCalendar = (calendar) => {
  if (!calendar || typeof calendar !== 'object') return null
  const read = {}
  for (const key of MILESTONES) { const value = dayMs(calendar[key]); if (calendar[key] !== undefined && value === null) return null; if (value !== null) read[key] = value }
  if (read.termStart === undefined || read.termEnd === undefined || read.termStart >= read.termEnd) return null
  const ordered = MILESTONES.filter((key) => read[key] !== undefined).map((key) => read[key])
  if (ordered.some((value, index) => index && value < ordered[index - 1])) return null
  return { term: typeof calendar.term === 'string' ? calendar.term : '', ...read }
}

/** The phase id for a moment and the next recorded milestone after it (or null); null when there is no usable calendar. */
export const phaseOf = (calendar, nowMs) => {
  const read = readCalendar(calendar)
  if (!read || !Number.isFinite(nowMs)) return null
  const next = MILESTONES.map((id) => ({ id, at: read[id] })).filter((item) => item.at !== undefined && item.at > nowMs).sort((a, b) => a.at - b.at)[0] ?? null
  const before = Math.ceil((read.termStart - nowMs) / DAY)
  if (before > 0) return { phase: before > ONE_YEAR ? 'curriculum' : before > SIX_MONTHS ? 'demand' : before > THREE_MONTHS ? 'schedule' : before > FOUR_WEEKS ? 'registration' : 'final', next, term: read.term }
  const starts = [['start', read.termStart], ['census', read.census], ['midterm', read.midterm], ['endprep', read.termEnd - SIX_WEEKS * DAY], ['end', read.termEnd], ['post', read.conferral]].filter(([, at]) => Number.isFinite(at))
  const here = starts.filter(([, at]) => at <= nowMs).at(-1)
  return { phase: here[0], next, term: read.term }
}
