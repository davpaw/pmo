/**
 * Who lands where, and each persona's top three tasks.
 *
 * The task lists are the Phase 6 exit criterion in data: every task must be
 * completable from the intent bar or the inbox without opening a module
 * screen. `persona-tasks.test.js` runs each one.
 */
export const APPROVER_ACTORS = Object.freeze({
  advisor: Object.freeze({ kind: 'person', id: 'advisor-demo', role: 'advisor', roles: Object.freeze(['advisor']), name: 'Academic advisor' }),
  registrar: Object.freeze({ kind: 'person', id: 'registrar-demo', role: 'registrar', roles: Object.freeze(['registrar']), name: 'Registrar' }),
  financial_aid_reviewer: Object.freeze({ kind: 'person', id: 'aid-demo', role: 'financial_aid_reviewer', roles: Object.freeze(['financial_aid_reviewer']), name: 'Financial aid reviewer' }),
  'institution-admin': Object.freeze({ kind: 'person', id: 'admin-demo', role: 'institution-admin', roles: Object.freeze(['institution-admin']), name: 'Institution administrator' }),
})

/** Portal roles that default to the inbox rather than the module overview. */
const INBOX_LANDING_ROLES = Object.freeze(['staff', 'institution-admin', 'advisor', 'registrar', 'financial_aid_reviewer'])

export const landingViewFor = (user = {}) => ((user.roles || []).some((role) => INBOX_LANDING_ROLES.includes(role)) ? 'inbox' : 'overview')

/** The approver a portal user acts as by default; null for people who do not approve. */
export const defaultApproverFor = (user = {}) => {
  const roles = user.roles || []
  const direct = Object.keys(APPROVER_ACTORS).find((role) => roles.includes(role))
  if (direct) return APPROVER_ACTORS[direct]
  return roles.includes('staff') ? APPROVER_ACTORS.advisor : null
}

/**
 * kind: ask (intent bar) | inbox-view | approve | reject | modify | metrics (inbox)
 * `utterance` is what the person would say; `entry` is where they start.
 */
export const PERSONA_TASKS = Object.freeze({
  student: [
    { id: 'student.change-program', title: 'Switch program and graduate on time', entry: 'intent', kind: 'ask', utterance: 'Switch me to computer science and graduate by May 2029', expects: 'program-change' },
    { id: 'student.request-status', title: 'See where my request stands', entry: 'intent', kind: 'ask', utterance: 'Where is my request?', expects: 'status' },
    { id: 'student.next-step', title: 'Ask what to do next', entry: 'intent', kind: 'ask', utterance: 'What do I need to do next?', expects: 'answer' },
  ],
  advisor: [
    { id: 'advisor.review-queue', title: 'See what needs my decision', entry: 'inbox', kind: 'inbox-view' },
    { id: 'advisor.approve-plan', title: 'Approve a student plan change', entry: 'inbox', kind: 'approve', work: 'academic-plan' },
    { id: 'advisor.send-back', title: 'Decline a plan with a reason', entry: 'inbox', kind: 'reject', work: 'academic-plan' },
  ],
  registrar: [
    { id: 'registrar.capacity-review', title: 'Find who is at risk of missing graduation', entry: 'intent', kind: 'ask', utterance: 'Which students are at risk of not graduating on time?', expects: 'capacity-review' },
    { id: 'registrar.approve-sections', title: 'Approve opening sections', entry: 'inbox', kind: 'approve', work: 'planning-input' },
    { id: 'registrar.adjust-sections', title: 'Change how many sections open', entry: 'inbox', kind: 'modify', work: 'planning-input' },
  ],
  financial_aid_reviewer: [
    { id: 'aid.review-exceptions', title: 'See aid exceptions needing review', entry: 'inbox', kind: 'inbox-view' },
    { id: 'aid.approve-exception', title: 'Approve an aid exception', entry: 'inbox', kind: 'approve', work: 'exception-review' },
    { id: 'aid.decline-exception', title: 'Decline an aid exception with a reason', entry: 'inbox', kind: 'reject', work: 'exception-review' },
  ],
  'institution-admin': [
    { id: 'admin.escalations', title: 'See overdue and escalated approvals', entry: 'inbox', kind: 'inbox-view' },
    { id: 'admin.unblock', title: 'Approve an escalated request', entry: 'inbox', kind: 'approve', work: 'escalated' },
    { id: 'admin.screens-avoided', title: 'Review the screens-avoided report', entry: 'inbox', kind: 'metrics' },
  ],
})
