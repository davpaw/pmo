export const ADMISSIONS_EVALUATION_POLICIES = Object.freeze([
  { id: 'admissions.evaluate.transcript', version: 1, effectiveFrom: '2026-08-01', component: 'transcript', weight: 40, explanation: 'The transcript contributes up to 40 points when present.' },
  { id: 'admissions.evaluate.essay', version: 1, effectiveFrom: '2026-08-01', component: 'essay', weight: 30, explanation: 'The essay contributes up to 30 points when present.' },
  { id: 'admissions.evaluate.recommendation', version: 1, effectiveFrom: '2026-08-01', component: 'recommendation', weight: 30, explanation: 'The recommendation letter contributes up to 30 points when present.' },
])

export const evaluateAdmissionsPolicies = ({ gpa, documents = {}, school, at = '2026-08-01' }) => {
  const trace = ADMISSIONS_EVALUATION_POLICIES.filter(policy => policy.effectiveFrom <= at).map(policy => {
    const received = Boolean(documents[policy.component])
    return { policyId: policy.id, version: policy.version, component: policy.component, applied: received, points: received ? policy.weight : 0, explanation: received ? policy.explanation : `${policy.component} is missing.` }
  })
  const numericGpa = Number(gpa)
  const gpaPoints = Number.isFinite(numericGpa) ? Math.max(0, Math.min(30, Math.round(numericGpa / 4 * 30))) : 0
  trace.push({ policyId: 'admissions.evaluate.gpa', version: 1, component: 'gpa', applied: Number.isFinite(numericGpa), points: gpaPoints, explanation: Number.isFinite(numericGpa) ? `GPA contributes ${gpaPoints} points.` : 'GPA is unavailable.' })
  const complete = trace.filter(item => item.component !== 'gpa').every(item => item.applied)
  return { decision: complete ? 'allow' : 'require-evidence', school: typeof school === 'string' ? school : null, score: trace.reduce((sum, item) => sum + item.points, 0), complete, trace }
}
