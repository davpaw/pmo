import { createSafetyService } from './index.js'
import { CAMPUS_RULE_LIMITS, DEFAULT_CAMPUS_RULES } from '../../../src/contracts/campus-policies.js'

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
 * Disclosure beyond the responder. A recipient outside the response team sees only the fields listed for that recipient,
 * for a limited time, and only after a named approver who is neither the person asking nor the recipient agrees. The
 * approver must hold the safety lead role; `approverRoles` says what the platform knows about them.
 */
export const DISCLOSURE_RECIPIENTS = Object.freeze({
  'conduct-office': Object.freeze(['severity', 'status', 'followUpDueAt']),
  counseling: Object.freeze(['severity', 'status']),
  'law-enforcement': Object.freeze(['severity', 'status', 'followUpDueAt', 'category', 'building']),
})
export const DISCLOSURE_APPROVER_ROLE = 'safety-lead'
export const DEFAULT_DISCLOSURE_RULE = DEFAULT_CAMPUS_RULES.disclosure
export const DISCLOSURE_RULE_LIMITS = CAMPUS_RULE_LIMITS.disclosure
const HOURS = 3600000

export const validateDisclosureRule = (rule) => {
  const { min, max } = DISCLOSURE_RULE_LIMITS.validHours
  return !Number.isInteger(rule?.validHours) || rule.validHours < min || rule.validHours > max ? [`A disclosure lasts between ${min} and ${max} whole hours.`] : []
}

export const applyDisclosureRuleChange = (current, patch = {}) => {
  const next = { ...current, ...Object.fromEntries(Object.entries(patch).filter(([key]) => key in current)) }
  const errors = validateDisclosureRule(next)
  return errors.length ? { ok: false, errors } : { ok: true, rule: Object.freeze(next) }
}

export const requestDisclosure = ({ incidentId, to, reason, requestedBy, at } = {}) => {
  const errors = []
  if (!incidentId) errors.push('Name the incident.')
  if (!DISCLOSURE_RECIPIENTS[to]) errors.push(`Recipient is one of ${Object.keys(DISCLOSURE_RECIPIENTS).join(', ')}.`)
  if (!String(reason ?? '').trim()) errors.push('Give the reason for sharing.')
  if (!requestedBy) errors.push('Name who is asking.')
  if (!Number.isFinite(Date.parse(at))) errors.push('A request has a date.')
  return errors.length ? { ok: false, errors } : { ok: true, request: Object.freeze({ incidentId, to, reason: String(reason).trim().slice(0, 300), requestedBy, requestedAt: at, status: 'requested', fields: DISCLOSURE_RECIPIENTS[to] }) }
}

export const decideDisclosure = (request, { approver, approverRoles = [], decision, at } = {}, rule = DEFAULT_DISCLOSURE_RULE) => {
  const errors = []
  if (request?.status !== 'requested') errors.push('Only a request waiting for a decision can be decided.')
  if (!approver) errors.push('A named approver decides.')
  else if (approver === request?.requestedBy) errors.push('The person asking does not approve.')
  else if (approver === request?.to) errors.push('The recipient does not approve their own access.')
  if (approver && !approverRoles.includes(DISCLOSURE_APPROVER_ROLE)) errors.push(`The approver must hold the ${DISCLOSURE_APPROVER_ROLE} role.`)
  if (!['approve', 'deny'].includes(decision)) errors.push('Approve or deny.')
  if (!Number.isFinite(Date.parse(at))) errors.push('A decision has a date.')
  if (errors.length) return { ok: false, errors }
  const approved = decision === 'approve'
  return { ok: true, request: Object.freeze({ ...request, status: approved ? 'approved' : 'denied', decidedBy: approver, decidedAt: at, ...(approved ? { expiresAt: new Date(Date.parse(at) + rule.validHours * HOURS).toISOString() } : {}) }) }
}

/** What an approved disclosure shows, while it lasts: only the listed fields of the incident, nothing else. */
export const disclosedView = (request, incident, at) => {
  if (request?.status !== 'approved' || Date.parse(at) >= Date.parse(request.expiresAt) || incident?.id !== request.incidentId) return null
  return Object.fromEntries(request.fields.filter((field) => field in incident).map((field) => [field, incident[field]]))
}

/**
 * A report is linked to the person who made it, so a student can be told what became of their own. The link holds ids only.
 * The student sees one of three plain states, never the severity, the responder or what others reported.
 */
