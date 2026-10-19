import { createPeopleService } from './index.js'

/**
 * Role pairs one person should not hold together. They were prose in the portal
 * data; here they are data an access owner can read and extend. The first three
 * are the floor: a change may add pairs but not remove these.
 */
export const DEFAULT_SEPARATION_RULES = Object.freeze([
  Object.freeze(['aid-officer', 'bursar']),
  Object.freeze(['registrar', 'admissions-reader']),
  Object.freeze(['compliance-officer', 'it-administrator']),
])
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

export const createPeopleDirectory = (service = createPeopleService()) => {
  const { roleAssignments, staff } = service.tables
  const nameOf = (member) => `${member.name.first} ${member.name.last}`
  const rolesOf = (staffId) => roleAssignments.filter((item) => item.staffId === staffId).map((item) => item.role)
  return Object.freeze({
    knownRoles: () => [...new Set(roleAssignments.map((item) => item.role))].sort(),
    rolesOf,
    isStaff: (staffId) => staff.some((member) => member.id === staffId),
    /** The role a grant would collide with, or null. */
    collision: (staffId, role, rules = DEFAULT_SEPARATION_RULES) => {
      const held = rolesOf(staffId)
      const other = rules.map((pair) => (pair[0] === role ? pair[1] : pair[1] === role ? pair[0] : null)).find((partner) => partner && held.includes(partner))
      return other || null
    },
    /** Staff who hold two roles the rules keep apart; ids go to the access owner only. */
    conflicts: (rules = DEFAULT_SEPARATION_RULES) => staff
      .filter((member) => rules.some((pair) => pair.every((role) => rolesOf(member.id).includes(role))))
      .map((member) => member.id),
    /** Who holds a role, for the staff directory. No email or contact detail beyond name and scope. */
    directory: ({ role } = {}) => roleAssignments
      .filter((item) => item.status === 'active' && (!role || item.role === role))
      .map((item) => ({ role: item.role, scope: item.scope, name: nameOf(staff.find((member) => member.id === item.staffId)) })),
    /** Counts for the access owner. */
    reviewSummary: (rules = DEFAULT_SEPARATION_RULES) => ({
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

/** The directory is for staff; students do not reach this workspace. */
export const createPeopleReadHandlers = (directory = createPeopleDirectory()) => Object.freeze({
  'highered.people.directory': {
    roles: ['institution-admin', 'department-admin'],
    run: ({ query }) => ({ entries: directory.directory({ role: typeof query?.role === 'string' ? query.role.slice(0, 60) : undefined }).slice(0, 50) }),
  },
})
