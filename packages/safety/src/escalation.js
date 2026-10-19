import { createSafetyService } from './index.js'

/** A follow-up this many hours past due is escalated to the on-call lead. */
export const DEFAULT_SAFETY_RULE = Object.freeze({ escalateAfterHours: 24 })
export const SAFETY_RULE_LIMITS = Object.freeze({ escalateAfterHours: Object.freeze({ min: 1, max: 72 }) })

export const SMALL_SAFETY_COUNT = 5
export const maskSmallSafety = (count) => (count > 0 && count < SMALL_SAFETY_COUNT ? `fewer than ${SMALL_SAFETY_COUNT}` : count)

export const validateSafetyRule = (rule) => {
  const { min, max } = SAFETY_RULE_LIMITS.escalateAfterHours
  return !Number.isInteger(rule?.escalateAfterHours) || rule.escalateAfterHours < min || rule.escalateAfterHours > max
    ? [`A follow-up is escalated between ${min} and ${max} whole hours after it is due.`]
    : []
}

export const applySafetyRuleChange = (current, patch = {}) => {
  const next = { ...current, ...Object.fromEntries(Object.entries(patch).filter(([key]) => key in current)) }
  const errors = validateSafetyRule(next)
  return errors.length ? { ok: false, errors } : { ok: true, rule: Object.freeze(next) }
}

const HOUR = 3600000

/**
 * The responder brief: counts by severity and follow-up state. It carries no
 * incident id, category, location or person; those stay in the restricted record.
 */
export const createSafetyBrief = (service = createSafetyService()) => {
  const asOf = Date.parse(service.asOf)
  const hoursLate = (incident) => (asOf - Date.parse(incident.followUpDueAt)) / HOUR
  const brief = (rule = DEFAULT_SAFETY_RULE) => {
    const open = service.openIncidents()
    const overdue = service.overdueFollowUps()
    const bySeverity = {}
    for (const incident of open) bySeverity[incident.severity] = (bySeverity[incident.severity] || 0) + 1
    return {
      open: open.length,
      bySeverity: Object.fromEntries(Object.entries(bySeverity).map(([key, count]) => [key, maskSmallSafety(count)])),
      overdueFollowUps: maskSmallSafety(overdue.length),
      escalated: maskSmallSafety(overdue.filter((incident) => hoursLate(incident) >= rule.escalateAfterHours).length),
      responders: Object.keys(service.responderLoad()).length,
      escalateAfterHours: rule.escalateAfterHours,
    }
  }
  /** Exact count, for the pilot's own tests. */
  const escalatedCount = (rule = DEFAULT_SAFETY_RULE) => service.overdueFollowUps().filter((incident) => hoursLate(incident) >= rule.escalateAfterHours).length
  return Object.freeze({ brief, escalatedCount })
}

export const EMERGENCY_GUIDANCE = Object.freeze({
  emergency: 'In an emergency call your institution\'s emergency number first.',
  steps: Object.freeze([
    'Move to a safe place and stay on the line with the dispatcher.',
    'Report what is happening, where you are, and who is hurt.',
    'Follow the instructions of campus safety staff on arrival.',
  ]),
  notice: 'Illustrative text. Each institution supplies its own numbers and shelter locations.',
})

/**
 * The brief is for responders. Anyone else asking for status is told plainly that
 * a report's status is not available yet, because reports are not linked to the
 * person who made them. Emergency guidance is open to everyone signed in.
 */
export const createSafetyReadHandlers = (service = createSafetyService(), safetyBrief = createSafetyBrief(service)) => Object.freeze({
  'highered.safety.incident-status': ({ actor }) => (actor?.roles?.includes('safety-responder')
    ? { found: true, ...safetyBrief.brief() }
    : { found: false, message: 'The status of a report is not available here yet. Call the campus emergency number for anything urgent.' }),
  'highered.safety.emergency-guidance': () => EMERGENCY_GUIDANCE,
})
