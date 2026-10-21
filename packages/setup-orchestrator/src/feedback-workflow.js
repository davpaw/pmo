/**
 * The workflow a Jira admin builds on the feedback project (HEDFB) so the gateway and `pmo changes`
 * can work. It repeats packages/pmo/data/jira.json, which stays the specification; a test compares them.
 * The PMO moves an issue only by Hand off, and In Delivery never returns to Approved for Build.
 */
export const FEEDBACK_WORKFLOW_PROMPT_ID = 'feedback_jira_workflow_confirmed'

export const FEEDBACK_WORKFLOW = Object.freeze({
  initialStatus: 'New',
  statuses: Object.freeze(['New', 'Triage', 'Needs Info', 'Approved for Build', 'In Delivery', 'Done', 'Declined']),
  transitions: Object.freeze([
    { name: 'Start triage', from: ['New'], to: 'Triage', movedBy: 'product owner' },
    { name: 'Ask reviewer', from: ['Triage'], to: 'Needs Info', movedBy: 'product owner' },
    { name: 'Reviewer replied', from: ['Needs Info'], to: 'Triage', movedBy: 'product owner' },
    { name: 'Approve', from: ['Triage'], to: 'Approved for Build', movedBy: 'product owner', conditions: ['The approver is not the reporter.', 'The approval checklist is met.'] },
    { name: 'Decline', from: ['New', 'Triage', 'Needs Info', 'Approved for Build'], to: 'Declined', movedBy: 'product owner', conditions: ['A comment gives the reason.'] },
    { name: 'Hand off', from: ['Approved for Build'], to: 'In Delivery', movedBy: 'PMO automation' },
    { name: 'Withdraw approval', from: ['Approved for Build'], to: 'Triage', movedBy: 'product owner', conditions: ['Only while the issue does not carry pmo-handed-off.'] },
    { name: 'Complete', from: ['In Delivery'], to: 'Done', movedBy: 'PMO automation or product owner' },
    { name: 'Reopen', from: ['Done', 'Declined'], to: 'Triage', movedBy: 'product owner' },
  ].map((transition) => Object.freeze(transition))),
})
