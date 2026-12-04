import { createPolicy } from '../../../src/contracts/policy.js'
import { createProposal } from '../../../src/contracts/proposal.js'
import { canonicalRoleIdsFor } from '../../../src/contracts/pilot-roles.js'
import { evaluatePolicies, isPolicyActive } from './evaluate.js'

/**
 * Role profiles and the portal's separation-of-duties rules as policy data.
 *
 * Both used to be constants and prose in src/portal-data.js. They now live here
 * as versioned, effective-dated data the decision point evaluates; the portal
 * shows each policy's explanation instead of keeping a second copy of the rule.
 */
const EFFECTIVE_FROM = '2026-01-01'
const REGISTRATION_OVERRIDE = 'highered.registration.override-request'
const RECORD_CORRECTION = 'highered.records.record-correction'
const ROLE_REQUEST = 'highered.people.role-request'

const profile = (role, side, label, description, color, objective) => Object.freeze({
  id: `portal.role.${role}`,
  role,
  // Vocabulary metadata only; the original persona id and access policies remain authoritative.
  canonicalRoles: Object.freeze(canonicalRoleIdsFor('demo', role)),
  side,
  version: 1,
  effectiveFrom: EFFECTIVE_FROM,
  effectiveUntil: null,
  label,
  description,
  color,
  objective,
})

/** `side` is `student` or `institution`; institution roles hold high-trust tools. */
export const ROLE_PROFILES = Object.freeze([
  profile('guest', 'student', 'Guest', 'Public visitor with limited navigation', 'slate', 'Keep an unidentified visitor to public pages only.'),
  profile('recruit', 'student', 'Recruit', 'Prospective student exploring admissions', 'cyan', 'Give a prospect admissions access without any student record.'),
  profile('enrollee', 'student', 'Enrollee', 'Pre-enrollment applicant with onboarding access', 'indigo', 'Give an admitted applicant onboarding access before matriculation.'),
  profile('student-full', 'student', 'Full-time Student', 'Academic access with full scheduling rights', 'emerald', 'Give a full-time student academic and scheduling access to their own record.'),
  profile('student-part', 'student', 'Part-time Student', 'Flexible learning access and reduced load status', 'amber', 'Give a part-time student flexible access that reflects a reduced load.'),
  profile('staff', 'institution', 'Staff', 'Institution operations and service access', 'violet', 'Limit operations and service tools to people the institution employs.'),
  profile('educator', 'institution', 'Educator', 'Faculty and instructional access', 'rose', 'Limit instructional tools to faculty and instructors.'),
  profile('institution-admin', 'institution', 'Institution Admin', 'Institution-wide system administration', 'teal', 'Limit system administration to named administrators.'),
])

export const STUDENT_SIDE_ROLES = Object.freeze(ROLE_PROFILES.filter((item) => item.side === 'student').map((item) => item.role))
export const INSTITUTION_ROLES = Object.freeze(ROLE_PROFILES.filter((item) => item.side === 'institution').map((item) => item.role))

/** Profiles in force at `now`, keyed by role, in the shape the portal shows. */
export const roleProfilesAt = (now = new Date().toISOString()) => Object.fromEntries(
  ROLE_PROFILES.filter((item) => isPolicyActive(item, now)).map((item) => [item.role, { label: item.label, description: item.description, color: item.color }]),
)

const policy = (fields) => createPolicy({ effectiveFrom: EFFECTIVE_FROM, authority: 'institution', ...fields })

