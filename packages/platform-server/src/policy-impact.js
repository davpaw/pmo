const key = (code) => String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
const ENROLLED = new Set(['registered', 'enrolled'])
const COMPLETED = new Set(['completed', 'complete', 'passed'])
export const POLICY_CHANGE_KINDS = Object.freeze(['add_prerequisite'])
const COURSE = /^[A-Za-z0-9][A-Za-z0-9 _.-]{1,29}$/

/** A proposed change as the read accepts it, or the reason it is refused. */
export const validatePolicyChange = (input = {}) => {
  const kind = String(input.kind ?? '')
  if (!POLICY_CHANGE_KINDS.includes(kind)) return { error: { code: 'CHANGE_KIND_UNKNOWN', message: `Choose one of: ${POLICY_CHANGE_KINDS.join(', ')}.` } }
  const course = String(input.course ?? '').trim()
  if (!COURSE.test(course)) return { error: { code: 'COURSE_REQUIRED', message: 'Name the course the change applies to.' } }
  const prerequisite = String(input.prerequisite ?? '').trim()
  if (kind === 'add_prerequisite' && !COURSE.test(prerequisite)) return { error: { code: 'PREREQUISITE_REQUIRED', message: 'Name the prerequisite course.' } }
  if (key(course) === key(prerequisite)) return { error: { code: 'PREREQUISITE_SELF', message: 'A course cannot be its own prerequisite.' } }
  return { change: { kind, courseId: key(course), prerequisiteId: key(prerequisite) } }
}

/**
 * Projection of a proposed academic-rule change (8.16.9), for the Provost only. It counts, from the published sections and enrollments,
 * the students currently enrolled in the course and, when completion records for the prerequisite exist, those with no recorded
 * completion of it. Students are counted, never named. Graduation delay, capacity and cost have no source in the platform, so each is
 * null with a reason: a figure without a source is never zero. The result is a projection and a proposal, not a decision (G-003).
 */
export const STUDENT_LIST_LIMIT = 500
export const policyImpact = ({ change, sectionRows = [], enrollmentRows = [], term = null, withStudents = false } = {}) => {
  const terms = [...new Set(sectionRows.map((row) => String(row.term_code)))].sort()
  const chosen = term ?? terms.at(-1) ?? null
  const known = [...sectionRows, ...enrollmentRows].some((row) => key(row.course_code) === change.courseId)
  if (!known) return { error: { code: 'COURSE_UNKNOWN', message: 'No published section or enrollment names that course.' } }
  const sections = sectionRows.filter((row) => String(row.term_code) === chosen && key(row.course_code) === change.courseId)
  const enrolled = new Set(enrollmentRows.filter((row) => String(row.term_code) === chosen && key(row.course_code) === change.courseId && ENROLLED.has(String(row.status).toLowerCase())).map((row) => String(row.student_id)))
  const completions = enrollmentRows.filter((row) => key(row.course_code) === change.prerequisiteId && COMPLETED.has(String(row.status).toLowerCase()))
  const done = new Set(completions.map((row) => String(row.student_id)))
  const recorded = completions.length > 0
  const unmet = (id) => ({ value: null, reason: id })
  return {
    label: 'projection',
    notice: 'A projection from published records. It is a proposal for the Provost to weigh, not a decision.',
    change, term: chosen,
    sectionsInvolved: sections.length,
    enrolledNow: enrolled.size,
    affected: recorded ? { value: [...enrolled].filter((id) => !done.has(id)).length, basis: 'enrolled now with no recorded completion of the prerequisite' } : unmet('no_completion_records'),
    graduationDelay: unmet('no_degree_requirement_source'),
    capacity: unmet('no_forecast_source'),
    cost: unmet('no_cost_source'),
    // Named only for the registrar's own list read; the Provost and the proposal carry the count.
    ...(withStudents && recorded ? { students: [...enrolled].filter((id) => !done.has(id)).sort().slice(0, STUDENT_LIST_LIMIT) } : {}),
  }
}

/**
 * The payload a policy change request carries (8.16.10). The projection is recomputed here from published records, so a figure the
 * Provost's client sent is never trusted, and it carries the affected-student count and the path of the list only the registrar can open.
 */
export const policyChangePayload = ({ input, sectionRows, enrollmentRows }) => {
  const checked = validatePolicyChange(input)
  if (checked.error) { const error = new Error(checked.error.message); error.code = checked.error.code; throw error }
  const term = typeof input.term === 'string' && input.term ? input.term : null
  const impact = policyImpact({ change: checked.change, sectionRows, enrollmentRows, term })
  if (impact.error) { const error = new Error(impact.error.message); error.code = impact.error.code; throw error }
  const query = new URLSearchParams({ kind: checked.change.kind, course: checked.change.courseId, prerequisite: checked.change.prerequisiteId, term: impact.term ?? '' })
  return {
    change: impact.change, term: impact.term, label: 'projection', notice: impact.notice,
    projection: { sectionsInvolved: impact.sectionsInvolved, enrolledNow: impact.enrolledNow, affected: impact.affected, graduationDelay: impact.graduationDelay, capacity: impact.capacity, cost: impact.cost },
    affectedStudents: { count: impact.affected.value, listPath: `/v1/platform/registrar/policy-impact/students?${query}`, listRole: 'registrar' },
  }
}
