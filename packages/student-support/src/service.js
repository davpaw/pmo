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
  const view = (row) => ({ id: row.id, category: row.category, status: row.status, owner: nameOf(row.ownerId), openedAt: row.openedAt, daysOpen: ageDays(row), consentToShare: row.consentToShare })

  return Object.freeze({
    ...base,
    casesFor: (studentId) => supportCases.filter((row) => row.studentId === studentId).map(view),
    /** Whether a case may be shared beyond its owner; a referral needs a yes on every open case. */
    sharing: (studentId) => {
      if (!known(studentId)) return null
      const open = supportCases.filter((row) => row.studentId === studentId && isOpen(row))
      return { open: open.length, mayShare: open.length > 0 && open.every((row) => row.consentToShare), consentNeeded: open.filter((row) => !row.consentToShare).length }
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
}

/** A student reads only their own cases; staff need a stated reason, enforced by the platform. */
export const createSupportReadHandlers = (service = createSupportService()) => Object.freeze({
  'highered.support.case-status': ({ subject }) => {
    const cases = service.casesFor(subject)
    return cases.length
      ? { found: true, cases, sharing: service.sharing(subject) }
      : { found: false, message: 'There is no support case on file for this person.' }
  },
})
