/**
 * Degree and minor requirements owned by the Catalog.
 *
 * Requirements describe what an academic plan needs; student records own
 * completed attempts, grades, and official progress. The output here is
 * planning guidance only and must be revalidated by academic records and
 * registration before an academic action is final.
 */
export const ACADEMIC_PLAN_TYPES = Object.freeze(['major', 'minor', 'certificate', 'concentration'])
export const REQUIREMENT_TYPES = Object.freeze(['course', 'course_group', 'elective_group', 'credit_minimum', 'rule'])

const clone = (value) => JSON.parse(JSON.stringify(value))
const unique = (values = []) => [...new Set((Array.isArray(values) ? values : []).map((value) => String(value).trim()).filter(Boolean))]
const number = (value) => Number.isFinite(Number(value)) ? Number(value) : 0
const completedId = (attempt = {}) => String(attempt.courseId || attempt.id || '').trim()
const normalizeAttempts = (attempts = []) => (Array.isArray(attempts) ? attempts : [])
  .filter((attempt) => ['completed', 'in_progress', 'planned'].includes(String(attempt.status || 'completed')))
  .map((attempt) => ({ courseId: completedId(attempt), credits: number(attempt.credits), status: String(attempt.status || 'completed') }))
  .filter((attempt) => attempt.courseId)

export const createAcademicPlan = ({
  id,
  title,
  type = 'major',
  programId,
  catalogReleaseId,
  requirements = [],
  counters = [],
  extensions = {},
} = {}) => ({
  id: String(id || '').trim(),
  title: String(title || '').trim(),
  type: String(type || '').trim(),
  programId: String(programId || '').trim(),
  catalogReleaseId: String(catalogReleaseId || '').trim(),
  requirements: clone(requirements),
  counters: clone(counters),
  extensions: clone(extensions),
})

export const validateAcademicPlan = (plan = {}) => {
  const errors = []
  if (!plan.id) errors.push('academicPlan.id is required')
  if (!plan.title) errors.push('academicPlan.title is required')
  if (!ACADEMIC_PLAN_TYPES.includes(plan.type)) errors.push('academicPlan.type is invalid')
  if (!plan.programId) errors.push('academicPlan.programId is required')
  if (!plan.catalogReleaseId) errors.push('academicPlan.catalogReleaseId is required')
  if (!Array.isArray(plan.requirements) || !plan.requirements.length) errors.push('academicPlan.requirements must contain at least one requirement')
  if (!Array.isArray(plan.counters)) errors.push('academicPlan.counters must be an array')
  const counterIds = new Set()
  for (const counter of plan.counters || []) {
    if (!counter.id) errors.push('counter.id is required')
    if (counterIds.has(counter.id)) errors.push(`duplicate counter.id: ${counter.id}`)
    counterIds.add(counter.id)
  }
  const ids = new Set()
  for (const requirement of plan.requirements || []) {
    if (!requirement.id) errors.push('requirement.id is required')
    if (ids.has(requirement.id)) errors.push(`duplicate requirement.id: ${requirement.id}`)
    ids.add(requirement.id)
    if (!requirement.label) errors.push(`${requirement.id || 'requirement'}: label is required`)
    if (!REQUIREMENT_TYPES.includes(requirement.type)) errors.push(`${requirement.id || 'requirement'}: type is invalid`)
    const courseIds = unique(requirement.courseIds)
    if (['course', 'course_group', 'elective_group'].includes(requirement.type) && !courseIds.length) {
      errors.push(`${requirement.id || 'requirement'}: courseIds are required`)
    }
    if (['course', 'course_group', 'elective_group'].includes(requirement.type)
      && (!Number.isInteger(requirement.minimumCourses ?? 1) || Number(requirement.minimumCourses ?? 1) < 1 || Number(requirement.minimumCourses ?? 1) > courseIds.length)) {
      errors.push(`${requirement.id || 'requirement'}: minimumCourses must be between one and the available course count`)
    }
    if (['elective_group', 'credit_minimum'].includes(requirement.type)
      && (!Number.isFinite(Number(requirement.minimumCredits)) || Number(requirement.minimumCredits) <= 0)) {
      errors.push(`${requirement.id || 'requirement'}: minimumCredits must be greater than zero`)
    }
  }
  return errors
}

