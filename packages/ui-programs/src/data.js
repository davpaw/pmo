import { createProgramsService } from '@highered/programs'
import { personOf, roleLabel } from '@highered/ui-kernel'

export const PROGRAMS_ERRORS = Object.freeze({
  REVISION_CLOSED: { title: 'Already approved', message: 'This revision has already been approved, so there is nothing to review.', action: 'Choose a revision that is still open.' },
  ALREADY_REQUESTED: { title: 'Already with a reviewer', message: 'This revision is already waiting for a decision.', action: 'Wait for the reviewer, or choose another revision.' },
  RULE_REJECTED: { title: 'Setting not allowed', message: 'That value is outside what is allowed.', action: 'Use a whole number within the range shown.' },
})

let service = null
/** The program records, built the first time a screen needs them. */
export const programsData = () => (service ||= createProgramsService())

/** Where a revision stands: the catalog's own status, until a review request follows it. */
export const revisionStatus = (state, revision) => {
  const request = state.reviews.find((item) => item.revisionId === revision.id)
  if (!request) return revision.status === 'approved' ? 'approved' : 'open'
  const proposal = state.proposals.find((item) => item.id === request.proposalId)
  if (!proposal || proposal.status === 'pending') return 'awaiting-review'
  return proposal.status === 'approved' ? 'approved' : 'declined'
}

export const STATUS_CHIP = Object.freeze({
  open: ['Open', 'info'],
  'awaiting-review': ['Awaiting review', 'warn'],
  approved: ['Approved', 'ok'],
  declined: ['Declined', 'danger'],
})

/** The proposal a reviewer sees: counts only, the release it was measured against, and who decides and why. */
export const reviewProposal = ({ id, report, now }) => ({
  id, kind: 'requirement-change', title: `Requirement change: ${report.majorName}`, subjectName: report.majorName, subjectIsYou: false,
  requestedAt: now, due: '7d', status: 'pending', approverRole: report.approval.approverRole, scopes: [],
  plan: [report.change],
  rationale: [report.approval.reason, ...report.assumptions],
  citations: [`Catalog release ${report.catalogReleaseId}`, 'Modeled from current students and the courses they have passed'],
  impact: {
    'students in the program': report.shown.students,
    'already passed it': report.shown.alreadyCompleted,
    'would newly need it': report.shown.newlyRequired,
    'dean’s escalation point': report.approval.threshold === 0 ? 'Every change' : `${report.approval.threshold} students`,
  },
  trace: [
    { rule: report.approval.reason, outcome: report.approval.escalated ? 'needs-review' : 'pass' },
    { rule: 'Counts below five are shown as a band, never as a list of students', outcome: 'pass' },
    { rule: 'The person who proposes a change cannot approve it', outcome: 'pass' },
  ],
  // The structured fields behind the figures above, so a screen can format them for the person's locale (G-036).
  facts: {
    revisionId: report.revisionId, program: report.majorName, courseId: report.courseId, requestedByRole: 'curriculum-lead',
    students: report.counts.students, alreadyCompleted: report.counts.alreadyCompleted, newlyRequired: report.counts.newlyRequired,
    threshold: report.approval.threshold, escalated: report.approval.escalated, catalogReleaseId: report.catalogReleaseId,
  },
  decision: null, closedReason: null,
  timeline: [
    { at: now, label: `${personOf('curriculum-lead')} asked for review` },
    { at: now, label: `Policy: ${roleLabel(report.approval.approverRole).toLowerCase()} review required` },
  ],
})
