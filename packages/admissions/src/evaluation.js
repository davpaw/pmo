export const ADMISSIONS_EVALUATION_POLICIES = Object.freeze([
  { id: 'admissions.evaluate.transcript', version: 1, effectiveFrom: '2026-08-01', component: 'transcript', weight: 40, title: 'Transcript evaluation', explanation: 'Award transcript evidence by completion and academic standing.' },
  { id: 'admissions.evaluate.essay', version: 1, effectiveFrom: '2026-08-01', component: 'essay', weight: 30, title: 'Essay evaluation', explanation: 'Award essay evidence when the personal essay is complete.' },
  { id: 'admissions.evaluate.recommendation', version: 1, effectiveFrom: '2026-08-01', component: 'recommendation', weight: 30, title: 'Recommendation-letter evaluation', explanation: 'Award recommendation evidence when the letter is complete.' },
])

export const ADMISSIONS_SCHOOLS = Object.freeze(['Dietrich School of Arts and Sciences','Swanson School of Engineering','School of Computing and Information','School of Nursing'])

const text = value => typeof value === 'string' && value.trim().length > 0
const documentValue = (app, id) => Boolean(app.documents?.[id] ?? app.file?.[id])

export const admissionsSchoolFor = (app) => {
  const major = String(app.intendedMajor || app.program || '').toLowerCase()
  if (major.includes('engineer')) return 'Swanson School of Engineering'
  if (major.includes('comput') || major.includes('information')) return 'School of Computing and Information'
  if (major.includes('nurs')) return 'School of Nursing'
  return text(app.school) ? app.school : 'Dietrich School of Arts and Sciences'
}

export const evaluateAdmissionsApplication = (app) => {
  const gpa = Number(app.gpa)
  const components = [
    { ...ADMISSIONS_EVALUATION_POLICIES[0], received: documentValue(app, 'transcript'), points: documentValue(app, 'transcript') ? 40 : 0, detail: documentValue(app, 'transcript') ? 'Transcript received' : 'Transcript missing' },
    { ...ADMISSIONS_EVALUATION_POLICIES[1], received: documentValue(app, 'essay'), points: documentValue(app, 'essay') ? 30 : 0, detail: documentValue(app, 'essay') ? 'Essay received' : 'Essay missing' },
    { ...ADMISSIONS_EVALUATION_POLICIES[2], received: documentValue(app, 'recommendation'), points: documentValue(app, 'recommendation') ? 30 : 0, detail: documentValue(app, 'recommendation') ? 'Recommendation letter received' : 'Recommendation letter missing' },
  ]
  const gpaPoints = Number.isFinite(gpa) ? Math.max(0, Math.min(30, Math.round(gpa / 4 * 30))) : 0
  return Object.freeze({ score: components.reduce((sum, item) => sum + item.points, 0) + gpaPoints, complete: components.every(item => item.received), gpa: Number.isFinite(gpa) ? gpa : null, school: admissionsSchoolFor(app), components: Object.freeze(components), gpaComponent: Object.freeze({ policyId: 'admissions.evaluate.gpa', version: 1, weight: 30, points: gpaPoints, detail: Number.isFinite(gpa) ? `GPA ${gpa.toFixed(2)} of 4.00` : 'GPA unavailable' }) })
}

export const admissionsScoringRubric = () => Object.freeze({ version: 1, maximum: 130, components: Object.freeze([{ id: 'gpa', weight: 30, range: '0-30 points' }, ...ADMISSIONS_EVALUATION_POLICIES.map(policy => ({ id: policy.component, weight: policy.weight, range: `0-${policy.weight} points` }))]) })

export const runAdmissionsEvaluationWorkflow = ({ applications = [], schools = ADMISSIONS_SCHOOLS, now = new Date().toISOString() } = {}) => Object.freeze(schools.map((school, index) => {
  const ranked = applications.filter(app => admissionsSchoolFor(app) === school).map(app => ({ applicationId: app.id, school, ...evaluateAdmissionsApplication(app) })).sort((a, b) => b.score - a.score || String(a.applicationId).localeCompare(String(b.applicationId)))
  return Object.freeze({ runId: `admissions-evaluation-${String(now).slice(0, 10)}-${index + 1}`, school, at: now, cadence: 'daily', applicantCount: ranked.length, ranked: Object.freeze(ranked), policyVersions: Object.freeze(ADMISSIONS_EVALUATION_POLICIES.map(p => `${p.id}@${p.version}`)) })
}))

export const admissionsCohortAnalytics = ({ applications = [], minimumVisibleCount = 10 } = {}) => {
  const ranked = applications.map(app => ({ applicationId: app.id, score: evaluateAdmissionsApplication(app).score })).sort((a, b) => b.score - a.score)
  const scoreBands = { '90-129': 0, '70-89': 0, '50-69': 0, '0-49': 0 }
  const buckets = (field) => {
    const counts = new Map()
    for (const app of applications) {
      const value = app[field]
      if (!text(value)) continue
      counts.set(value, (counts.get(value) || 0) + 1)
    }
    return [...counts].sort(([a], [b]) => a.localeCompare(b)).map(([label, count]) => ({ label, count: count >= minimumVisibleCount ? count : null, suppressed: count < minimumVisibleCount }))
  }
  for (const row of ranked) {
    if (row.score >= 90) scoreBands['90-129'] += 1
    else if (row.score >= 70) scoreBands['70-89'] += 1
    else if (row.score >= 50) scoreBands['50-69'] += 1
    else scoreBands['0-49'] += 1
  }
  const suppress = bands => Object.fromEntries(Object.entries(bands).map(([label, count]) => [label, count >= minimumVisibleCount ? count : null]))
  return Object.freeze({ minimumVisibleCount, ranked: Object.freeze(ranked), scoreBands: Object.freeze(suppress(scoreBands)), sex: Object.freeze(buckets('sex')), race: Object.freeze(buckets('race')), location: Object.freeze(buckets('location')) })
}
