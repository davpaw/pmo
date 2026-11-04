/**
 * Who reviews a curriculum change, and how its impact is shown.
 *
 * The committee reviews every requirement change. A change that newly requires
 * a course for many students goes to the dean instead; "many" is a setting the
 * dean owns, so the committee cannot widen its own reach. Impact is a count of
 * students and never a list, and a small count is shown as a band so a handful
 * of people cannot be picked out.
 */
export const REVIEW_ROLES = Object.freeze({ committee: 'curriculum-committee', dean: 'dean' })

/** Counts below this are shown as "fewer than N". */
export const SMALL_COUNT = 5

export const DEFAULT_REVIEW_RULES = Object.freeze({
  deanFrom: 10,
  limits: Object.freeze({ deanFrom: 100 }),
})

const error = (code, field, message) => ({ code, field, message })

export const validateReviewRules = (rules) => {
  const errors = []
  const ceiling = rules?.limits?.deanFrom
  if (!Number.isInteger(ceiling) || ceiling < 0) errors.push(error('LIMIT_INVALID', 'limits.deanFrom', 'The ceiling must be a whole number.'))
  if (!Number.isInteger(rules?.deanFrom) || rules.deanFrom < 0 || rules.deanFrom > (ceiling ?? 0)) {
    errors.push(error('DEAN_FROM_INVALID', 'deanFrom', `Use a whole number from 0 to ${ceiling ?? 0}. Zero sends every change to the dean.`))
  }
  return errors
}

/** Changes the escalation point. Only deanFrom can change; the ceiling is locked. */
export const applyReviewRulesChange = (rules, patch = {}) => {
  const locked = Object.keys(patch).filter((key) => key !== 'deanFrom')
  if (locked.length > 0) return { ok: false, rules, errors: locked.map((key) => error('FIELD_LOCKED', key, `${key} cannot be changed here.`)) }
  const next = Object.freeze({ ...rules, ...patch })
  const errors = validateReviewRules(next)
  return errors.length > 0 ? { ok: false, rules, errors } : { ok: true, rules: next, errors: [] }
}

/** Which body reviews a change that newly requires a course for this many students. */
export const approvalForRevision = (rules, newlyRequired) => {
  const escalated = newlyRequired >= rules.deanFrom
  return {
    approverRole: escalated ? REVIEW_ROLES.dean : REVIEW_ROLES.committee,
    escalated, threshold: rules.deanFrom,
    reason: escalated
      ? (rules.deanFrom === 0 ? 'Every curriculum change goes to the dean.' : `${newlyRequired} students would newly need it, which is at or above the dean’s ${rules.deanFrom}.`)
      : `${newlyRequired} students would newly need it, below the dean’s ${rules.deanFrom}, so the committee reviews it.`,
  }
}

export const shownCount = (count) => (count > 0 && count < SMALL_COUNT ? `fewer than ${SMALL_COUNT}` : String(count))

/** What a revision does, with counts only, the catalog release it was measured against and its assumptions. */
export const impactReport = ({ revision, impact, release, rules = DEFAULT_REVIEW_RULES }) => ({
  revisionId: revision.id,
  majorName: revision.majorName,
  change: revision.change,
  courseId: revision.courseId,
  status: revision.status,
  catalogReleaseId: release?.id ?? null,
  basis: 'modeled',
  assumptions: [
    'Current majors and recorded requested or approved major changes are included.',
    'A completed course, accepted transfer equivalent or approved waiver satisfies the requirement.',
    'Dropped and re-credited requirements use the revision operation recorded in the catalog.',
  ],
  operation: impact.operation,
  counts: { students: impact.students, alreadyCompleted: impact.alreadyCompleted, newlyRequired: impact.newlyRequired, transferOrWaiver: impact.transferOrWaiver, changingMajor: impact.changingMajor, requirementsDropped: impact.requirementsDropped, requirementsRecredited: impact.requirementsRecredited },
  shown: { students: shownCount(impact.students), alreadyCompleted: shownCount(impact.alreadyCompleted), newlyRequired: shownCount(impact.newlyRequired), transferOrWaiver: shownCount(impact.transferOrWaiver), changingMajor: shownCount(impact.changingMajor), requirementsDropped: shownCount(impact.requirementsDropped), requirementsRecredited: shownCount(impact.requirementsRecredited) },
  approval: approvalForRevision(rules, impact.newlyRequired),
})