export const linkReport = ({ incidentId, reporterId, at, id } = {}) => {
  const errors = []
  if (!incidentId) errors.push('Name the incident.')
  if (!reporterId) errors.push('Name who reported.')
  if (!Number.isFinite(Date.parse(at))) errors.push('A report has a date.')
  return errors.length ? { ok: false, errors } : { ok: true, link: Object.freeze({ id: id ?? `${incidentId}:${reporterId}`, incidentId, reporterId, filedAt: at }) }
}

const REPORT_WORDING = Object.freeze({ received: 'We have your report and it is waiting for a responder.', 'being-looked-at': 'A responder is looking into your report.', resolved: 'Your report has been resolved.' })

export const reportStatusFor = (links, incidents, reporterId) => links
  .filter((link) => link.reporterId === reporterId)
  .map((link) => {
    const incident = incidents.find((item) => item.id === link.incidentId)
    const status = !incident ? 'received' : CLOSED_STATUSES.has(incident.status) ? 'resolved' : incident.responderId ? 'being-looked-at' : 'received'
    return { reportId: link.id, filedAt: link.filedAt, status, message: REPORT_WORDING[status] }
  })

const CLOSED_STATUSES = new Set(['closed', 'resolved'])

/**
 * Emergency guidance for where a person is. The fixed text stays; a shelter listed for their building and any alert in
 * force for that building (or for the whole campus) are added. With no building or no feed it is the fixed text, so
 * nothing is invented. An alert is { id, message, startsAt, endsAt, buildingIds } where an empty or missing `buildingIds`
 * means the whole campus.
 */
export const guidanceFor = ({ buildingId, at } = {}, { shelters = [], alerts = [] } = {}) => {
  const now = Date.parse(at)
  const shelter = buildingId ? shelters.find((item) => item.buildingId === buildingId) : null
  const active = Number.isFinite(now) ? alerts.filter((alert) => Date.parse(alert.startsAt) <= now && now < Date.parse(alert.endsAt) && (!alert.buildingIds?.length || (buildingId && alert.buildingIds.includes(buildingId)))) : []
  return {
    ...EMERGENCY_GUIDANCE,
    ...(shelter ? { shelter: { name: String(shelter.name).slice(0, 80), where: typeof shelter.where === 'string' ? shelter.where.slice(0, 160) : null } } : {}),
    alerts: active.map((alert) => ({ id: alert.id, message: String(alert.message).slice(0, 280), scope: alert.buildingIds?.length ? 'building' : 'campus' })),
  }
}

/**
 * The brief is for responders. Anyone else asking for status is told plainly that
 * a report's status is not available yet, because reports are not linked to the
 * person who made them. Emergency guidance is open to everyone signed in.
 */
export const createSafetyReadHandlers = (service = createSafetyService(), safetyBrief = createSafetyBrief(service), { reportLinks = service.tables.incidentReportLinks, disclosures = service.tables.disclosureRequests, guidanceSources } = {}) => Object.freeze({
  'highered.safety.incident-status': ({ actor, subject }) => {
    if (actor?.roles?.includes('safety-responder')) return { found: true, ...safetyBrief.brief() }
    const own = Array.isArray(reportLinks) && actor?.id && subject === actor.id ? reportStatusFor(reportLinks, service.tables.incidents, subject) : []
    if (own.length) return { found: true, reports: own }
    return { found: false, message: 'The status of a report is not available here yet. Call the campus emergency number for anything urgent.' }
  },
  /** What is waiting for the safety lead, and what is shared and until when. No reason text and no incident detail leave here. */
  'highered.safety.disclosure-requests': {
    roles: ['safety-lead', 'safety-responder'],
    run: () => {
      if (!Array.isArray(disclosures)) return { found: false, message: 'Disclosure requests are not recorded in the data yet, so there is nothing to show.' }
      const byStatus = {}
      for (const item of disclosures) byStatus[item.status] = (byStatus[item.status] || 0) + 1
      const asOf = Date.parse(service.asOf)
      return {
        found: true,
        byStatus,
        requests: disclosures.slice(0, 50).map((item) => ({
          incidentId: item.incidentId, to: item.to, status: item.status, requestedAt: item.requestedAt, fields: item.fields,
          ...(item.status === 'approved' ? { expiresAt: item.expiresAt, active: asOf < Date.parse(item.expiresAt) } : {}),
        })),
      }
    },
  },
  'highered.safety.emergency-guidance': ({ query } = {}) => (guidanceSources ? guidanceFor({ buildingId: typeof query?.building === 'string' ? query.building.slice(0, 60) : null, at: service.asOf }, guidanceSources) : EMERGENCY_GUIDANCE),
})
