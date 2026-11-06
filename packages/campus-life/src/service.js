import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'
import { CAMPUS_RULE_LIMITS, DEFAULT_CAMPUS_RULES, resolveConductStandard } from '../../../src/contracts/campus-policies.js'
import { DEFAULT_SCREENING_CONFIG } from './index.js'

export const CAMPUS_LIFE_WORKSPACE_ID = 'campus-life'

export const ANNOUNCEMENT_LIMITS = Object.freeze({ titleMax: 80, bodyMax: 500 })
export const ANNOUNCEMENT_AUDIENCES = Object.freeze(['all-students', 'residents', 'commuters'])

export const validateAnnouncement = ({ title, body, audience } = {}) => {
  const errors = []
  if (!String(title || '').trim()) errors.push('Give the announcement a title.')
  else if (title.length > ANNOUNCEMENT_LIMITS.titleMax) errors.push(`A title is at most ${ANNOUNCEMENT_LIMITS.titleMax} characters.`)
  if (!String(body || '').trim()) errors.push('Write the message.')
  else if (body.length > ANNOUNCEMENT_LIMITS.bodyMax) errors.push(`A message is at most ${ANNOUNCEMENT_LIMITS.bodyMax} characters.`)
  if (!ANNOUNCEMENT_AUDIENCES.includes(audience)) errors.push('Choose who the announcement is for.')
  return errors
}

/** Which review terms a message trips. A hit raises the reviewer's attention; it never publishes or blocks on its own. */
export const screenAnnouncement = ({ title = '', body = '' } = {}, config = DEFAULT_SCREENING_CONFIG) => {
  const text = `${title} ${body}`.toLowerCase()
  const standard = resolveConductStandard({ riskTerms: config.riskTerms, highRiskTermCount: config.highRiskTermCount })
  const hits = standard.riskTerms.filter((term) => text.includes(term))
  return { hits, risk: hits.length > standard.highRiskTermCount ? 'high' : hits.length ? 'low' : 'none' }
}

/**
 * Reports on a published message or event. A report is one person's one flag with a reason; a target goes to a reviewer
 * once enough different people flagged it, or at once when the reason is safety. A reviewer who is not the author keeps,
 * removes or escalates it, and the decision closes the reports it covers. Reports never name the reporter to anyone but
 * the reviewer, and the counts the office sees name nobody.
 */
export const REPORT_TARGETS = Object.freeze(['message', 'event'])
export const REPORT_REASONS = Object.freeze(['spam', 'harassment', 'misinformation', 'safety', 'other'])
export const MODERATION_DECISIONS = Object.freeze(['keep', 'remove', 'escalate'])
export const DEFAULT_MODERATION_RULE = DEFAULT_CAMPUS_RULES.moderation
export const MODERATION_RULE_LIMITS = CAMPUS_RULE_LIMITS.moderation
export const ESCALATED_EVENT = 'campus_life.content_escalated'

export const validateModerationRule = (rule) => {
  const { min, max } = MODERATION_RULE_LIMITS.reviewAfterReports
  return !Number.isInteger(rule?.reviewAfterReports) || rule.reviewAfterReports < min || rule.reviewAfterReports > max ? [`A review starts after ${min} to ${max} reports.`] : []
}

export const applyModerationRuleChange = (current, patch = {}) => {
  const next = { ...current, ...Object.fromEntries(Object.entries(patch).filter(([key]) => key in current)) }
  const errors = validateModerationRule(next)
  return errors.length ? { ok: false, errors } : { ok: true, rule: Object.freeze(next) }
}

const sameTarget = (report, kind, id) => report.targetKind === kind && report.targetId === id

export const reportContent = (reports, { targetKind, targetId, reporterId, reason, at } = {}, { authorOf = () => null } = {}) => {
  const errors = []
  if (!REPORT_TARGETS.includes(targetKind)) errors.push(`Report a ${REPORT_TARGETS.join(' or ')}.`)
  if (!targetId) errors.push('Name what is reported.')
  if (!reporterId) errors.push('Name who is reporting.')
  else if (targetId && authorOf(targetKind, targetId) === reporterId) errors.push('You cannot report your own post.')
  if (!REPORT_REASONS.includes(reason)) errors.push(`Reason is one of ${REPORT_REASONS.join(', ')}.`)
  if (!Number.isFinite(Date.parse(at))) errors.push('A report has a date.')
  if (!errors.length && reports.some((item) => sameTarget(item, targetKind, targetId) && item.reporterId === reporterId && !item.decision)) errors.push('You have already reported this.')
  if (errors.length) return { ok: false, errors }
  const report = Object.freeze({ id: `RPT-${reports.length + 1}`, targetKind, targetId, reporterId, reason, at })
  return { ok: true, report, reports: Object.freeze([...reports, report]) }
}

