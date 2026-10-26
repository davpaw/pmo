import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'
import { calculateSatisfactoryAcademicProgress, createSapPolicy } from './sap.js'

import { DEFAULT_SAP_THRESHOLDS, resolveSapThresholds } from '../../../src/contracts/money-policies.js'

export const ELIGIBILITY_WORKSPACE_ID = 'aid-eligibility'

/** Default policy data; an institution can supply validated thresholds at construction. */
export const DEFAULT_ELIGIBILITY_RULE = DEFAULT_SAP_THRESHOLDS

/** The widest the rule may be set. A value outside these limits is refused. */
export const ELIGIBILITY_RULE_LIMITS = Object.freeze({
  minGpa: Object.freeze({ min: 0, max: 4 }),
  minPace: Object.freeze({ min: 0, max: 100 }),
})

/** Counts below this are shown as a floor, never exactly. */
export const SMALL_COUNT = 5

export const validateEligibilityRule = (rule = {}) => {
  const errors = []
  const { minGpa, minPace } = ELIGIBILITY_RULE_LIMITS
  if (!Number.isFinite(rule.minGpa) || rule.minGpa < minGpa.min || rule.minGpa > minGpa.max) errors.push(`The GPA threshold must be a number from ${minGpa.min} to ${minGpa.max}.`)
  if (!Number.isFinite(rule.minPace) || rule.minPace < minPace.min || rule.minPace > minPace.max) errors.push(`The pace threshold must be a number from ${minPace.min} to ${minPace.max}.`)
  return errors
}

export const applyEligibilityRuleChange = (rule, patch = {}) => {
  const next = { ...rule, ...patch }
  const errors = validateEligibilityRule(next)
  return errors.length ? { ok: false, rule, errors } : { ok: true, rule: Object.freeze(next), errors: [] }
}

/** The rule as a SAP policy, so the existing SAP engine does the evaluating. */
export const ruleAsSapPolicy = (rule = DEFAULT_ELIGIBILITY_RULE) => createSapPolicy({
  id: 'eligibility-rule',
  title: 'Institution aid eligibility thresholds',
  effectiveFrom: '2026-08-01',
  requirements: [
    { id: 'gpa', label: 'Cumulative GPA', source: { kind: 'progress', metric: 'cumulativeGpa' }, operator: 'gte', value: rule.minGpa },
    { id: 'pace', label: 'Pace of completion', source: { kind: 'progress', metric: 'paceCompletionPercent' }, operator: 'gte', value: rule.minPace },
  ],
})

const standingOf = (rows) => {
  const graded = rows.filter((row) => row.points !== null && row.points !== undefined)
  const gradedCredits = graded.reduce((sum, row) => sum + row.credits, 0)
  const attempted = rows.reduce((sum, row) => sum + row.credits, 0)
  const earned = rows.filter((row) => row.grade !== 'F' && row.grade !== 'W').reduce((sum, row) => sum + row.credits, 0)
  return {
    attempted, earned,
    gpa: gradedCredits ? Math.round(graded.reduce((sum, row) => sum + row.points * row.credits, 0) / gradedCredits * 100) / 100 : null,
    pace: attempted ? Math.round(earned / attempted * 1000) / 10 : null,
  }
}

/** The widest the director's impact gate may be set: the share of students a rule change may newly put at risk. */
export const IMPACT_GATE_CEILING = 20
export const DEFAULT_IMPACT_GATE = Object.freeze({ maxNewlyAtRiskPct: 5 })

export const applyImpactGateChange = (gate, patch = {}) => {
  const next = { ...gate, ...patch }
  const ok = Number.isFinite(next.maxNewlyAtRiskPct) && next.maxNewlyAtRiskPct >= 0 && next.maxNewlyAtRiskPct <= IMPACT_GATE_CEILING
  return ok
    ? { ok: true, gate: Object.freeze(next), errors: [] }
    : { ok: false, gate, errors: [`The share of students a change may newly put at risk must be from 0 to ${IMPACT_GATE_CEILING} percent.`] }
}

export const maskSmall = (count) => (count > 0 && count < SMALL_COUNT ? `fewer than ${SMALL_COUNT}` : count)

const RENEWABLE = ['Scholarship', 'Grant']

