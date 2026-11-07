import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'

export const SUPPORT_WORKSPACE_ID = 'support'

const DAY = 86400000

/** A case still open after this many days is an exception for its owner. */
export const DEFAULT_SUPPORT_RULE = Object.freeze({ staleAfterDays: 7 })
export const SUPPORT_RULE_LIMITS = Object.freeze({ staleAfterDays: Object.freeze({ min: 2, max: 30 }) })

/** Counts below this are shown as a floor so a small group cannot be picked out. */
export const SMALL_CASE_COUNT = 5
export const maskSmall = (count) => (count > 0 && count < SMALL_CASE_COUNT ? `fewer than ${SMALL_CASE_COUNT}` : count)

export const validateSupportRule = (rule) => {
  const errors = []
  const { min, max } = SUPPORT_RULE_LIMITS.staleAfterDays
  if (!Number.isInteger(rule?.staleAfterDays) || rule.staleAfterDays < min || rule.staleAfterDays > max) {
    errors.push(`A case may wait between ${min} and ${max} whole days before it is flagged.`)
  }
  return errors
}

export const applySupportRuleChange = (current, patch = {}) => {
  const next = { ...current, ...Object.fromEntries(Object.entries(patch).filter(([key]) => key in current)) }
  const errors = validateSupportRule(next)
  return errors.length ? { ok: false, errors } : { ok: true, rule: Object.freeze(next) }
}

/**
 * Which module owns each kind of case, and the work unit a hand-off proposes there. A category that is not listed stays
 * with the coach. A hand-off moves what a student told one office to another, so it waits for a consent on that case.
 */
export const SUPPORT_ROUTES = Object.freeze({
  'Academic coaching': Object.freeze({ to: 'academics', workUnit: 'advisor-appointment' }),
  'Tutoring referral': Object.freeze({ to: 'academics', workUnit: 'learning-support' }),
  'Basic needs support': Object.freeze({ to: 'student-aid', workUnit: 'aid-appeal' }),
  'Wellness check-in': Object.freeze({ to: 'student-health', workUnit: 'appointment-request' }),
  'Accessibility planning': Object.freeze({ to: 'student-health', workUnit: 'accommodation-note' }),
})
export const ROUTED_EVENT = 'support.case_routed'
export const CONSENT_SCOPE = 'support-referral'

/**
 * A consent is its own record, not a flag on the case: who agreed, to what, when and from where. The latest record for a
 * case decides. Records are only appended; withdrawing is a new record, so what was agreed before stays on file.
 */
export const consentFromCase = (row) => ({ caseId: row.id, studentId: row.studentId, scope: CONSENT_SCOPE, granted: Boolean(row.consentToShare), recordedAt: row.openedAt, recordedBy: row.studentId, source: 'intake' })

export const recordConsent = (records, { caseId, studentId, granted, at, by } = {}, cases = []) => {
  const row = cases.find((item) => item.id === caseId)
  const errors = []
  if (!row) errors.push('There is no such case.')
  else if (row.studentId !== studentId) errors.push('A consent is recorded about the student\u2019s own case.')
  if (by !== studentId) errors.push('Only the student agrees or withdraws.')
  if (typeof granted !== 'boolean') errors.push('Say whether consent is given or withdrawn.')
  if (!Number.isFinite(Date.parse(at))) errors.push('A consent has a date.')
  if (!errors.length && Date.parse(at) < Math.max(...records.filter((item) => item.caseId === caseId).map((item) => Date.parse(item.recordedAt)), 0)) errors.push('A consent cannot be dated before the one it replaces.')
  if (errors.length) return { ok: false, errors }
  const record = Object.freeze({ caseId, studentId, scope: CONSENT_SCOPE, granted, recordedAt: at, recordedBy: by, source: 'student' })
  return { ok: true, record, records: Object.freeze([...records, record]) }
}

export const consentFor = (records, caseId) => records
  .filter((item) => item.caseId === caseId)
  .reduce((latest, item) => (!latest || Date.parse(item.recordedAt) >= Date.parse(latest.recordedAt) ? item : latest), null)