const openTargets = (reports) => {
  const targets = new Map()
  for (const report of reports.filter((item) => !item.decision)) {
    const key = `${report.targetKind}:${report.targetId}`
    const entry = targets.get(key) ?? { targetKind: report.targetKind, targetId: report.targetId, reporters: new Set(), reasons: new Set() }
    entry.reporters.add(report.reporterId)
    entry.reasons.add(report.reason)
    targets.set(key, entry)
  }
  return [...targets.values()]
}

/** What waits for a reviewer, oldest target first. Ids go to the reviewer only. */
export const moderationQueue = (reports, rule = DEFAULT_MODERATION_RULE) => openTargets(reports)
  .map((entry) => ({ targetKind: entry.targetKind, targetId: entry.targetId, reports: entry.reporters.size, reasons: [...entry.reasons].sort(), urgent: entry.reasons.has('safety') }))
  .filter((entry) => entry.urgent || entry.reports >= rule.reviewAfterReports)
  .sort((a, b) => Number(b.urgent) - Number(a.urgent) || b.reports - a.reports || a.targetId.localeCompare(b.targetId))

/** Counts for the office: nothing names a post or a person. */
export const moderationSummary = (reports, rule = DEFAULT_MODERATION_RULE) => {
  const queue = moderationQueue(reports, rule)
  const small = (count) => (count > 0 && count < 5 ? 'fewer than 5' : count)
  return { waiting: small(queue.length), urgent: small(queue.filter((item) => item.urgent).length), messages: small(queue.filter((item) => item.targetKind === 'message').length), events: small(queue.filter((item) => item.targetKind === 'event').length), reviewAfterReports: rule.reviewAfterReports }
}

export const decideModeration = (reports, { targetKind, targetId, decision, by, at } = {}, { authorOf = () => null } = {}) => {
  const errors = []
  const open = reports.filter((item) => sameTarget(item, targetKind, targetId) && !item.decision)
  if (!open.length) errors.push('Nothing is waiting on this.')
  if (!MODERATION_DECISIONS.includes(decision)) errors.push(`Decide ${MODERATION_DECISIONS.join(', ')}.`)
  if (!by) errors.push('Name the reviewer.')
  else if (authorOf(targetKind, targetId) === by) errors.push('A reviewer does not decide on their own post.')
  else if (open.some((item) => item.reporterId === by)) errors.push('A reviewer does not decide on what they reported.')
  if (!Number.isFinite(Date.parse(at))) errors.push('A decision has a date.')
  if (errors.length) return { ok: false, errors }
  const visibility = decision === 'remove' ? 'hidden' : 'visible'
  const next = reports.map((item) => (open.includes(item) ? Object.freeze({ ...item, decision, decidedBy: by, decidedAt: at }) : item))
  return {
    ok: true,
    reports: Object.freeze(next),
    outcome: Object.freeze({ targetKind, targetId, decision, visibility, ...(decision === 'escalate' ? { handoff: { event: ESCALATED_EVENT, to: 'safety', targetKind, targetId } } : {}) }),
  }
}

/** Events and messages that must not be listed: removed ones, and ones held at once for a safety report. */
export const withheldTargets = (reports, targetKind) => new Set([
  ...reports.filter((item) => item.targetKind === targetKind && item.decision === 'remove').map((item) => item.targetId),
  ...openTargets(reports).filter((entry) => entry.targetKind === targetKind && entry.reasons.has('safety')).map((entry) => entry.targetId),
])

