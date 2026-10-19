import { createSupportService } from '@highered/student-support'
import { createStudentIdService } from '@highered/student-id'
import { createPeopleDirectory } from '@highered/people'
import { personOf } from '@highered/pilot-kernel'

export const SUPPORT_ERRORS = Object.freeze({
  SUPPORT_RULE_REJECTED: { title: 'Setting not allowed', message: 'That value is outside what is allowed.', action: 'Use a value within the range shown.' },
})

export const ID_ERRORS = Object.freeze({
  ISSUE_RULE_REJECTED: { title: 'Setting not allowed', message: 'That choice is outside what is allowed.', action: 'Name at least one access system.' },
})

export const ACCESS_ERRORS = Object.freeze({
  ACCESS_REQUEST_REJECTED: { title: 'Request not valid', message: 'The staff member or the role could not be matched.', action: 'Check the staff id and choose a role from the list.' },
  ROLE_HELD: { title: 'Already held', message: 'That person already holds this role.', action: 'Choose a different role.' },
  ROLE_NOT_HELD: { title: 'Not held', message: 'That person does not hold this role, so there is nothing to remove.', action: 'Choose a role they hold.' },
  ROLE_REQUESTED: { title: 'Already sent', message: 'A request for this role change is already waiting.', action: 'Wait for the decision.' },
  ROLE_CONFLICT: { title: 'Roles that must stay apart', message: 'This person holds a role the separation rules keep apart from the one asked for.', action: 'Choose a different role, or ask the access administrator whether the rule should change.' },
  SEPARATION_REJECTED: { title: 'Rule not allowed', message: 'That change to the separation rules is not allowed.', action: 'Read the message shown and try again.' },
  REVIEW_UNKNOWN: { title: 'Department not found', message: 'No active role assignments are on file for that department.', action: 'Choose a department from the list.' },
  REVIEW_REQUESTED: { title: 'Already open', message: 'A review for this department is already waiting for its administrator.', action: 'Wait for the certification.' },
})

let support = null
let ids = null
let directory = null
/** The service data, built the first time a screen needs it. */
export const supportData = () => (support ||= createSupportService())
export const idData = () => (ids ||= createStudentIdService())
export const peopleData = () => (directory ||= createPeopleDirectory())

const statusOf = (state, proposalId) => {
  const proposal = state.proposals.find((item) => item.id === proposalId)
  if (!proposal || proposal.status === 'pending') return 'awaiting'
  return proposal.status === 'approved' ? 'approved' : 'declined'
}
export const requestStatus = statusOf

export const STATUS_CHIP = Object.freeze({
  awaiting: ['Awaiting a decision', 'warn'],
  approved: ['Approved', 'ok'],
  declined: ['Declined', 'danger'],
})

/** Roles a person holds once the approved requests are counted. */
export const effectiveRoles = (state, staffId) => {
  let roles = [...peopleData().rolesOf(staffId)]
  for (const request of [...state.roleRequests].reverse()) {
    if (request.staffId !== staffId || statusOf(state, request.proposalId) !== 'approved') continue
    roles = request.action === 'grant' ? [...new Set([...roles, request.role])] : roles.filter((role) => role !== request.role)
  }
  return roles
}

/** The role a grant would collide with under the rules in force, or null. */
export const clashWith = (held, role, rules) => rules
  .map((pair) => (pair[0] === role ? pair[1] : pair[1] === role ? pair[0] : null))
  .find((partner) => partner && held.includes(partner)) || null

export const departments = () => [...new Set(peopleData().directory().map((entry) => entry.scope))].sort()

export const roleRequestProposal = ({ id, change, held, rules, now }) => ({
  id, kind: 'role-request', title: `${change.action === 'grant' ? 'Grant' : 'Remove'} the ${change.role} role`,
  subjectName: `Staff member ${change.staffId}`, subjectIsYou: false,
  requestedAt: now, due: '5d', status: 'pending', approverRole: 'access-admin', scopes: [],
  plan: [change.action === 'grant'
    ? `Give staff member ${change.staffId} the ${change.role} role. Nothing changes until it is approved.`
    : `Take the ${change.role} role from staff member ${change.staffId}. Nothing changes until it is approved.`],
  rationale: ['The department that asked cannot approve its own request.', 'The separation check is applied when the request is made, under the rules in force then.'],
  citations: ['Separation-of-duties rules', 'Role assignment standard'],
  impact: { 'roles held now': held.length, 'separation rules checked': rules.length, 'conflict found': 'none', basis: 'observed' },
  trace: [
    { rule: 'The role exists and the person is on staff', outcome: 'pass' },
    { rule: 'The person holds no role the rules keep apart from this one', outcome: 'pass' },
    { rule: 'The department that asks cannot approve', outcome: 'pass' },
  ],
  decision: null, closedReason: null,
  timeline: [{ at: now, label: `${personOf('department-admin')} asked for approval` }, { at: now, label: 'Policy: institution access administrator approval required' }],
})

export const reviewProposal = ({ id, scope, queue, now }) => ({
  id, kind: 'access-review', title: `Certify access in ${scope}`,
  subjectName: `${scope} access review`, subjectIsYou: false,
  requestedAt: now, due: '14d', status: 'pending', approverRole: 'department-admin', scopes: [],
  plan: [`Certify that the ${queue.length} active role assignments in ${scope} are still needed. Anything not certified is raised for removal.`],
  rationale: ['The people who know who still needs a role certify it.', 'The access administrator opens the review and cannot certify it.'],
  citations: ['Access review standard', 'Least privilege policy'],
  impact: { 'assignments to certify': queue.length, 'roles involved': new Set(queue.map((item) => item.role)).size, basis: 'observed' },
  trace: [
    { rule: 'The department has active role assignments', outcome: 'pass' },
    { rule: 'The administrator who opens a review cannot certify it', outcome: 'pass' },
  ],
  decision: null, closedReason: null,
  timeline: [{ at: now, label: `${personOf('access-admin')} opened the review` }, { at: now, label: 'Policy: department administrator certification required' }],
})
