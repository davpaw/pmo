/**
 * Declarative degree-requirement rules and explainable evaluator.
 *
 * Rule data contains no executable expressions. This lets Catalog author a
 * durable requirement once while Degree Audit evaluates it later against
 * authoritative academic-record attempts. Catalog does not change or certify
 * those records.
 */
export const DEGREE_RULE_TYPES = Object.freeze([
  'all', 'any', 'not', 'course_completed', 'course_count', 'credits', 'grade_minimum', 'gpa_minimum', 'counter_minimum', 'metric_minimum', 'metric_maximum',
])

const clone = (value) => JSON.parse(JSON.stringify(value))
const unique = (values = []) => [...new Set((Array.isArray(values) ? values : []).map((value) => String(value).trim()).filter(Boolean))]
const numeric = (value) => Number.isFinite(Number(value)) ? Number(value) : 0
const acceptedStatuses = new Set(['completed', 'transfer_completed'])
const gradePoints = Object.freeze({ A: 4, 'A-': 3.7, 'B+': 3.3, B: 3, 'B-': 2.7, 'C+': 2.3, C: 2, 'C-': 1.7, 'D+': 1.3, D: 1, F: 0 })

export const normalizeDegreeAttempts = (attempts = [], catalogCourses = []) => {
  const courses = new Map((Array.isArray(catalogCourses) ? catalogCourses : []).map((course) => [String(course.id || '').trim(), course]))
  return (Array.isArray(attempts) ? attempts : [])
  .filter((attempt) => acceptedStatuses.has(String(attempt.status || '').toLowerCase()))
  .map((attempt) => {
    const courseId = String(attempt.courseId || '').trim()
    const catalogCourse = courses.get(courseId) || {}
    return {
    courseId, subject: String(attempt.subject || catalogCourse.subject || '').trim(),
    credits: numeric(attempt.credits), grade: String(attempt.grade || '').trim().toUpperCase(),
    creditType: String(attempt.creditType || catalogCourse.creditType || '').trim(),
    classLevel: String(attempt.classLevel || catalogCourse.classLevel || '').trim(),
    fulfills: unique(attempt.fulfills || catalogCourse.fulfills || catalogCourse.requirementTags),
    countsTowardGpa: attempt.countsTowardGpa ?? catalogCourse.countsTowardGpa ?? true,
  } }).filter((attempt) => attempt.courseId)
}

export const matchesDegreeScope = (attempt, rule = {}) => {
  const courseIds = unique(rule.courseIds)
  const subjects = unique(rule.subjects).map((value) => value.toUpperCase())
  const creditTypes = unique(rule.creditTypes).map((value) => value.toLowerCase())
  const classLevels = unique(rule.classLevels)
  const fulfills = unique(rule.fulfills).map((value) => value.toLowerCase())
  return (!courseIds.length || courseIds.includes(attempt.courseId))
    && (!subjects.length || subjects.includes(attempt.subject.toUpperCase()))
    && (!creditTypes.length || creditTypes.includes(attempt.creditType.toLowerCase()))
    && (!classLevels.length || classLevels.includes(attempt.classLevel))
    && (!fulfills.length || fulfills.some((tag) => attempt.fulfills.map((value) => value.toLowerCase()).includes(tag)))
}

const hasScope = (rule = {}) => unique(rule.courseIds).length || unique(rule.subjects).length
  || unique(rule.creditTypes).length || unique(rule.classLevels).length || unique(rule.fulfills).length

const result = ({ rule, satisfied, message, evidence = [], remaining = {}, ...metrics }) => ({
  type: rule.type, satisfied, message, evidence: clone(evidence), remaining,
  ...metrics,
})

