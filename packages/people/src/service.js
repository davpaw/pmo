import { createPeopleService } from './index.js'
import { DEFAULT_REVIEW_RULE, PROTECTED_DUTY_PAIRS, REVIEW_RULE_LIMITS, resolveDutyMatrix, reviewRuleErrors } from '../../../src/contracts/services-policies.js'
export { DEFAULT_REVIEW_RULE, REVIEW_RULE_LIMITS }

/**
 * Role pairs one person should not hold together. They were prose in the portal
 * data; here they are data an access owner can read and extend. The first three
 * are the floor: a change may add pairs but not remove these.
 */
export const DEFAULT_SEPARATION_RULES = PROTECTED_DUTY_PAIRS
export const PROTECTED_SEPARATIONS = DEFAULT_SEPARATION_RULES

const sameSet = (first, second) => first.length === second.length && first.every((role) => second.includes(role))
const hasPair = (rules, pair) => rules.some((rule) => sameSet(rule, pair))

/** Rules change by adding or removing pairs of roles that exist today. */
export const applySeparationChange = (current, { add = [], remove = [] } = {}, knownRoles = []) => {
  const errors = []
  let next = current.map((pair) => [...pair])
  for (const pair of add) {
    if (!Array.isArray(pair) || pair.length !== 2 || pair[0] === pair[1]) errors.push('A rule names two different roles.')
    else if (pair.some((role) => !knownRoles.includes(role))) errors.push(`Both roles must exist: ${pair.join(' and ')}.`)
    else if (hasPair(next, pair)) errors.push(`${pair.join(' and ')} is already separated.`)
    else next.push([...pair])
  }
  for (const pair of remove) {
    if (hasPair(PROTECTED_SEPARATIONS, pair)) errors.push(`${pair.join(' and ')} is a protected separation and stays.`)
    else if (!hasPair(next, pair)) errors.push(`${pair.join(' and ')} is not a rule today.`)
    else next = next.filter((rule) => !sameSet(rule, pair))
  }
  if (!errors.length && !add.length && !remove.length) errors.push('Name a pair to add or remove.')
  return errors.length ? { ok: false, errors } : { ok: true, rules: Object.freeze(next.map((pair) => Object.freeze(pair))) }
}

export const validateReviewRule = reviewRuleErrors

export const applyReviewRuleChange = (current, patch = {}) => {
  const next = { ...current, ...Object.fromEntries(Object.entries(patch).filter(([key]) => key in current)) }
  const errors = validateReviewRule(next)
  return errors.length ? { ok: false, errors } : { ok: true, rule: Object.freeze(next) }
}

const DAY = 86400000
const day = (value) => new Date(value).toISOString().slice(0, 10)

/**
 * When each scope's access is next reviewed. A scope is reviewed `intervalDays` after its latest certification, or after
 * its oldest active grant when it has never been certified. It is overdue once the grace days have passed. An access
 * owner reads this; no person is named.
 */
export const reviewSchedule = (assignments, asOf, rule = DEFAULT_REVIEW_RULE) => {
  const now = Date.parse(asOf)
  const byScope = new Map()
  for (const item of assignments.filter((row) => row.status === 'active')) {
    const entry = byScope.get(item.scope) || { certified: 0, granted: Infinity, active: 0 }
    entry.active += 1
    entry.certified = Math.max(entry.certified, Date.parse(item.certifiedAt) || 0)
    entry.granted = Math.min(entry.granted, Date.parse(item.grantedAt) || Infinity)
    byScope.set(item.scope, entry)
  }
  return [...byScope.entries()].map(([scope, entry]) => {
    const basis = entry.certified || entry.granted
    if (!Number.isFinite(basis)) return { scope, active: entry.active, state: 'unscheduled', dueOn: null }
    const due = basis + rule.intervalDays * DAY
    const state = now > due + rule.graceDays * DAY ? 'overdue' : now >= due ? 'due' : 'current'
    return { scope, active: entry.active, lastCertifiedOn: entry.certified ? day(entry.certified) : null, dueOn: day(due), state }
  }).sort((first, second) => first.scope.localeCompare(second.scope))
}

