const DOCUMENTS = Object.freeze([
  { id: 'transcript', label: 'Transcript', weight: 40 },
  { id: 'essay', label: 'Personal essay', weight: 30 },
  { id: 'recommendation', label: 'Recommendation letter', weight: 30 },
])

export const ADMISSIONS_EVALUATION_RUBRIC = Object.freeze({ version: 1, maximum: 130, components: Object.freeze([{ id: 'gpa', weight: 30 }, ...DOCUMENTS]) })

export const admissionsSchoolFor = (app) => {
  const major = String(app.program || app.intendedMajor || '').toLowerCase()
  if (major.includes('engineer')) return 'Swanson School of Engineering'
  if (major.includes('comput') || major.includes('information')) return 'School of Computing and Information'
  if (major.includes('nurs')) return 'School of Nursing'
  return app.school || 'Dietrich School of Arts and Sciences'
}

export const evaluateAdmissionsApplication = (app) => {
  const gpa = Number(app.gpa)
  const gpaPoints = Number.isFinite(gpa) ? Math.max(0, Math.min(30, Math.round(gpa / 4 * 30))) : 0
  const components = DOCUMENTS.map(document => { const received = Boolean(app.file?.[document.id]); return { id: document.id, label: document.label, weight: document.weight, received, points: received ? document.weight : 0 } })
  return { applicationId: app.id, name: app.name, school: admissionsSchoolFor(app), score: gpaPoints + components.reduce((sum, item) => sum + item.points, 0), complete: components.every(item => item.received), gpaComponent: { points: gpaPoints, detail: Number.isFinite(gpa) ? `GPA ${gpa.toFixed(2)} of 4.00` : 'GPA unavailable' }, components }
}

export const runAdmissionsEvaluationWorkflow = ({ applications = [], now = new Date().toISOString(), schools } = {}) => {
  const schoolNames = schools || [...new Set(applications.map(admissionsSchoolFor))].sort()
  return schoolNames.map((school, index) => { const ranked = applications.filter(app => admissionsSchoolFor(app) === school).map(app => evaluateAdmissionsApplication(app)).sort((a, b) => b.score - a.score || a.applicationId.localeCompare(b.applicationId)); return { runId: `admissions-evaluation-${String(now).slice(0, 10)}-${index + 1}`, school, at: now, cadence: 'daily', applicantCount: ranked.length, ranked } })
}

export const admissionsCohortAnalytics = ({ applications = [], minimumVisibleCount = 10 } = {}) => {
  const ranked = applications.map(app => ({ applicationId: app.id, name: app.name, score: evaluateAdmissionsApplication(app).score })).sort((a, b) => b.score - a.score)
  const scoreBands = { '90-129': 0, '70-89': 0, '50-69': 0, '0-49': 0 }
  for (const row of ranked) { if (row.score >= 90) scoreBands['90-129'] += 1; else if (row.score >= 70) scoreBands['70-89'] += 1; else if (row.score >= 50) scoreBands['50-69'] += 1; else scoreBands['0-49'] += 1 }
  const buckets = (field) => { const counts = new Map(); for (const app of applications) { const value = app[field]; if (typeof value !== 'string' || !value) continue; counts.set(value, (counts.get(value) || 0) + 1) } return [...counts].sort(([a], [b]) => a.localeCompare(b)).map(([label, count]) => ({ label, count: count >= minimumVisibleCount ? count : null, suppressed: count < minimumVisibleCount })) }
  const suppress = bands => Object.fromEntries(Object.entries(bands).map(([label, count]) => [label, count >= minimumVisibleCount ? count : null]))
  return { minimumVisibleCount, ranked, scoreBands: suppress(scoreBands), sex: buckets('sex'), race: buckets('race'), location: buckets('location') }
}