export const validateDegreeRule = (rule = {}, path = 'rule') => {
  const errors = []
  if (!DEGREE_RULE_TYPES.includes(rule.type)) return [`${path}.type is invalid`]
  if (['all', 'any'].includes(rule.type)) {
    if (!Array.isArray(rule.rules) || !rule.rules.length) errors.push(`${path}.rules must contain at least one rule`)
    else errors.push(...rule.rules.flatMap((child, index) => validateDegreeRule(child, `${path}.rules[${index}]`)))
  }
  if (rule.type === 'not') {
    if (!rule.rule || typeof rule.rule !== 'object') errors.push(`${path}.rule is required`)
    else errors.push(...validateDegreeRule(rule.rule, `${path}.rule`))
  }
  if (rule.type === 'course_completed' && !rule.courseId) errors.push(`${path}.courseId is required`)
  // An unscoped credit rule is the cumulative program-credit minimum. Course
  // counts and grade thresholds still need a declared course/category scope.
  if (['course_count', 'grade_minimum'].includes(rule.type) && !hasScope(rule)) {
    errors.push(`${path} requires courseIds, subjects, creditTypes, classLevels, or fulfills`)
  }
  if (rule.type === 'course_count' && (!Number.isInteger(rule.minimum) || rule.minimum < 1)) errors.push(`${path}.minimum must be a positive integer`)
  if (rule.type === 'credits' && (!Number.isFinite(Number(rule.minimum)) || Number(rule.minimum) <= 0)) errors.push(`${path}.minimum must be greater than zero`)
  if (rule.type === 'grade_minimum' && !(String(rule.minimumGrade || '').toUpperCase() in gradePoints)) errors.push(`${path}.minimumGrade is invalid`)
  if (rule.type === 'gpa_minimum' && (!Number.isFinite(Number(rule.minimum)) || Number(rule.minimum) < 0 || Number(rule.minimum) > 4)) errors.push(`${path}.minimum must be between zero and four`)
  if (rule.type === 'counter_minimum' && !rule.counterId) errors.push(`${path}.counterId is required`)
  if (rule.type === 'counter_minimum' && !['courses', 'credits'].includes(rule.metric)) errors.push(`${path}.metric must be courses or credits`)
  if (rule.type === 'counter_minimum' && (!Number.isFinite(Number(rule.minimum)) || Number(rule.minimum) <= 0)) errors.push(`${path}.minimum must be greater than zero`)
  if (['metric_minimum', 'metric_maximum'].includes(rule.type) && !rule.metricId) errors.push(`${path}.metricId is required`)
  if (['metric_minimum', 'metric_maximum'].includes(rule.type) && !Number.isFinite(Number(rule.value))) errors.push(`${path}.value must be numeric`)
  return errors
}

/** Compute a named local audit counter from catalog attributes and attempts. */
export const evaluateDegreeCounter = (counter = {}, { attempts = [], catalogCourses = [] } = {}) => {
  const scopeRule = { ...(counter.scope || {}), type: 'course_count', minimum: 1 }
  const errors = validateDegreeRule(scopeRule)
  if (!counter.id) errors.push('counter.id is required')
  if (errors.length) return { counter: null, errors }
  const evidence = normalizeDegreeAttempts(attempts, catalogCourses).filter((attempt) => matchesDegreeScope(attempt, counter.scope))
  const courseIds = unique(evidence.map((attempt) => attempt.courseId))
  return {
    counter: {
      id: counter.id,
      label: counter.label || counter.id,
      courses: courseIds.length,
      credits: evidence.reduce((total, attempt) => total + attempt.credits, 0),
      courseIds,
      evidence,
    },
    errors: [],
  }
}