/** Active assignments that have ended, or end within `withinDays`; ids go to the access owner only. */
export const assignmentExpiry = (assignments, asOf, withinDays = 30) => {
  const now = Date.parse(asOf)
  const live = assignments.filter((row) => row.status === 'active' && row.expiresAt)
  return {
    expired: live.filter((row) => Date.parse(row.expiresAt) <= now).map((row) => row.id),
    expiring: live.filter((row) => Date.parse(row.expiresAt) > now && Date.parse(row.expiresAt) <= now + withinDays * DAY).map((row) => row.id),
  }
}

const stampable = (value) => Number.isFinite(Date.parse(value))

/**
 * A decision on a role request, as the rows the platform's role table takes. The approver is not the person asking, and an
 * approval that would pair two separated roles is refused. Nothing is changed in place: the answer carries the new rows
 * and one change record for the audit trail.
 */
export const decideRoleRequest = (assignments, { id, decision, by, at } = {}, rules = DEFAULT_SEPARATION_RULES) => {
  const row = assignments.find((item) => item.id === id)
  const errors = []
  if (!row) errors.push('There is no such request.')
  else if (row.status !== 'pending-approval') errors.push('Only a request waiting for approval can be decided.')
  if (!['approve', 'deny'].includes(decision)) errors.push('Approve or deny.')
  if (!by) errors.push('Name who decided.')
  else if (row && by === row.staffId) errors.push('A person does not approve their own request.')
  if (!stampable(at)) errors.push('A decision has a date.')
  if (!errors.length && decision === 'approve') {
    const held = assignments.filter((item) => item.staffId === row.staffId && item.status === 'active').map((item) => item.role)
    const partner = rules.map((pair) => (pair[0] === row.role ? pair[1] : pair[1] === row.role ? pair[0] : null)).find((other) => other && held.includes(other))
    if (partner) errors.push(`${row.role} cannot be held with ${partner}.`)
  }
  if (errors.length) return { ok: false, errors }
  const status = decision === 'approve' ? 'active' : 'denied'
  const next = { ...row, status, decidedAt: at, decidedBy: by, ...(decision === 'approve' ? { grantedAt: at } : {}) }
  return {
    ok: true,
    assignments: Object.freeze(assignments.map((item) => (item.id === id ? Object.freeze(next) : item))),
    change: Object.freeze({ assignmentId: id, staffId: row.staffId, role: row.role, scope: row.scope, from: row.status, to: status, by, at }),
  }
}

/**
 * A department head's certification of one scope. Every active assignment in the scope is kept or revoked, once; nobody
 * certifies their own access. Kept rows are stamped with the certification date, which is what the schedule counts from.
 */
export const certifyReview = (assignments, { scope, keep = [], revoke = [], by, at } = {}) => {
  const active = assignments.filter((item) => item.scope === scope && item.status === 'active')
  const errors = []
  if (!active.length) errors.push('Nothing is active in this scope.')
  const named = [...keep, ...revoke]
  if (new Set(named).size !== named.length) errors.push('Each assignment is kept or revoked, not both.')
  if (active.some((item) => !named.includes(item.id)) || named.some((id) => !active.some((item) => item.id === id))) errors.push('Decide every active assignment in the scope, and only those.')
  if (!by) errors.push('Name who certified.')
  else if (active.some((item) => item.staffId === by)) errors.push('A person does not certify their own access.')
  if (!stampable(at)) errors.push('A certification has a date.')
  if (errors.length) return { ok: false, errors }
  const changes = active.map((item) => Object.freeze({ assignmentId: item.id, staffId: item.staffId, role: item.role, scope, from: 'active', to: keep.includes(item.id) ? 'active' : 'revoked', by, at }))
  const next = assignments.map((item) => {
    if (!active.includes(item)) return item
    return Object.freeze(keep.includes(item.id) ? { ...item, certifiedAt: at, certifiedBy: by } : { ...item, status: 'revoked', revokedAt: at, revokedBy: by })
  })
  return { ok: true, assignments: Object.freeze(next), changes: Object.freeze(changes) }
}

