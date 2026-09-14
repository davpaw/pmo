import { createDegreeAudit } from './degree-audit.js'
import { evaluateDegreeRule, matchesDegreeScope, normalizeDegreeAttempts, validateDegreeRule } from './degree-rules.js'

export const AUDIT_TIERS = Object.freeze(['course', 'academic_plan', 'institution'])
export const AUDIT_TEMPLATE_SCOPES = Object.freeze(['course', 'academic_plan', 'institution'])

const unique = (values = []) => [...new Set((Array.isArray(values) ? values : []).map(String).filter(Boolean))]
const gradePoints = Object.freeze({ A: 4, 'A-': 3.7, 'B+': 3.3, B: 3, 'B-': 2.7, 'C+': 2.3, C: 2, 'C-': 1.7, 'D+': 1.3, D: 1, F: 0 })
const isPassGrade = (grade) => ['P', 'PASS'].includes(String(grade).toUpperCase())

export const createAuditRuleTemplate = ({ id, title, tier, scope, rules = [], creditFormulas = [] } = {}) => ({ id, title, tier, scope, rules, creditFormulas })

export const validateAuditRuleTemplate = (template = {}) => {
  const errors = []
  if (!template.id) errors.push('template.id is required')
  if (!template.title) errors.push('template.title is required')
  if (!AUDIT_TIERS.includes(template.tier)) errors.push('template.tier is invalid')
  if (!AUDIT_TEMPLATE_SCOPES.includes(template.scope?.kind)) errors.push('template.scope.kind is invalid')
  if (template.scope?.kind === 'course' && !unique(template.scope.courseIds).length) errors.push('course scope requires courseIds')
  if (template.scope?.kind === 'academic_plan' && !template.scope.academicPlanId) errors.push('academic_plan scope requires academicPlanId')
  if (!Array.isArray(template.rules) || !template.rules.length) errors.push('template.rules must contain at least one rule')
  if (template.creditFormulas !== undefined && !Array.isArray(template.creditFormulas)) errors.push('template.creditFormulas must be an array')
  errors.push(...(template.rules || []).flatMap((rule, index) => validateDegreeRule(rule, `template.rules[${index}]`)))
  errors.push(...(template.creditFormulas || []).flatMap((formula, index) => validateCreditFormula(formula).map((error) => `template.creditFormulas[${index}]: ${error}`)))
  return errors
}

const planCourseIds = (plan = {}) => unique([
  ...(plan.requirements || []).flatMap((requirement) => requirement.courseIds || []),
  ...(plan.counters || []).flatMap((counter) => counter.scope?.courseIds || []),
])

const scopeForTemplate = (template, academicPlans) => {
  if (template.scope.kind === 'institution') return {}
  if (template.scope.kind === 'course') return { courseIds: template.scope.courseIds }
  const plan = academicPlans.find((item) => item.id === template.scope.academicPlanId)
  return { courseIds: planCourseIds(plan) }
}

/** Stable metrics calculated before any template evaluates. */
/**
 * Count credits under an institution-owned grade policy. A Pass can be
 * included independently from letter grades and excluded by fulfillment tags
 * such as `major` or `elective`; it never contributes quality points.
 */
export const validateCreditFormula = (formula = {}) => {
  const errors = []
  if (!formula.id) errors.push('formula.id is required')
  if (!(String(formula.minimumLetterGrade || '').toUpperCase() in gradePoints)) errors.push('formula.minimumLetterGrade is invalid')
  if (formula.passFail !== undefined && typeof formula.passFail !== 'object') errors.push('formula.passFail must be an object')
  return errors
}

export const calculateCreditsByFormula = ({ attempts = [], catalogCourses = [], scope = {}, formula = {} } = {}) => {
  const errors = validateCreditFormula(formula)
  if (errors.length) return { credits: 0, evidence: [], errors }
  const threshold = gradePoints[String(formula.minimumLetterGrade).toUpperCase()]
  const excludedFulfills = new Set((formula.passFail?.excludeFulfills || []).map((value) => String(value).toLowerCase()))
  const evidence = normalizeDegreeAttempts(attempts, catalogCourses).filter((attempt) => matchesDegreeScope(attempt, scope)).filter((attempt) => {
    if (gradePoints[attempt.grade] !== undefined) return gradePoints[attempt.grade] >= threshold
    if (!isPassGrade(attempt.grade) || formula.passFail?.includePass !== true) return false
    return !attempt.fulfills.some((fulfills) => excludedFulfills.has(String(fulfills).toLowerCase()))
  })
  return { credits: evidence.reduce((total, attempt) => total + attempt.credits, 0), evidence, errors: [] }
}

