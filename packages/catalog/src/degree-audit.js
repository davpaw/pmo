import { academicRequirementToRule, evaluateDegreeCounter, evaluateDegreeRule, validateDegreeRule } from './degree-rules.js'
import { validateAcademicPlan } from './program-requirements.js'

/**
 * A read-only degree-audit projection. Academic records supply attempts; the
 * catalog supplies the rules. This output explains progress but never awards a
 * credential or updates a student record.
 */
export const createDegreeAudit = ({ academicPlans = [], attempts = [], catalogCourses = [], auditedAt = new Date().toISOString() } = {}) => {
  const errors = []
  const plans = academicPlans.map((academicPlan) => {
    const planErrors = validateAcademicPlan(academicPlan)
    if (planErrors.length) { errors.push(...planErrors.map((error) => `${academicPlan.id || 'academicPlan'}: ${error}`)); return null }
    const counters = {}
    for (const definition of academicPlan.counters || []) {
      const counterResult = evaluateDegreeCounter(definition, { attempts, catalogCourses })
      if (counterResult.errors.length) errors.push(...counterResult.errors.map((error) => `${academicPlan.id}:${definition.id || 'counter'}: ${error}`))
      else counters[definition.id] = counterResult.counter
    }
    const requirements = academicPlan.requirements.map((requirement) => {
      const rule = academicRequirementToRule(requirement)
      const ruleErrors = validateDegreeRule(rule)
      if (ruleErrors.length) { errors.push(...ruleErrors.map((error) => `${requirement.id}: ${error}`)); return null }
      const evaluation = evaluateDegreeRule(rule, { attempts, catalogCourses, counters })
      if (evaluation.errors?.length) errors.push(...evaluation.errors.map((error) => `${academicPlan.id}:${requirement.id}: ${error}`))
      return { id: requirement.id, label: requirement.label, rule, ...evaluation }
    }).filter(Boolean)
    return { academicPlanId: academicPlan.id, title: academicPlan.title, type: academicPlan.type, counters: Object.values(counters), requirements, complete: requirements.every((requirement) => requirement.satisfied) }
  }).filter(Boolean)
  return {
    auditedAt,
    plans,
    complete: plans.length > 0 && plans.every((plan) => plan.complete) && !errors.length,
    errors,
    disclaimer: 'Planning projection only. Academic records and institutional degree-conferral policy determine official completion.',
  }
}
