import { credentialHash, withAuthContext } from './auth-context.js'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { CANONICAL_ROLE_DEFINITIONS, platformRolesOf } from '../../../src/contracts/pilot-roles.js'

/**
 * Who is calling, and what that role may touch.
 *
 * The caller is identified by a bearer token. Only a SHA-256 hash of each token
 * is held, so a leaked configuration or store does not leak credentials, and the
 * hash is compared in constant time against every entry. The actor (id, roles)
 * always comes from the token entry, never from the request body or headers.
 *
 * This is a stand-in for the institution's identity provider: swap
 * `authenticate` for OIDC token verification and keep the rest. Tokens issued
 * here are for development and pilots only.
 */
export const hashToken = (token) => createHash('sha256').update(String(token)).digest('hex')
const MIN_TOKEN_LENGTH = 32

export const DEFAULT_TOKEN_TTL_MS = 8 * 60 * 60 * 1000

/** Tokens expire (8 hours by default); pass `expiresAt: null` explicitly for a token that must not. */
export const issueToken = ({ id, roles = [], expiresAt, ttlMs = DEFAULT_TOKEN_TTL_MS, approvalLimit, issuedAt = new Date().toISOString() } = {}) => {
  if (!id || !roles.length) throw new TypeError('A token needs an actor id and at least one role.')
  const token = randomBytes(32).toString('base64url')
  const expiry = expiresAt === undefined ? new Date(Date.now() + ttlMs).toISOString() : expiresAt
  return {
    token,
    entry: { issuedAt, tokenHash: hashToken(token), actor: { id, kind: 'person', roles: [...roles], ...(Number.isFinite(approvalLimit) ? { approvalLimit } : {}) }, expiresAt: expiry },
  }
}

export const createTokenAuthenticator = ({ entries = [], now = () => new Date().toISOString() } = {}) => {
  const table = entries.map((entry) => ({ hash: Buffer.from(entry.tokenHash, 'hex'), entry }))
  return {
    /** @returns {{ id: string, kind: 'person', roles: string[] } | null} */
    authenticate(headers = {}) {
      const header = String(headers.authorization || '')
      const match = /^Bearer ([A-Za-z0-9_-]+)$/.exec(header)
      if (!match || match[1].length < MIN_TOKEN_LENGTH) return null
      const candidate = createHash('sha256').update(match[1]).digest()
      let found = null
      for (const item of table) {
        // every entry is compared, so timing does not reveal which token is close
        if (item.hash.length === candidate.length && timingSafeEqual(item.hash, candidate)) found = item.entry
      }
      if (!found) return null
      if (found.expiresAt && Date.parse(found.expiresAt) <= Date.parse(now())) return null
      return withAuthContext({ id: found.actor.id, kind: 'person', roles: [...found.actor.roles], ...(Number.isFinite(found.actor.approvalLimit) ? { approvalLimit: found.actor.approvalLimit } : {}) }, { key: credentialHash('bearer', match[1]), kind: 'token', issuedAt: found.issuedAt ?? null, expiresAt: found.expiresAt ?? null })
    },
  }
}

/** Platform administration is separate from reading or proposing student work. */
export const PLATFORM_ROLES = Object.freeze({
  SERVICE: 'service', // a domain service reporting events
  AUDITOR: 'auditor', // reads ledger, events, and retention reports
  ADMIN: 'institution-admin',
  POLICY_AUTHOR: 'policy-author',
  POLICY_REVIEWER: 'policy-reviewer',
  DATA_STEWARD: 'data-steward', // stages and publishes institution data loads
  PROXY: 'proxy', // a parent, guardian or sponsor a student has authorized; reads only what that authorization covers
})

/** Records a student cannot hand to a proxy by signing: each needs its own consent and its own staff. */
export const NON_PROXY_WORKSPACES = Object.freeze(['student-health', 'support', 'safety'])

const SELF_SERVICE = [
  'admissions', 'enrollment', 'registration', 'academics', 'programs', 'records', 'finances', 'student-aid', 'aid-eligibility',
  'support', 'student-health', 'dorms', 'food-plans', 'student-id', 'parking', 'safety', 'catalog', 'schedule-optimizer', 'campus-life',
]
const everything = (list, operations = ['read', 'propose']) => list.flatMap((workspace) => operations.map((operation) => `highered:workspace:${workspace}:${operation}`))

/**
 * Historical migration/reference data only. Runtime grants come from published institution access policy.
 * Least privilege by role. Staff roles reach the workspaces their job needs;
 * student-health is reachable only by the person themselves and health staff,
 * and the institution administrator does not get it by default.
 */
