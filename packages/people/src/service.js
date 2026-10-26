import { createPeopleService } from './index.js'
import { PROTECTED_DUTY_PAIRS, resolveDutyMatrix } from '../../../src/contracts/services-policies.js'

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

export const createPeopleDirectory = (service = createPeopleService(), { dutyMatrix = service.dutyMatrix || DEFAULT_SEPARATION_RULES } = {}) => {
  const institutionRules = resolveDutyMatrix(dutyMatrix)
  const { roleAssignments, staff } = service.tables
  const nameOf = (member) => `${member.name.first} ${member.name.last}`
  const rolesOf = (staffId) => roleAssignments.filter((item) => item.staffId === staffId).map((item) => item.role)
  return Object.freeze({
    dutyMatrix: institutionRules,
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
      .filter((item) => item.status === 'active' && (!role || item.role === role))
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
  'highered.people.profile': ({ actor, subject }) => {
    const profile = directory.profile(String(subject ?? ''), { own: Boolean(actor?.id) && actor.id === subject })
    return profile ? { found: true, ...profile } : { found: false, message: 'No employee profile is on file for this person.' }
  },
})
