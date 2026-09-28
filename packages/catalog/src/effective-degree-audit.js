/**
 * Resolve the historical policy context before evaluating a student's audit.
 *
 * Student Records owns program-enrollment history and transcript attempts;
 * Catalog owns locked rulesets. This adapter refuses to guess when the
 * program or effective policy is ambiguous.
 */
import { runTieredDegreeAudit } from './tiered-audit.js'
import { validateDegreeAuditRuleset } from './degree-audit-rulesets.js'

const text = (value) => String(value ?? '').trim()
const instant = (value) => {
  const parsed = new Date(value)
  return Number.isNaN(parsed.valueOf()) ? null : parsed
}
const activeOn = (record = {}, at) => {
  const from = instant(record.effectiveFrom || record.startedAt)
  const to = instant(record.effectiveTo || record.endedAt)
  return (!from || from <= at) && (!to || to >= at)
}

/** Find exactly one active program enrollment for the student on the audit date. */
export const resolveStudentProgramEnrollment = ({ studentId, programEnrollments = [], auditedAt = new Date().toISOString() } = {}) => {
  const at = instant(auditedAt)
  if (!text(studentId)) return { enrollment: null, errors: ['studentId is required'] }
  if (!at) return { enrollment: null, errors: ['auditedAt must be a valid ISO date or instant'] }
  const matches = programEnrollments.filter((record) => record.studentId === studentId && text(record.programId) && activeOn(record, at))
  if (!matches.length) return { enrollment: null, errors: ['student has no active program enrollment on the audit date'] }
  if (matches.length > 1) return { enrollment: null, errors: ['student has multiple active program enrollments on the audit date'] }
  return { enrollment: matches[0], errors: [] }
}

/** Find the sole locked ruleset that governs the selected program on that date. */
export const resolveEffectiveDegreeAuditRuleset = ({ programEnrollment, rulesets = [], auditedAt = new Date().toISOString() } = {}) => {
  const at = instant(auditedAt)
  if (!at) return { ruleset: null, academicPlan: null, errors: ['auditedAt must be a valid ISO date or instant'] }
  if (!text(programEnrollment?.programId)) return { ruleset: null, academicPlan: null, errors: ['programEnrollment.programId is required'] }
  const matches = rulesets.flatMap((ruleset) => {
    if (ruleset?.state !== 'locked' || !activeOn(ruleset, at) || validateDegreeAuditRuleset(ruleset).length) return []
    const plans = (ruleset.academicPlans || []).filter((plan) => plan.programId === programEnrollment.programId)
    return plans.map((academicPlan) => ({ ruleset, academicPlan }))
  })
  if (!matches.length) return { ruleset: null, academicPlan: null, errors: ['no locked ruleset is effective for the student program on the audit date'] }
  if (matches.length > 1) return { ruleset: null, academicPlan: null, errors: ['multiple locked rulesets are effective for the student program on the audit date'] }
  return { ...matches[0], errors: [] }
}

/**
 * Evaluate attempts against the exact active program and immutable ruleset.
 * The result is advisory; it neither changes transcripts nor confers a degree.
 */
export const runEffectiveDegreeAudit = ({
  studentId, programEnrollments = [], rulesets = [], attempts = [], auditedAt = new Date().toISOString(),
} = {}) => {
  const enrollment = resolveStudentProgramEnrollment({ studentId, programEnrollments, auditedAt })
  if (enrollment.errors.length) return { audit: null, context: null, errors: enrollment.errors }
  const resolved = resolveEffectiveDegreeAuditRuleset({ programEnrollment: enrollment.enrollment, rulesets, auditedAt })
  if (resolved.errors.length) return { audit: null, context: null, errors: resolved.errors }
  const applicableTemplates = (resolved.ruleset.ruleTemplates || []).filter((template) => template.scope?.kind !== 'academic_plan' || template.scope.academicPlanId === resolved.academicPlan.id)
  const audit = runTieredDegreeAudit({
    academicPlans: [resolved.academicPlan], ruleTemplates: applicableTemplates,
    attempts, catalogCourses: resolved.ruleset.catalogReleaseSnapshot.courses, auditedAt,
  })
  return {
    audit,
    context: {
      studentId, programId: enrollment.enrollment.programId, programEnrollmentId: enrollment.enrollment.id || null,
      rulesetId: resolved.ruleset.id, rulesetVersion: resolved.ruleset.version, rulesetIntegrityHash: resolved.ruleset.integrityHash,
      catalogReleaseId: resolved.ruleset.catalogReleaseId, academicPlanId: resolved.academicPlan.id, auditedAt,
      policy: 'Read-only audit projection. Student Records remains the authority for transcripts and credential conferral.',
    },
    errors: audit.errors,
  }
}
