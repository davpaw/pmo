import { CROSS_SUBJECT_ROLES } from './auth.js'

/**
 * Who may reach another person's record, and in which workspaces.
 *
 * Holding a cross-student role is not, by itself, a legitimate educational interest. In a protected workspace
 * only the roles named here may see another person's records or the proposals about them; an administrator or
 * an auditor sees counts, not subjects. And a role that works from a caseload (an advisor, a coach, a clinician)
 * reaches only the students it has been assigned. Office roles (registrar, aid, accounts, housing and so on)
 * work across the student body inside their own workspace.
 *
 * Every refusal is the caller's to be told and the reviewer's to read: the platform records it.
 */
export const PROTECTED_WORKSPACES = Object.freeze({
  'student-health': Object.freeze(['health-staff']),
  support: Object.freeze(['support-coach', 'advisor']),
  records: Object.freeze(['registrar', 'advisor']),
  'student-aid': Object.freeze(['financial_aid_reviewer', 'aid-director']),
  'aid-eligibility': Object.freeze(['financial_aid_reviewer', 'aid-director']),
  dorms: Object.freeze(['housing-coordinator']),
  safety: Object.freeze(['safety-responder', 'safety-lead']),
  // Evaluations of applicants and proposals: only the roles that sit on a review panel reach them, never an administrator.
  'review-workspace': Object.freeze(['admissions-reader', 'admissions-director']),
})

/** Cross-student roles that work from an assignment: no assignment, no access. */
export const ASSIGNED_ROLES = Object.freeze(['advisor', 'support-coach', 'health-staff'])

/** Roles that may see another person's records or proposals in this workspace; `null` where it is not protected. */
export const viewersOf = (workspaceId) => (Object.hasOwn(PROTECTED_WORKSPACES, workspaceId) ? PROTECTED_WORKSPACES[workspaceId] : null)

/**
 * May a person holding these roles read another person's record in this workspace?
 * `assigned` is whether they are assigned to that person. `lookup` answers who reads a workspace; it defaults to the
 * built-in list, and the workspace registry passes one that also knows the workspaces an institution marked private.
 * @returns {{ allowed: boolean, basis?: 'office' | 'assignment', code?: 'WORKSPACE_ROLE' | 'NOT_ASSIGNED' }}
 */
export const crossSubjectAccess = ({ roles = [], workspaceId, assigned = false, lookup = viewersOf }) => {
  const viewers = lookup(workspaceId)
  const eligible = roles.filter((role) => CROSS_SUBJECT_ROLES.includes(role) && (!viewers || viewers.includes(role)))
  if (!eligible.length) return { allowed: false, code: 'WORKSPACE_ROLE' }
  if (eligible.some((role) => !ASSIGNED_ROLES.includes(role))) return { allowed: true, basis: 'office' }
  return assigned ? { allowed: true, basis: 'assignment' } : { allowed: false, code: 'NOT_ASSIGNED' }
}
