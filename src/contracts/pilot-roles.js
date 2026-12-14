/**
 * Which platform role each pilot role stands for. The pilots name a person by the job they do; the platform
 * names a role by what it may reach. This is the one place the two meet: the pilot kernel reads it to know which
 * platform decisions belong to a pilot role, and the platform server reads it to know which roles a pilot role's
 * actor carries. Neither side keeps its own copy.
 *
 * Only roles that have a platform counterpart are listed. A pilot role with no entry has no platform decisions yet,
 * and `platformRolesOf` says so with an empty list instead of guessing that the names match.
 *
 * Operations and access administration map to their own canonical identities. Institution-wide
 * administration is a separately assigned identity; no display alias grants its privileges.
 */
export const PILOT_PLATFORM_ROLES = Object.freeze({
  'aid-reviewer': Object.freeze(['financial_aid_reviewer']),
  'support-coach': Object.freeze(['support-coach']),
  'id-office': Object.freeze(['id-office']),
  admin: Object.freeze(['operations-manager']),
  'access-admin': Object.freeze(['access-admin']),
  'housing-coordinator': Object.freeze(['housing-coordinator']),
  'dining-manager': Object.freeze(['dining-manager']),
  'parking-manager': Object.freeze(['parking-manager']),
  'safety-responder': Object.freeze(['safety-responder']),
  'events-moderator': Object.freeze(['events-moderator']),
  'student-affairs': Object.freeze(['student-affairs']),
  educator: Object.freeze(['educator']),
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

/**
 * Vocabulary decision 5.2.28. These are descriptive identities, not grants.
 * Source is mandatory: an experience may present several permission roles;
 * a persona may illustrate a role without holding an authenticated role.
 * Runtime authentication continues to use PILOT_PLATFORM_ROLES and auth.js.
 */
export const ROLE_VOCABULARY_VERSION = '2026-12-04.roles.v1'

const definition = (id, purpose, kind = 'person') => Object.freeze({ id, purpose, kind })
export const CANONICAL_ROLE_DEFINITIONS = Object.freeze([
  definition('guest', 'Unauthenticated public visitor; no authenticated student or staff authority.'),
  definition('prospect', 'Prospective learner before an application; distinct from an applicant.'),
  definition('applicant', 'Applicant, including an admitted applicant before matriculation.'),
  definition('student', 'Matriculated learner; study load is a status, not a separate permission role.'),
  definition('educator', 'Faculty or instructor; distinct from an advisor and general staff.'),
  definition('staff', 'General staff; employment alone does not imply a specialist office role.'),
  definition('advisor', 'Academic advisor.'),
  definition('registrar', 'Registrar; policy review requires a separate assignment.'),
  definition('policy-author', 'Authors policy proposals; cannot approve their own change.'),
  definition('policy-reviewer', 'Independently reviews policy changes; distinct from registrar authority.'),
  definition('auditor', 'Reads audit evidence; distinct from managing compliance work.'),
  definition('compliance-officer', 'Owns compliance work; does not inherit auditor authority.'),
  definition('operations-manager', 'Operations function; not an alias granting institution-wide administration.'),
  definition('access-admin', 'Access administration identity; institution policy grants its tasks under 7.4.8.'),
  definition('institution-admin', 'Institution-wide administrative permission; distinct from an operations or access job.'),
  definition('executive', 'Institution leadership.'),
  definition('provost', 'Chief academic officer, an executive role: academic programs and standing; reaches no finance workspace and sees a financial figure only when Finance shares it.'),
  definition('cfo', 'Chief financial officer, an executive role: finance, aid and accounts; reaches no academic judgment (curriculum, program review, individual progress).'),
  definition('admissions-reader', 'Reviews applications; distinct from director authority.'),
  definition('admissions-director', 'Directs admissions with additional enrollment/report access.'),
  definition('financial_aid_reviewer', 'Financial aid review; retain the deployed identifier and its underscore spelling.'),
  definition('aid-director', 'Financial aid director; separate approval responsibility.'),
  definition('student-accounts', 'Student accounts office.'),
  definition('recruiter', 'Recruiting work.'),
  definition('enrollment-manager', 'Enrollment management.'),
  definition('talent-lead', 'Talent acquisition lead.'),
  definition('curriculum-lead', 'Authors curriculum revisions.'),
  definition('curriculum-committee', 'Reviews curriculum revisions.'),
  definition('dean', 'School or college dean.'),
  definition('catalog-manager', 'Course catalog management.'),
  definition('scheduler', 'Schedule planning.'),
  definition('support-coach', 'Assigned student support.'),
  definition('health-staff', 'Authorized health staff; not general staff.'),
  definition('id-office', 'Student identity credential office.'),
  definition('department-admin', 'Department administration.'),
  definition('housing-coordinator', 'Housing office function described as housing-staff in designs.'),
  definition('dining-manager', 'Dining office function described as dining-staff in designs.'),
  definition('parking-manager', 'Parking office function described as parking-office in designs.'),
  definition('safety-responder', 'Safety response; distinct from safety-lead approval responsibility.'),
  definition('safety-lead', 'Safety leadership and review responsibility.'),
  definition('events-moderator', 'Campus event moderation.'),
  definition('student-affairs', 'Student affairs office.'),
  definition('institutional-research', 'Institutional research analysis.'),
  definition('data-steward', 'Data stewardship and governed data publication.'),
  definition('proxy', 'Delegated person with explicit consent-bound access; not a student alias.'),
  definition('service', 'Non-person domain service; never a demo human persona.', 'service'),
])

const mapping = (canonicalRoles, relation, reason, context) => Object.freeze({ canonicalRoles: Object.freeze(canonicalRoles), relation, reason, ...(context ? { context: Object.freeze({ ...context }) } : {}) })
const identity = (id) => mapping([id], 'identity', 'Retained as a distinct canonical role with the purpose recorded in CANONICAL_ROLE_DEFINITIONS.')
const identities = (ids) => Object.fromEntries(ids.map((id) => [id, identity(id)]))

/** Active design identities plus source-qualified legacy aliases; descriptive metadata grants no authority. */
const design = Object.freeze({
  ...identities(['admissions-director', 'admissions-reader', 'advisor', 'aid-director', 'applicant', 'catalog-manager',
    'compliance-officer', 'curriculum-committee', 'curriculum-lead', 'data-steward', 'dean', 'department-admin',
    'enrollment-manager', 'executive', 'financial_aid_reviewer', 'health-staff', 'id-office', 'institution-admin',
    'institutional-research', 'operations-manager', 'recruiter', 'registrar', 'scheduler', 'student', 'student-accounts',
    'student-affairs', 'support-coach', 'talent-lead', 'housing-coordinator', 'dining-manager', 'parking-manager',
    'safety-responder', 'events-moderator', 'staff']),
  employee: mapping(['staff'], 'alias', 'The people journey describes general employment; no specialist office authority follows.'),
  'admitted-student': mapping(['applicant'], 'alias', 'Admitted is applicant lifecycle status before matriculation; retain that status when normalizing the name.', { lifecycleStatus: 'admitted' }),
  'housing-staff': mapping(['housing-coordinator'], 'alias', 'The existing housing design names the housing office function, not a new permission tier.'),
  'dining-staff': mapping(['dining-manager'], 'alias', 'The existing dining design names the dining office function.'),
  'parking-office': mapping(['parking-manager'], 'alias', 'The existing parking design names the parking office function.'),
  'safety-officer': mapping(['safety-responder'], 'alias', 'The existing safety design describes the responder; safety-lead remains distinct.'),
})

/** Pilot keys identify experiences. Multiple targets describe supported jobs, never an actor's role union. */
const pilot = Object.freeze({
  ...identities(['student', 'advisor', 'auditor', 'executive', 'applicant', 'recruiter', 'enrollment-manager', 'talent-lead',
    'curriculum-lead', 'curriculum-committee', 'dean', 'catalog-manager', 'scheduler', 'aid-director', 'student-accounts',
    'support-coach', 'id-office', 'department-admin', 'access-admin', 'housing-coordinator', 'dining-manager', 'parking-manager',
    'safety-responder', 'events-moderator', 'student-affairs', 'institutional-research', 'data-steward', 'educator']),
  policy: mapping(['policy-author'], 'experience', 'Policy author experience; reviewer authority is separately assigned.'),
  registrar: mapping(['registrar', 'policy-reviewer'], 'experience', 'The fixture combines two jobs; registrar alone never implies policy-reviewer.'),
  admin: mapping(['operations-manager'], 'experience', 'Operations experience; its current institution-admin runtime mapping is separately governed by 7.4.7.'),
  admissions: mapping(['admissions-reader', 'admissions-director'], 'experience', 'One UI supports two distinct permission roles; actual authority comes from the authenticated assignment.'),
  aid: mapping(['financial_aid_reviewer'], 'experience', 'Financial aid workspace experience using the existing aid-review permission identity.'),
  'aid-reviewer': mapping(['financial_aid_reviewer'], 'experience', 'Eligibility/review experience using the same canonical aid-review permission identity.'),
})

const platform = Object.freeze(identities(['student', 'proxy', 'advisor', 'registrar', 'financial_aid_reviewer', 'student-accounts',
  'aid-director', 'support-coach', 'id-office', 'department-admin', 'safety-lead', 'staff', 'admissions-reader', 'admissions-director',
  'recruiter', 'talent-lead', 'enrollment-manager', 'curriculum-lead', 'curriculum-committee', 'dean', 'catalog-manager', 'scheduler',
  'health-staff', 'housing-coordinator', 'dining-manager', 'parking-manager', 'safety-responder', 'events-moderator', 'student-affairs',
  'institutional-research', 'data-steward', 'educator', 'executive', 'provost', 'cfo', 'institution-admin', 'service', 'auditor', 'policy-author', 'policy-reviewer']))

/** Persona identities are retained; these descriptive mappings grant no runtime roles. */
const demo = Object.freeze({
  guest: mapping(['guest'], 'persona', 'Public visitor, not an authenticated prospect; atlas prospect grouping is display-only.'),
  recruit: mapping(['prospect'], 'persona', 'Pre-application prospective learner; does not become an applicant by viewing admissions.'),
  enrollee: mapping(['applicant'], 'persona', 'Admitted applicant before matriculation; preserve admission status.'),
  'student-full': mapping(['student'], 'persona', 'Full-time is study-load status, not an additional permission role.'),
  'student-part': mapping(['student'], 'persona', 'Part-time is study-load status, not an additional permission role.'),
  staff: mapping(['staff'], 'persona', 'General employment never grants a specialist role.'),
  educator: mapping(['educator'], 'persona', 'Faculty/instructor identity does not imply advisor permission.'),
  'institution-admin': mapping(['institution-admin'], 'persona', 'Administrative persona; does not imply the Operations job.'),
})

export const ROLE_SOURCE_MAPPINGS = Object.freeze({ design, pilot, platform, demo })

/** Descriptive lookup only. Unknown sources/names fail closed; returned lists are detached. */
export const canonicalRoleIdsFor = (source, name) => {
  if (!Object.hasOwn(ROLE_SOURCE_MAPPINGS, source)) return []
  const table = ROLE_SOURCE_MAPPINGS[source]
  return Object.hasOwn(table, name) ? [...table[name].canonicalRoles] : []
}