export const evaluateDegreeRule = (rule, { attempts = [], catalogCourses = [], counters = {}, metrics = {} } = {}) => {
  const errors = validateDegreeRule(rule)
  if (errors.length) return { satisfied: false, evidence: [], remaining: {}, errors }
  const completed = normalizeDegreeAttempts(attempts, catalogCourses)
  if (rule.type === 'all') {
    const children = rule.rules.map((child) => evaluateDegreeRule(child, { attempts, catalogCourses, counters, metrics }))
    return { ...result({ rule, satisfied: children.every((child) => child.satisfied), message: 'All requirements must be met.', evidence: children }), errors: [] }
  }
  if (rule.type === 'any') {
    const children = rule.rules.map((child) => evaluateDegreeRule(child, { attempts, catalogCourses, counters, metrics }))
    return { ...result({ rule, satisfied: children.some((child) => child.satisfied), message: 'At least one option must be met.', evidence: children }), errors: [] }
  }
  if (rule.type === 'not') {
    const child = evaluateDegreeRule(rule.rule, { attempts, catalogCourses, counters, metrics })
    return { ...result({ rule, satisfied: !child.satisfied, message: 'This condition must not be met.', evidence: [child] }), errors: [] }
  }
  if (rule.type === 'course_completed') {
    const matched = completed.filter((attempt) => attempt.courseId === rule.courseId)
    return { ...result({ rule, satisfied: Boolean(matched.length), message: `${rule.courseId} must be completed.`, evidence: matched, remaining: matched.length ? {} : { courseIds: [rule.courseId] } }), errors: [] }
  }
  const matched = completed.filter((attempt) => matchesDegreeScope(attempt, rule))
  if (['metric_minimum', 'metric_maximum'].includes(rule.type)) {
    const actual = metrics[rule.metricId]
    if (!Number.isFinite(Number(actual))) return { satisfied: false, evidence: [], remaining: {}, errors: [`metric was not found: ${rule.metricId}`] }
    const satisfied = rule.type === 'metric_minimum' ? Number(actual) >= Number(rule.value) : Number(actual) <= Number(rule.value)
    const difference = rule.type === 'metric_minimum' ? Number(rule.value) - Number(actual) : Number(actual) - Number(rule.value)
    return { ...result({ rule, satisfied, message: `${rule.metricId} must be ${rule.type === 'metric_minimum' ? 'at least' : 'at most'} ${rule.value}.`, evidence: [], remaining: satisfied ? {} : { [rule.metricId]: Number(difference.toFixed(3)) }, metricId: rule.metricId, actual: Number(actual) }), errors: [] }
  }
  if (rule.type === 'counter_minimum') {
    const counter = counters[rule.counterId]
    if (!counter) return { satisfied: false, evidence: [], remaining: {}, errors: [`counter was not found: ${rule.counterId}`] }
    const actual = Number(counter[rule.metric] || 0)
    return { ...result({ rule, satisfied: actual >= Number(rule.minimum), message: `${rule.minimum} ${rule.metric} required from ${counter.label}.`, evidence: counter.evidence, remaining: { [rule.metric]: Math.max(0, Number(rule.minimum) - actual) }, counterId: counter.id, actual }), errors: [] }
  }
  if (rule.type === 'course_count') {
    const courseIds = unique(matched.map((attempt) => attempt.courseId))
    return { ...result({ rule, satisfied: courseIds.length >= rule.minimum, message: `${rule.minimum} course${rule.minimum === 1 ? '' : 's'} required.`, evidence: matched, remaining: { courses: Math.max(0, rule.minimum - courseIds.length) } }), errors: [] }
  }
  if (rule.type === 'credits') {
    const earned = matched.reduce((total, attempt) => total + attempt.credits, 0)
    return { ...result({ rule, satisfied: earned >= Number(rule.minimum), message: `${rule.minimum} credits required.`, evidence: matched, remaining: { credits: Math.max(0, Number(rule.minimum) - earned) } }), errors: [] }
  }
  if (rule.type === 'gpa_minimum') {
    const graded = (hasScope(rule) ? matched : completed).filter((attempt) => attempt.countsTowardGpa !== false && gradePoints[attempt.grade] !== undefined && attempt.credits > 0)
    const credits = graded.reduce((total, attempt) => total + attempt.credits, 0)
    const gpa = credits ? Number((graded.reduce((total, attempt) => total + (gradePoints[attempt.grade] * attempt.credits), 0) / credits).toFixed(3)) : null
    return { ...result({ rule, satisfied: gpa !== null && gpa >= Number(rule.minimum), message: `A ${rule.minimum} GPA is required.`, evidence: graded, remaining: gpa === null || gpa >= Number(rule.minimum) ? {} : { gpa: Number((Number(rule.minimum) - gpa).toFixed(3)) }, gpa }), errors: [] }
  }
  const threshold = gradePoints[String(rule.minimumGrade).toUpperCase()]
  const qualifying = matched.filter((attempt) => gradePoints[attempt.grade] !== undefined && gradePoints[attempt.grade] >= threshold)
  return { ...result({ rule, satisfied: Boolean(qualifying.length), message: `A grade of ${rule.minimumGrade} or higher is required.`, evidence: qualifying, remaining: qualifying.length ? {} : { minimumGrade: rule.minimumGrade } }), errors: [] }
}

/** Convert the initial Catalog requirement schema into the common rule AST. */
export const academicRequirementToRule = (requirement = {}) => {
  if (requirement.rule) return clone(requirement.rule)
  const courseIds = unique(requirement.courseIds)
  if (requirement.type === 'course') {
    return courseIds.length === 1
      ? { type: 'course_completed', courseId: courseIds[0] }
      : { type: 'course_count', courseIds, minimum: Number(requirement.minimumCourses ?? 1) }
  }
  if (requirement.type === 'course_group') return { type: 'course_count', courseIds, minimum: Number(requirement.minimumCourses ?? 1) }
  if (requirement.type === 'elective_group') {
    const rules = [{ type: 'course_count', courseIds, minimum: Number(requirement.minimumCourses ?? 1) }]
    if (requirement.minimumCredits) rules.push({ type: 'credits', courseIds, minimum: Number(requirement.minimumCredits) })
    return rules.length === 1 ? rules[0] : { type: 'all', rules }
  }
  if (requirement.type === 'credit_minimum') return { type: 'credits', courseIds, subjects: requirement.subjects, creditTypes: requirement.creditTypes, classLevels: requirement.classLevels, fulfills: requirement.fulfills, minimum: Number(requirement.minimumCredits) }
  return { type: 'invalid' }
}