export const WORKSPACE_ACCESS_BY_ROLE = Object.freeze({
  student: SELF_SERVICE,
  // The workspaces a proxy can ever reach; the role gets read scopes only (see READ_ONLY_ROLES).
  proxy: SELF_SERVICE.filter((workspace) => !NON_PROXY_WORKSPACES.includes(workspace)),
  advisor: ['academics', 'registration', 'programs', 'records', 'schedule-optimizer', 'support', 'catalog', 'enrollment'],
  registrar: ['registration', 'records', 'academics', 'enrollment', 'programs', 'catalog', 'schedule-optimizer', 'admissions'],
  financial_aid_reviewer: ['student-aid', 'aid-eligibility', 'finances'],
  'student-accounts': ['finances'],
  // An instructor reaches grades of the classes they teach, never the whole student body (8.81.6 adds the subject check).
  educator: ['academics', 'records'],
  'aid-director': ['aid-eligibility', 'student-aid'],
  'support-coach': ['support'],
  'id-office': ['student-id'],
  'department-admin': ['people'],
  'safety-lead': ['safety'],
  staff: ['catalog', 'campus-life', 'support', 'operations'],
  'admissions-reader': ['admissions', 'review-workspace'],
  'admissions-director': ['admissions', 'enrollment', 'review-workspace'],
  recruiter: ['recruiting'],
  'talent-lead': ['recruiting'],
  'enrollment-manager': ['enrollment', 'recruiting'],
  'curriculum-lead': ['programs', 'catalog'],
  'curriculum-committee': ['programs', 'catalog', 'review-workspace'],
  dean: ['programs', 'academics', 'review-workspace'],
  // Sits on a policy review panel; the author of a change holds no review scope (4.8.20).
  'policy-reviewer': ['review-workspace'],
  'catalog-manager': ['catalog', 'programs'],
  scheduler: ['schedule-optimizer', 'registration', 'catalog'],
  'health-staff': ['student-health'],
  'housing-coordinator': ['dorms'],
  'dining-manager': ['food-plans'],
  'parking-manager': ['parking'],
  'safety-responder': ['safety'],
  'events-moderator': ['campus-life'],
  'student-affairs': ['campus-life', 'parking'],
  'institutional-research': ['reports'],
  'data-steward': ['reports'],
  // The executive runs the enrollment forecast and keeps two scenarios of their own (8.16.4). The access policy names the three units; nothing else in enrollment is granted.
  executive: ['reports', 'enrollment'],
  // Provost and CFO are executive roles with their own world. Neither proposes in a workspace outside review, and neither is a cross-subject role, so no individual record opens without an escalation. The Provost reads academic workspaces and no money workspace; the CFO reads money workspaces and no academic workspace. A figure from the other side arrives only through an explicit share (a follow-up, step 8.79.4). Neither reaches the reports workspace yet: its metrics are not tagged by domain, so granting it would let each see the other's numbers.
  provost: ['review-workspace'],
  cfo: [],
  'institution-admin': ['admissions', 'recruiting', 'enrollment', 'registration', 'academics', 'people', 'programs', 'records', 'finances', 'student-aid',
    'aid-eligibility', 'support', 'dorms', 'food-plans', 'student-id', 'parking', 'safety', 'operations', 'catalog', 'schedule-optimizer', 'campus-life',
    'compliance', 'reports'],
})

/** Roles allowed to act on another person's record (always logged as cross-subject access). */
export const CROSS_SUBJECT_ROLES = Object.freeze(['operations-manager','access-admin','advisor', 'registrar', 'financial_aid_reviewer', 'student-accounts', 'support-coach', 'id-office', 'health-staff', 'housing-coordinator', 'dining-manager', 'parking-manager', 'institution-admin', 'admissions-reader', 'admissions-director', 'department-admin', 'safety-responder', 'safety-lead', 'events-moderator'])

/** Roles that can read but never propose a change. */
export const READ_ONLY_ROLES = Object.freeze([PLATFORM_ROLES.PROXY])

/**
 * Workspaces a role may read and never propose in, apart from the workspaces it holds in full above. A role is listed here
 * only for a workspace it does not already hold in full, so this table can add a read and never takes a proposal away.
 * Students read the staff directory; the leaders of the units that run on the numbers view reports without being able to build,
 * export or subscribe to one.
 */
export const READ_ONLY_WORKSPACE_ACCESS_BY_ROLE = Object.freeze({
  student: ['people'],
  provost: ['programs', 'catalog', 'academics', 'enrollment'],
  cfo: ['finances', 'student-aid', 'aid-eligibility'],
  registrar: ['reports'],
  dean: ['reports'],
  'admissions-director': ['reports'],
  'enrollment-manager': ['reports'],
})

const scopesForRole = (role) => [
  ...everything(WORKSPACE_ACCESS_BY_ROLE[role] || [], READ_ONLY_ROLES.includes(role) ? ['read'] : undefined),
  ...everything(READ_ONLY_WORKSPACE_ACCESS_BY_ROLE[role] || [], ['read']),
]

export const scopesForRoles = (roles = []) => [...new Set(roles.flatMap(scopesForRole))]

export const hasRole = (actor, ...roles) => roles.some((role) => (actor?.roles || []).includes(role))

/** Every role the platform knows: those that reach workspaces and the platform's own administration roles. */
export const KNOWN_PLATFORM_ROLES = Object.freeze([...new Set([...CANONICAL_ROLE_DEFINITIONS.filter(role=>role.kind==='person'&&role.id!=='guest').map(role=>role.id), ...Object.keys(WORKSPACE_ACCESS_BY_ROLE), ...Object.values(PLATFORM_ROLES)])])

/** The roles an actor carries when it acts as a pilot role, from the one pilot-to-platform map; none for a pilot role with no counterpart. */
export const rolesForPilotRole = (pilotRole) => platformRolesOf(pilotRole)