export const PORTAL_ACCESS_POLICIES = Object.freeze([
  policy({
    id: 'portal.access.role-derived', title: 'Access follows the active role set', kind: 'eligibility', effect: 'deny', appliesWhen: 'conditions_unmet',
    conditions: [{ source: { path: 'access.derivedFromRoles' }, operator: 'equals', value: true }],
    objective: 'Stop anyone seeing or doing what their active roles do not allow.',
    explanation: 'User access is derived from active role set and current academic status.',
  }),
  policy({
    id: 'portal.sod.no-self-grade-edit', title: 'No editing your own grade record', kind: 'eligibility', effect: 'deny',
    appliesTo: { workUnitIds: [RECORD_CORRECTION], roles: INSTITUTION_ROLES },
    conditions: [{ source: { path: 'actor.id' }, operator: 'equals', valueFrom: { path: 'subject.id' } }],
    objective: 'Stop an employee who is also a student from changing their own grade.',
    explanation: 'A staff member with a concurrent student role cannot self-approve or edit their own grade record.',
  }),
  policy({
    id: 'portal.sod.no-self-grade-approval', title: 'No approving your own request', kind: 'separation_of_duties', effect: 'deny',
    appliesTo: { workUnitIds: [RECORD_CORRECTION, REGISTRATION_OVERRIDE] },
    conditions: [{ source: { path: 'actor.id' }, operator: 'equals', valueFrom: { path: 'subject.id' } }],
    objective: 'Stop a person approving a change that is about themselves.',
    explanation: 'A staff member with a concurrent student role cannot self-approve or edit their own grade record.',
  }),
  policy({
    id: 'portal.access.study-state-menu', title: 'Study state shapes the menu', kind: 'eligibility', effect: 'deny', appliesWhen: 'conditions_unmet',
    conditions: [{ source: { path: 'access.studyStateKnown' }, operator: 'equals', value: true }],
    objective: 'Show course, advising and support options that match the student’s load, and none when the load is unknown.',
    explanation: 'Part-time and full-time study state alters course, advising, and support menu visibility.',
  }),
  policy({
    id: 'portal.access.recalculated-on-change', title: 'Menu recalculated when roles or status change', kind: 'eligibility', effect: 'deny', appliesWhen: 'conditions_unmet',
    conditions: [{ source: { path: 'access.recalculatedAtLogin' }, operator: 'equals', value: true }],
    objective: 'Stop a stale menu outliving a role change or status transition.',
    explanation: 'Role changes and status transitions automatically recalculate the menu structure at login.',
  }),
  policy({
    id: 'portal.guardrail.high-trust-separation', title: 'High-trust tools stay apart from student actions', kind: 'eligibility', effect: 'deny',
    appliesTo: { moduleIds: ['operations', 'reports'], effects: ['propose', 'write'], roles: STUDENT_SIDE_ROLES },
    conditions: [{ source: { path: 'access.institutionRole' }, operator: 'equals', value: false }],
    objective: 'Keep operations and reporting changes away from people who hold only student-side roles.',
    explanation: 'High-trust institutional tools are separated from student-facing actions by domain guard rails.',
  }),
  policy({
    id: 'portal.sod.delegated-approval-limits', title: 'Delegated approvals respect role limits', kind: 'approval_threshold', effect: 'require_approval', approverRole: 'registrar',
    appliesTo: { workUnitIds: [REGISTRATION_OVERRIDE] },
    objective: 'Stop an advisor granting a registrar-only or safety-sensitive exception.',
    explanation: 'Delegated approvals should respect role-based limits so advisors cannot grant registrar-only or safety-sensitive exceptions',
  }),
  policy({
    id: 'portal.sod.role-conflict', title: 'Roles that must stay apart', kind: 'eligibility', effect: 'deny',
    appliesTo: { workUnitIds: [ROLE_REQUEST] },
    conditions: [{ source: { path: 'action.separationConflict' }, operator: 'equals', value: true }],
    objective: 'Stop a role request that would give one person two roles the separation rules keep apart.',
    explanation: 'People may hold multiple roles, but conflicts must be surfaced before unsafe actions are allowed',
  }),
])

/** Plain-language statements of the policies in force, one per distinct explanation. */
export const policyExplanations = (policies = PORTAL_ACCESS_POLICIES, { ids = null, now = new Date().toISOString() } = {}) => [
  ...new Set(policies
    .filter((item) => isPolicyActive(item, now) && (!ids || ids.includes(item.id)))
    .map((item) => item.explanation)),
]

/** The access facts the portal policies read, derived from a person's roles and study status. */
export const deriveAccessFacts = ({ roles = [], studyLoad = null, recalculatedAtLogin = false } = {}) => {
  const known = new Set(ROLE_PROFILES.map((item) => item.role))
  return {
    derivedFromRoles: roles.length > 0 && roles.every((role) => known.has(role)),
    studyStateKnown: typeof studyLoad === 'string' && studyLoad.trim() !== '',
    recalculatedAtLogin: recalculatedAtLogin === true,
    institutionRole: roles.some((role) => INSTITUTION_ROLES.includes(role)),
  }
}

/**
 * Ask the decision point about one portal action. `actor` and `subject` are
 * `{ id, roles }`; the subject is the person the action is about.
 */
export const evaluatePortalAction = ({
  workUnitId, payload = {}, actor, subject = actor, studyLoad = null, recalculatedAtLogin = true,
  approvals = [], policies = PORTAL_ACCESS_POLICIES, now = new Date().toISOString(),
} = {}) => evaluatePolicies({
  policies,
  proposal: createProposal({ intentId: 'portal-action', agentId: 'portal', rationale: 'Portal access check.', steps: [{ workUnitId, payload }] }),
  context: { actor, subject, approvals, access: deriveAccessFacts({ roles: actor?.roles, studyLoad, recalculatedAtLogin }) },
  now,
})