export const createPeopleDirectory = (service = createPeopleService(), { dutyMatrix = service.dutyMatrix || DEFAULT_SEPARATION_RULES, reviewRule = DEFAULT_REVIEW_RULE } = {}) => {
  const institutionRules = resolveDutyMatrix(dutyMatrix)
  const { roleAssignments, staff } = service.tables
  const nameOf = (member) => `${member.name.first} ${member.name.last}`
  const rolesOf = (staffId) => roleAssignments.filter((item) => item.staffId === staffId).map((item) => item.role)
  return Object.freeze({
    dutyMatrix: institutionRules,
    reviewRule,
    asOf: service.asOf,
    knownRoles: () => [...new Set(roleAssignments.map((item) => item.role))].sort(),
    rolesOf,
    isStaff: (staffId) => staff.some((member) => member.id === staffId),
    /** The role a grant would collide with, or null. */
    collision: (staffId, role, rules = institutionRules) => {
      const held = rolesOf(staffId)
      const other = rules.map((pair) => (pair[0] === role ? pair[1] : pair[1] === role ? pair[0] : null)).find((partner) => partner && held.includes(partner))
      return other || null
    },
    /** Staff who hold two roles the rules keep apart; ids go to the access owner only. */
    conflicts: (rules = institutionRules) => staff
      .filter((member) => rules.some((pair) => pair.every((role) => rolesOf(member.id).includes(role))))
      .map((member) => member.id),
    /** Who holds a role, for the staff directory. No email or contact detail beyond name and scope. */
    directory: ({ role } = {}) => roleAssignments
      .filter((item) => item.status === 'active' && (!item.expiresAt || Date.parse(item.expiresAt) > Date.parse(service.asOf)) && (!role || item.role === role))
      .map((item) => ({ role: item.role, scope: item.scope, name: nameOf(staff.find((member) => member.id === item.staffId)) })),
    /**
     * One person's own profile: name, school, primary role and the roles they hold with their scope and state. The
     * email is for the person themselves; anyone else (an authorized reader) gets the profile without it.
     */
    profile: (staffId, { own = false } = {}) => {
      const member = staff.find((item) => item.id === staffId)
      if (!member) return null
      const assignments = roleAssignments.filter((item) => item.staffId === staffId)
        .map((item) => ({ role: item.role, scope: item.scope, status: item.status, grantedAt: item.grantedAt, expiresAt: item.expiresAt }))
      return {
        id: member.id, name: nameOf(member), role: member.role, school: member.school,
        ...(own ? { email: member.email } : {}),
        assignments, pendingApproval: assignments.filter((item) => item.status === 'pending-approval').length,
      }
    },
    /** Counts for the access owner. */
    reviewSummary: (rules = institutionRules) => ({
      assignments: roleAssignments.length,
      pendingApproval: roleAssignments.filter((item) => item.status === 'pending-approval').length,
      separationConflicts: staff.filter((member) => rules.some((pair) => pair.every((role) => rolesOf(member.id).includes(role)))).length,
    }),
    /** When each scope is next reviewed, and which assignments have ended or are about to. */
    schedule: (asOf = service.asOf, rule = reviewRule) => reviewSchedule(roleAssignments, asOf, rule),
    expiry: (asOf = service.asOf, withinDays) => assignmentExpiry(roleAssignments, asOf, withinDays),
    /** What a department head certifies: the roles held within one scope. */
    reviewQueue: (scope) => roleAssignments
      .filter((item) => item.scope === scope && item.status === 'active')
      .map((item) => ({ id: item.id, role: item.role, scope: item.scope, name: nameOf(staff.find((member) => member.id === item.staffId)) })),
  })
}

/**
 * The directory is for staff; students do not reach this workspace. A profile is read about the person the request is
 * for: their own, or one the platform has authorized the caller to read. It never changes anything.
 */
export const createPeopleReadHandlers = (directory = createPeopleDirectory()) => Object.freeze({
  'highered.people.directory': {
    roles: ['institution-admin', 'department-admin'],
    run: ({ query }) => ({ entries: directory.directory({ role: typeof query?.role === 'string' ? query.role.slice(0, 60) : undefined }).slice(0, 50) }),
  },
  /** When each scope is reviewed next, and how many assignments have ended or are about to. Counts and scopes; no person is named. */
  'highered.people.review-schedule': {
    roles: ['institution-admin', 'department-admin'],
    run: () => {
      const expiry = directory.expiry()
      return { rule: { ...directory.reviewRule }, asOf: directory.asOf, schedule: directory.schedule(), expired: expiry.expired.length, expiring: expiry.expiring.length }
    },
  },
  'highered.people.profile': ({ actor, subject }) => {
    const profile = directory.profile(String(subject ?? ''), { own: Boolean(actor?.id) && actor.id === subject })
    return profile ? { found: true, ...profile } : { found: false, message: 'No employee profile is on file for this person.' }
  },
})