const measureRequirement = (requirement, attempts) => {
  const applicable = unique(requirement.courseIds)
  // A credit-minimum may describe the full credential (no course IDs) or a
  // scoped area. Other requirement types always require their declared pool.
  const matched = requirement.type === 'credit_minimum' && !applicable.length
    ? attempts
    : attempts.filter((attempt) => applicable.includes(attempt.courseId))
  const distinctMatched = unique(matched.map((attempt) => attempt.courseId))
  const earnedCredits = matched.reduce((total, attempt) => total + attempt.credits, 0)
  const minimumCourses = Number(requirement.minimumCourses ?? 1)
  const minimumCredits = Number(requirement.minimumCredits || 0)
  const completedCourses = requirement.type === 'credit_minimum' ? 0 : distinctMatched.length
  const courseSatisfied = requirement.type === 'credit_minimum' || completedCourses >= minimumCourses
  const creditSatisfied = !minimumCredits || earnedCredits >= minimumCredits
  return {
    requirementId: requirement.id,
    label: requirement.label,
    type: requirement.type,
    completedCourses,
    minimumCourses: requirement.type === 'credit_minimum' ? null : minimumCourses,
    earnedCredits,
    minimumCredits: minimumCredits || null,
    remainingCourses: requirement.type === 'credit_minimum' ? 0 : Math.max(0, minimumCourses - completedCourses),
    remainingCredits: minimumCredits ? Math.max(0, minimumCredits - earnedCredits) : 0,
    satisfied: courseSatisfied && creditSatisfied,
    eligibleCourseIds: applicable.filter((courseId) => !distinctMatched.includes(courseId)),
  }
}

/** Explain degree-fit using supplied student attempts without retaining them. */
export const evaluateAcademicPlanProgress = ({ academicPlan, attempts = [] } = {}) => {
  const errors = validateAcademicPlan(academicPlan)
  if (errors.length) return { requirements: [], complete: false, errors }
  const normalizedAttempts = normalizeAttempts(attempts)
  const requirements = academicPlan.requirements.map((requirement) => measureRequirement(requirement, normalizedAttempts))
  return { requirements, complete: requirements.every((requirement) => requirement.satisfied), errors: [] }
}

/**
 * Create course options for the next-term planner from a published catalog
 * release and an academic plan. Major/minor requirements remain separate in
 * the returned requirementIds, allowing an advisor or AI guide to explain why
 * a course was included. This deliberately has no registration side effects.
 */
export const buildRequirementDrivenCourseOptions = ({ catalogRelease, academicPlans = [], attempts = [] } = {}) => {
  const errors = []
  if (catalogRelease?.status !== 'published') {
    return { courseOptions: [], errors: ['a published catalog release is required'] }
  }
  const courses = catalogRelease?.courses || []
  const courseById = new Map(courses.map((course) => [course.id, course]))
  const output = new Map()
  for (const plan of academicPlans) {
    const progress = evaluateAcademicPlanProgress({ academicPlan: plan, attempts })
    errors.push(...progress.errors.map((error) => `${plan.id || 'academicPlan'}: ${error}`))
    for (const requirement of progress.requirements.filter((item) => !item.satisfied)) {
      for (const courseId of requirement.eligibleCourseIds) {
        const course = courseById.get(courseId)
        if (!course) { errors.push(`${plan.id}: ${requirement.id} references a course absent from the catalog release: ${courseId}`); continue }
        const current = output.get(courseId) || { ...clone(course), priority: 0, requirementIds: [], academicPlanIds: [] }
        current.priority += plan.type === 'major' ? 20 : plan.type === 'minor' ? 10 : 5
        current.requirementIds = unique([...current.requirementIds, requirement.requirementId])
        current.academicPlanIds = unique([...current.academicPlanIds, plan.id])
        output.set(courseId, current)
      }
    }
  }
  return {
    courseOptions: [...output.values()].sort((left, right) => right.priority - left.priority || left.code.localeCompare(right.code)),
    errors: unique(errors),
  }
}