export const createSupportService = (dataset = defaultDataset()) => {
  const base = createServiceFacade(SUPPORT_WORKSPACE_ID, dataset)
  const { supportCases, supportSlots, staff, students } = base.tables
  const asOf = Date.parse(dataset.meta.asOf)
  const known = (id) => students.some((student) => student.id === id)
  const nameOf = (staffId) => {
    const member = staff.find((item) => item.id === staffId)
    return member ? `${member.name.first} ${member.name.last}` : 'Unassigned'
  }
  const ageDays = (row) => Math.floor((asOf - Date.parse(row.openedAt)) / DAY)
  const isOpen = (row) => row.status !== 'closed'
  // What the student sees of a case: who owns it and where it stands, never intake detail.
  const view = (row) => ({ id: row.id, category: row.category, status: row.status, owner: nameOf(row.ownerId), openedAt: row.openedAt, daysOpen: ageDays(row), consentToShare: row.consentToShare, ...(row.routedAt ? { routedAt: row.routedAt } : {}) })

  const service = Object.freeze({
    ...base,
    casesFor: (studentId) => supportCases.filter((row) => row.studentId === studentId).map(view),
    /** Whether a case may be shared beyond its owner; a referral needs a yes on every open case. */
    sharing: (studentId) => {
      if (!known(studentId)) return null
      const open = supportCases.filter((row) => row.studentId === studentId && isOpen(row))
      return { open: open.length, mayShare: open.length > 0 && open.every((row) => row.consentToShare), consentNeeded: open.filter((row) => !row.consentToShare).length }
    },
    /** The consent records on file, one per case from intake, then any the student added. */
    consentRecords: (studentId, added = []) => [...supportCases.filter((row) => row.studentId === studentId).map(consentFromCase), ...added.filter((item) => item.studentId === studentId)],
    /**
     * Where a case goes. A case whose category another module owns is handed on only while it is open and the latest
     * consent on it is a yes; otherwise the answer says why it is held. The hand-off names the module and work unit and
     * carries no intake detail.
     */
    routeFor: (caseId, added = []) => {
      const row = supportCases.find((item) => item.id === caseId)
      if (!row) return null
      const route = SUPPORT_ROUTES[row.category] || null
      const consent = consentFor([consentFromCase(row), ...added.filter((item) => item.caseId === caseId)], caseId)
      const held = !isOpen(row) ? 'closed' : row.routedAt ? 'already-routed' : !route ? 'stays-with-coach' : consent.granted ? null : 'consent-needed'
      return { caseId: row.id, category: row.category, route, consent: { granted: consent.granted, recordedAt: consent.recordedAt, source: consent.source }, held, handoff: held ? null : { event: ROUTED_EVENT, caseId: row.id, to: route.to, workUnit: route.workUnit } }
    },
    /** Counts only: how many open cases can go on, how many wait for a consent, and where the routable ones go. */
    routing: (added = []) => {
      const open = supportCases.filter(isOpen)
      const answers = open.map((row) => service.routeFor(row.id, added))
      const byModule = {}
      for (const answer of answers.filter((item) => !item.held)) byModule[answer.route.to] = (byModule[answer.route.to] || 0) + 1
      return {
        open: open.length,
        readyToRoute: maskSmall(answers.filter((item) => !item.held).length),
        awaitingConsent: maskSmall(answers.filter((item) => item.held === 'consent-needed').length),
        staysWithCoach: maskSmall(answers.filter((item) => item.held === 'stays-with-coach').length),
        byModule: Object.fromEntries(Object.entries(byModule).map(([key, count]) => [key, maskSmall(count)])),
      }
    },
    openSlots: () => supportSlots.filter((slot) => !slot.studentId).length,
    nextSlot: () => supportSlots.filter((slot) => !slot.studentId).map((slot) => slot.startsAt).sort()[0] || null,
    /** Counts only. Small groups are shown as a floor; no case, student or coach is named. */
    caseload: (rule = DEFAULT_SUPPORT_RULE) => {
      const open = supportCases.filter(isOpen)
      const byCategory = {}
      for (const row of open) byCategory[row.category] = (byCategory[row.category] || 0) + 1
      return {
        open: open.length,
        byCategory: Object.fromEntries(Object.entries(byCategory).map(([key, count]) => [key, maskSmall(count)])),
        waitingTooLong: maskSmall(open.filter((row) => ageDays(row) > rule.staleAfterDays).length),
        consentNeeded: maskSmall(open.filter((row) => !row.consentToShare).length),
        staleAfterDays: rule.staleAfterDays,
      }
    },
    /** Exact count, for the pilot's own tests; the card and the platform use caseload. */
    staleCount: (rule = DEFAULT_SUPPORT_RULE) => supportCases.filter((row) => isOpen(row) && ageDays(row) > rule.staleAfterDays).length,
  })
  return service
}

/** A student reads only their own cases; staff need a stated reason, enforced by the platform. */
export const createSupportReadHandlers = (service = createSupportService()) => Object.freeze({
  /** Counts of open cases by where they go and what holds them; no case, student or coach is named. */
  'highered.support.case-routing': { roles: ['support-coach'], run: () => ({ routing: service.routing() }) },
  'highered.support.case-status': ({ subject }) => {
    const cases = service.casesFor(subject)
    return cases.length
      ? { found: true, cases, sharing: service.sharing(subject) }
      : { found: false, message: 'There is no support case on file for this person.' }
  },
})
