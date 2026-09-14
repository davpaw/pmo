/**
 * Institution-configured Satisfactory Academic Progress (SAP) evaluation.
 *
 * Catalog/Degree Audit calculates academic facts and local counters. This
 * module consumes that snapshot, applies the institution's policy, and routes
 * a result for financial-aid workflow review. It does not encode a regulatory
 * threshold, change academic records, award aid, or disburse funds.
 */
export const SAP_POLICY_VERSION = '2026-09-13.sap-policy.v1'
export const SAP_TRACKS = Object.freeze(['credit_hour', 'competency_based'])
export const SAP_OPERATORS = Object.freeze(['gte', 'lte', 'equals'])

const clone = (value) => JSON.parse(JSON.stringify(value))
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

export const createSapPolicy = ({
  id,
  title,
  track = 'credit_hour',
  effectiveFrom,
  requirements = [],
  reviewCadence = 'term',
} = {}) => ({ id, title, track, effectiveFrom, reviewCadence, schemaVersion: SAP_POLICY_VERSION, requirements: clone(requirements) })

export const validateSapPolicy = (policy = {}) => {
  const errors = []
  if (!policy.id) errors.push('policy.id is required')
  if (!policy.title) errors.push('policy.title is required')
  if (policy.schemaVersion !== SAP_POLICY_VERSION) errors.push('unsupported SAP policy version')
  if (!SAP_TRACKS.includes(policy.track)) errors.push('policy.track is invalid')
  if (!policy.effectiveFrom) errors.push('policy.effectiveFrom is required')
  if (!Array.isArray(policy.requirements) || !policy.requirements.length) errors.push('policy.requirements must contain at least one requirement')
  const ids = new Set()
  for (const requirement of policy.requirements || []) {
    if (!requirement.id) errors.push('SAP requirement.id is required')
    if (ids.has(requirement.id)) errors.push(`duplicate SAP requirement.id: ${requirement.id}`)
    ids.add(requirement.id)
    if (!isObject(requirement.source)) errors.push(`${requirement.id || 'SAP requirement'}: source is required`)
    if (!SAP_OPERATORS.includes(requirement.operator)) errors.push(`${requirement.id || 'SAP requirement'}: operator is invalid`)
    if (!Number.isFinite(Number(requirement.value))) errors.push(`${requirement.id || 'SAP requirement'}: value must be numeric`)
  }
  return errors
}

/**
 * Reduce the tiered degree-audit output to the stable facts financial aid may
 * consume. The snapshot deliberately omits course-level history and student
 * identity; callers attach those in their own secure workflow context.
 */
export const createSapAcademicProgressSnapshot = ({ tieredAudit, academicPlanId } = {}) => {
  if (!tieredAudit || !Array.isArray(tieredAudit.tiers)) return { snapshot: null, errors: ['tiered audit is required'] }
  const institution = tieredAudit.tiers.find((tier) => tier.tier === 'institution')?.results
    ?.find((result) => result.scope?.kind === 'institution')?.metrics || {}
  const plan = tieredAudit.degreeAudit?.plans?.find((item) => item.academicPlanId === academicPlanId)
  const planMetrics = tieredAudit.tiers.find((tier) => tier.tier === 'academic_plan')?.results
    ?.find((result) => result.scope?.academicPlanId === academicPlanId)?.metrics || {}
  if (!academicPlanId || !plan) return { snapshot: null, errors: ['academicPlanId must identify a plan in the tiered audit'] }
  return {
    snapshot: {
      source: 'tiered_degree_audit', auditedAt: tieredAudit.auditedAt,
      academicPlanId,
      tiers: { institution: clone(institution), academic_plan: clone(planMetrics) },
      counters: Object.fromEntries((plan.counters || []).map((counter) => [counter.id, {
        courses: counter.courses, credits: counter.credits,
      }])),
      // CBE and other program models may add evidence-derived measures here.
      progress: clone(tieredAudit.progress || {}),
    },
    errors: [],
  }
}

const resolveSapMetric = (source = {}, snapshot = {}) => {
  if (source.kind === 'tier') return snapshot.tiers?.[source.tier]?.[source.metric]
  if (source.kind === 'counter') return snapshot.counters?.[source.counterId]?.[source.metric]
  if (source.kind === 'progress') return snapshot.progress?.[source.metric]
  return undefined
}

/** Evaluate policy requirements against a previously calculated academic snapshot. */
export const calculateSatisfactoryAcademicProgress = ({ policy, academicProgress } = {}) => {
  const errors = validateSapPolicy(policy)
  if (!academicProgress || !isObject(academicProgress)) errors.push('academicProgress snapshot is required')
  if (errors.length) return { status: 'needs_review', evaluations: [], errors, decisionBoundary: 'not_an_aid_award_decision' }
  const evaluations = policy.requirements.map((requirement) => {
    const actual = resolveSapMetric(requirement.source, academicProgress)
    if (!Number.isFinite(Number(actual))) return { requirementId: requirement.id, satisfied: false, actual: null, message: 'Required academic-progress metric was unavailable.' }
    const expected = Number(requirement.value)
    const satisfied = requirement.operator === 'gte' ? Number(actual) >= expected
      : requirement.operator === 'lte' ? Number(actual) <= expected
        : Number(actual) === expected
    return {
      requirementId: requirement.id, label: requirement.label || requirement.id, source: requirement.source,
      operator: requirement.operator, expected, actual: Number(actual), satisfied,
      message: satisfied ? 'Policy measure met.' : 'Policy measure needs review.',
    }
  })
  return {
    status: evaluations.every((evaluation) => evaluation.satisfied) ? 'meets_policy' : 'needs_review',
    evaluations, errors: [],
    decisionBoundary: 'SAP result only; financial aid eligibility, awards, and disbursements require their owning workflow.',
  }
}