export const calculateAuditMetrics = ({ attempts = [], catalogCourses = [], scope = {}, creditFormulas = [] } = {}) => {
  const evidence = normalizeDegreeAttempts(attempts, catalogCourses).filter((attempt) => matchesDegreeScope(attempt, scope))
  const creditsTaken = evidence.reduce((total, attempt) => total + attempt.credits, 0)
  const passing = evidence.filter((attempt) => isPassGrade(attempt.grade) || (gradePoints[attempt.grade] !== undefined && gradePoints[attempt.grade] > 0))
  const failing = evidence.filter((attempt) => attempt.grade === 'F')
  const cPlusOrBetter = evidence.filter((attempt) => gradePoints[attempt.grade] !== undefined && gradePoints[attempt.grade] >= gradePoints['C+'])
  const graded = evidence.filter((attempt) => attempt.countsTowardGpa !== false && gradePoints[attempt.grade] !== undefined && attempt.credits > 0)
  const gradedCredits = graded.reduce((total, attempt) => total + attempt.credits, 0)
  const gpa = gradedCredits ? Number((graded.reduce((total, attempt) => total + gradePoints[attempt.grade] * attempt.credits, 0) / gradedCredits).toFixed(3)) : 0
  const metrics = {
    gpa,
    credits_taken: creditsTaken,
    credits_passed: passing.reduce((total, attempt) => total + attempt.credits, 0),
    credits_failed: failing.reduce((total, attempt) => total + attempt.credits, 0),
    credits_c_plus_or_better: cPlusOrBetter.reduce((total, attempt) => total + attempt.credits, 0),
    courses_taken: unique(evidence.map((attempt) => attempt.courseId)).length,
    courses_passed: unique(passing.map((attempt) => attempt.courseId)).length,
    courses_failed: unique(failing.map((attempt) => attempt.courseId)).length,
  }
  for (const formula of creditFormulas || []) {
    const result = calculateCreditsByFormula({ attempts, catalogCourses, scope, formula })
    if (!result.errors.length) metrics[`credits_formula_${formula.id}`] = result.credits
  }
  return metrics
}

/**
 * Calculate every template's metrics in tier order, then compare those results
 * to the template rules. Templates are school-owned and can target a course,
 * a major/minor/certificate academic plan, or the entire institution.
 */
export const runTieredDegreeAudit = ({ academicPlans = [], attempts = [], catalogCourses = [], ruleTemplates = [], auditedAt = new Date().toISOString() } = {}) => {
  const degreeAudit = createDegreeAudit({ academicPlans, attempts, catalogCourses, auditedAt })
  const errors = [...degreeAudit.errors]
  const results = []
  for (const tier of AUDIT_TIERS) {
    for (const template of ruleTemplates.filter((item) => item.tier === tier)) {
      const templateErrors = validateAuditRuleTemplate(template)
      if (templateErrors.length) { errors.push(...templateErrors.map((error) => `${template.id || 'template'}: ${error}`)); continue }
      const metrics = calculateAuditMetrics({ attempts, catalogCourses, scope: scopeForTemplate(template, academicPlans), creditFormulas: template.creditFormulas })
      const rules = template.rules.map((rule) => evaluateDegreeRule(rule, { attempts, catalogCourses, metrics }))
      const ruleErrors = rules.flatMap((rule) => rule.errors || [])
      errors.push(...ruleErrors.map((error) => `${template.id}: ${error}`))
      results.push({ templateId: template.id, title: template.title, tier, scope: template.scope, metrics, rules, satisfied: !ruleErrors.length && rules.every((rule) => rule.satisfied) })
    }
  }
  return {
    auditedAt,
    degreeAudit,
    tiers: AUDIT_TIERS.map((tier) => ({ tier, results: results.filter((result) => result.tier === tier) })),
    satisfied: degreeAudit.complete && results.every((result) => result.satisfied) && !errors.length,
    errors,
    disclaimer: 'Tiered audit projection only. Institutional policy and academic records determine official completion and conferral.',
  }
}