export const createCampusLifeService = (dataset = defaultDataset(), { conductStandard = {} } = {}) => {
  const standard = resolveConductStandard(conductStandard)
  const base = createServiceFacade(CAMPUS_LIFE_WORKSPACE_ID, dataset)
  const { events, students, housingAssignments, parkingPermits, parkingLots } = base.tables
  const residents = new Set(housingAssignments.map((row) => row.studentId))
  const commuterLots = new Set(parkingLots.filter((lot) => lot.permitType === 'commuter').map((lot) => lot.id))
  const commuters = new Set(parkingPermits.filter((row) => row.status === 'active' && commuterLots.has(row.lotId)).map((row) => row.studentId))
  return Object.freeze({
    ...base,
    screenAnnouncement: (message) => screenAnnouncement(message, standard),
    /** Events a student may see: drafts are internal and never listed. */
    publicEvents: (query = '', { reports = [] } = {}) => events
      .filter((event) => event.status !== 'draft' && !withheldTargets(reports, 'event').has(event.id) && event.name.toLowerCase().includes(String(query).toLowerCase()))
      .map((event) => ({ id: event.id, name: event.name, startsAt: event.startsAt, capacity: event.capacity, full: event.status === 'full' })),
    /**
     * The club and organization directory, from a `clubs` table of { id, name, category, description, status, meets,
     * publicContact } rows. Only active clubs are listed. `publicContact` is whatever the club chose to publish (a
     * shared address or a desk); an officer's own email or phone, an advisor's contact and the member list are never
     * returned, however a row was loaded. Null until a college publishes a directory.
     */
    clubs: ({ q, category } = {}) => {
      const rows = base.tables.clubs
      if (!Array.isArray(rows)) return null
      const text = String(q ?? '').trim().toLowerCase().slice(0, 80)
      const kind = String(category ?? '').trim().toLowerCase().slice(0, 40)
      const clip = (value, length) => (typeof value === 'string' ? value.slice(0, length) : null)
      return rows.filter((row) => row.status === 'active' && row.name)
        .filter((row) => (!kind || String(row.category ?? '').toLowerCase() === kind) && (!text || `${row.name} ${row.description ?? ''} ${row.category ?? ''}`.toLowerCase().includes(text)))
        .sort((a, b) => String(a.name).localeCompare(String(b.name)))
        .map((row) => ({ id: row.id, name: String(row.name).slice(0, 120), category: clip(row.category, 40), description: clip(row.description, 400), meets: clip(row.meets, 160), contact: clip(row.publicContact, 160) }))
    },
    eventSummary: () => ({
      open: events.filter((event) => event.status === 'open').length,
      full: events.filter((event) => event.status === 'full').length,
      draft: events.filter((event) => event.status === 'draft').length,
    }),
    /** How many people an audience would reach; a count, never a list. */
    reach: (audience) => ({ 'all-students': students.length, residents: residents.size, commuters: commuters.size })[audience] ?? 0,
  })
}

export const createCampusLifeReadHandlers = (service = createCampusLifeService(), { reports = service.tables.contentReports, rule = DEFAULT_MODERATION_RULE } = {}) => Object.freeze({
  'highered.campus-life.event-search': ({ query }) => {
    const found = service.publicEvents(query?.q, { reports: Array.isArray(reports) ? reports : [] })
    return { found: found.length > 0, events: found }
  },
  /** What waits for a reviewer. Targets are ids and reasons, and no reporter is named. */
  'highered.campus-life.moderation-queue': {
    roles: ['events-moderator', 'student-affairs'],
    run: () => {
      if (!Array.isArray(reports)) return { found: false, message: 'Content reports are not recorded in the data yet, so there is nothing to review.' }
      return { found: true, rule, summary: moderationSummary(reports, rule), queue: moderationQueue(reports, rule).slice(0, 50) }
    },
  },
  /** Public facts about active clubs, open to any signed-in person. Reads only. */
  'highered.campus-life.club-directory': ({ query }) => {
    const clubs = service.clubs({ q: query?.q, category: query?.category })
    if (clubs === null) return { found: false, message: 'The club directory is not recorded in the data yet, so there is nothing to show.' }
    if (!clubs.length) return { found: false, message: 'No club matches that.' }
    return { found: true, clubs: clubs.slice(0, 50), total: clubs.length, categories: [...new Set(clubs.map((club) => club.category).filter(Boolean))].sort() }
  },
})