export const createEligibilityService = (dataset = defaultDataset(), { rule = DEFAULT_ELIGIBILITY_RULE } = {}) => {
  const source = typeof rule === 'function' ? rule : resolveSapThresholds(rule)
  const institutionRule = () => typeof source === 'function' ? resolveSapThresholds(source()) : source
  institutionRule() // Validate once at construction, and again when an active policy changes.
  const base = createServiceFacade(ELIGIBILITY_WORKSPACE_ID, dataset)
  const { transcripts, students, sapReviews, aidAwards } = base.tables
  const rowsBy = new Map()
  for (const row of transcripts) {
    if (!rowsBy.has(row.studentId)) rowsBy.set(row.studentId, [])
    rowsBy.get(row.studentId).push(row)
  }
  const known = (id) => students.some((student) => student.id === id)

  /** Evaluate one student against a rule. A missing measure (no coursework yet) does not count against them. */
  const evaluate = (studentId, rule = institutionRule()) => {
    const standing = standingOf(rowsBy.get(studentId) || [])
    const progress = {}
    if (standing.gpa !== null) progress.cumulativeGpa = standing.gpa
    if (standing.pace !== null) progress.paceCompletionPercent = standing.pace
    if (!Object.keys(progress).length) return { standing, status: 'no-coursework', evaluations: [] }
    const policy = ruleAsSapPolicy(rule)
    policy.requirements = policy.requirements.filter((item) => (item.id === 'gpa' ? standing.gpa !== null : standing.pace !== null))
    const result = calculateSatisfactoryAcademicProgress({ policy, academicProgress: { tiers: {}, counters: {}, progress } })
    return { standing, status: result.status === 'meets_policy' ? 'meets' : 'at-risk', evaluations: result.evaluations }
  }

  return Object.freeze({
    ...base,
    evaluate,
    /** Why the student is, or is not, within the rule, measure by measure. */
    eligibilityFor: (studentId, rule = institutionRule()) => {
      if (!known(studentId)) return null
      const result = evaluate(studentId, rule)
      const review = sapReviews.find((item) => item.studentId === studentId) || null
      return {
        studentId, rule, status: result.status, standing: result.standing,
        measures: result.evaluations.map((item) => ({ id: item.requirementId, label: item.label, expected: item.expected, actual: item.actual, met: item.satisfied })),
        review: review && { status: review.status, term: review.term },
      }
    },
    /** What the student needs to keep each renewable award: the margin on every measure. */
    renewalFor: (studentId, rule = institutionRule()) => {
      if (!known(studentId)) return null
      const { standing, status } = evaluate(studentId, rule)
      const margin = (actual, floor) => (actual === null ? null : Math.round((actual - floor) * 100) / 100)
      return {
        studentId, rule, status,
        awards: aidAwards.filter((award) => award.studentId === studentId && RENEWABLE.includes(award.type) && award.status !== 'declined')
          .map((award) => ({ id: award.id, name: award.name, type: award.type, aidYear: award.aidYear })),
        margins: { gpa: margin(standing.gpa, rule.minGpa), pace: margin(standing.pace, rule.minPace) },
        standing,
      }
    },
    /** Review queue by status: counts only. */
    reviewSummary: () => {
      const byStatus = {}
      for (const item of sapReviews) byStatus[item.status] = (byStatus[item.status] || 0) + 1
      return { total: sapReviews.length, byStatus }
    },
    /**
     * How a proposed rule would move the number of students at risk. Modeled from
     * current standing; small counts are reported as a floor, never exactly.
     */
    simulate: (current, proposed) => {
      let before = 0
      let after = 0
      let newlyAtRisk = 0
      let newlyClear = 0
      let considered = 0
      for (const student of students) {
        const now = evaluate(student.id, current)
        if (now.status === 'no-coursework') continue
        considered += 1
        const then = evaluate(student.id, proposed)
        if (now.status === 'at-risk') before += 1
        if (then.status === 'at-risk') after += 1
        if (now.status === 'meets' && then.status === 'at-risk') newlyAtRisk += 1
        if (now.status === 'at-risk' && then.status === 'meets') newlyClear += 1
      }
      return { basis: 'modeled', considered, newlyAtRiskShare: considered ? newlyAtRisk / considered : 0, before: maskSmall(before), after: maskSmall(after), newlyAtRisk: maskSmall(newlyAtRisk), newlyClear: maskSmall(newlyClear) }
    },
  })
}

/** Read handlers for the platform API; a student reaches only their own standing. */
export const createEligibilityReadHandlers = (service = createEligibilityService()) => Object.freeze({
  'highered.aid-eligibility.eligibility': ({ subject }) => {
    const result = service.eligibilityFor(subject)
    return result ? { found: true, ...result } : { found: false, message: 'No eligibility record is on file for this person.' }
  },
  'highered.aid-eligibility.renewal': ({ subject }) => {
    const result = service.renewalFor(subject)
    return result ? { found: true, ...result } : { found: false, message: 'No renewal record is on file for this person.' }
  },
})
