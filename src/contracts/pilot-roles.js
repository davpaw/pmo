/**
 * Which platform role each pilot role stands for. The pilots name a person by the job they do; the platform
 * names a role by what it may reach. This is the one place the two meet: the pilot kernel reads it to know which
 * platform decisions belong to a pilot role, and the platform server reads it to know which roles a pilot role's
 * actor carries. Neither side keeps its own copy.
 *
 * Only roles that have a platform counterpart are listed. A pilot role with no entry has no platform decisions yet,
 * and `platformRolesOf` says so with an empty list instead of guessing that the names match.
 *
 * Two pilot roles may stand for the same platform role: `access-admin` and `admin` (operations) both act with
 * `institution-admin`. The pilot keeps them apart because they see different screens; the platform grants them
 * the same reach.
 */
export const PILOT_PLATFORM_ROLES = Object.freeze({
  'aid-reviewer': Object.freeze(['financial_aid_reviewer']),
  'support-coach': Object.freeze(['support-coach']),
  'id-office': Object.freeze(['id-office']),
  'access-admin': Object.freeze(['institution-admin']),
  'housing-coordinator': Object.freeze(['housing-coordinator']),
  'dining-manager': Object.freeze(['dining-manager']),
  'parking-manager': Object.freeze(['parking-manager']),
  'safety-responder': Object.freeze(['safety-responder']),
  'events-moderator': Object.freeze(['events-moderator']),
  'student-affairs': Object.freeze(['student-affairs']),
})

/** The platform roles a pilot role acts with; empty when the pilot role has no platform counterpart. */
export const platformRolesOf = (pilotRole) => [...(PILOT_PLATFORM_ROLES[pilotRole] || [])]

/** The pilot roles that stand for a platform role, so a platform decision can be put in the right pilot inbox. */
export const pilotRolesOf = (platformRole) => Object.keys(PILOT_PLATFORM_ROLES).filter((pilotRole) => PILOT_PLATFORM_ROLES[pilotRole].includes(platformRole))

/**
 * Problems with a map, given the pilot roles and platform roles that really exist. Empty when every entry names a
 * known pilot role and at least one known platform role, with no repeats.
 */
export const pilotRoleMapErrors = ({ pilotRoles, platformRoles, map = PILOT_PLATFORM_ROLES } = {}) => {
  const errors = []
  for (const [pilotRole, mapped] of Object.entries(map)) {
    if (!pilotRoles.includes(pilotRole)) errors.push(`${pilotRole} is not a pilot role`)
    if (!Array.isArray(mapped) || mapped.length === 0) errors.push(`${pilotRole} maps to no platform role`)
    for (const platformRole of mapped || []) if (!platformRoles.includes(platformRole)) errors.push(`${pilotRole} maps to ${platformRole}, which is not a platform role`)
    if (new Set(mapped).size !== (mapped || []).length) errors.push(`${pilotRole} lists a platform role twice`)
  }
  return errors
}
