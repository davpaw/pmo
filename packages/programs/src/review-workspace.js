import { approvalForRevision, DEFAULT_REVIEW_RULES, REVIEW_ROLES } from './review.js'

/**
 * Curriculum review on the shared review workspace (4.8.7). A docket is one curriculum meeting; a case is one requirement
 * change or one new class submission; the committee is the panel. The existing rule is kept, not copied: a change that newly
 * requires a course for at least the dean's setting goes to the dean, decided by approvalForRevision, so the committee
 * cannot widen its own reach. The workspace keeps blind scoring, the preparer's exclusion, the quorum and the reason.
 *
 * An approved class submission does not touch the catalog here. classSubmissionHandoff returns proposals for the catalog and
 * scheduler work units, which those workspaces apply through their own approval. A subject is an id and a type, never a name.
 */
export const CURRICULUM_OUTCOMES = Object.freeze(['approve', 'decline', 'request-changes'])
export const CATALOG_HANDOFF_UNIT = 'highered.catalog.release-publication'
export const SCHEDULER_HANDOFF_UNIT = 'highered.schedule-optimizer.planning-input'
export const SUBJECT_TYPES = Object.freeze({ revision: 'curriculum-change', submission: 'class-submission' })

export const curriculumRubric = () => ({
  id: 'curriculum-change-rubric', version: 1,
  criteria: [
    { id: 'rationale', label: 'Academic rationale', weight: 2, scale: { min: 1, max: 5 } },
    { id: 'impact', label: 'Impact on students', weight: 2, scale: { min: 1, max: 5 } },
    { id: 'resources', label: 'Staffing and resources', weight: 1, scale: { min: 1, max: 5 } },
  ],
})

const text = (value) => typeof value === 'string' && value.trim().length > 0
const without = (members, personId) => members.filter((member) => member.personId !== personId)

/** The committee panel: one chair and the members. A person listed twice is kept once, as chair if they are the chair. */
export const committeePanel = ({ chairId, memberIds = [], advisoryIds = [], quorum = { kind: 'majority' } } = {}) => ({
  members: [
    { personId: chairId, role: 'chair' },
    ...[...new Set(memberIds)].filter((id) => id !== chairId).map((personId) => ({ personId, role: 'member' })),
    ...[...new Set(advisoryIds)].filter((id) => id !== chairId && !memberIds.includes(id)).map((personId) => ({ personId, role: 'advisory' })),
  ],
  quorum,
})

/** The dean decides alone: a panel of one chair and a quorum of one. */
export const deanPanel = (deanId) => ({ members: [{ personId: deanId, role: 'chair' }], quorum: { kind: 'count', n: 1 } })

/**
 * Opens one docket for a meeting and a case per item. Items are { kind: 'revision' | 'submission', id, preparedBy }; a revision's
 * reach comes from the programs service (counts only), and the dean's setting from `rules`. The preparer leaves the panel of
 * their own case. Nothing throws: a refusal is listed so the caller can see which items did not enter the workspace.
 */
export const openCurriculumMeeting = (workspace, { service, meetingId, title, term, committee, deanId, items = [], rules = DEFAULT_REVIEW_RULES, actorId } = {}) => {
  const docketId = `curriculum-${meetingId}`
  const made = workspace.openDocket({ id: docketId, title, scope: text(term) ? { term } : {}, rubric: curriculumRubric(), panel: committee, outcomes: [...CURRICULUM_OUTCOMES], actorId })
  if (!made.ok) return { ok: false, docketId, cases: [], refused: [{ docketId, code: made.code }] }
  const cases = [], refused = []
  for (const item of items) {
    const isRevision = item.kind === 'revision'
    const approval = isRevision ? approvalForRevision(rules, service?.impact(item.id)?.newlyRequired ?? 0) : { approverRole: REVIEW_ROLES.committee, escalated: false }
    const base = approval.escalated ? deanPanel(deanId).members : committee.members
    const members = text(item.preparedBy) ? without(base, item.preparedBy) : base
    const override = approval.escalated || members.length !== committee.members.length
      ? { members: members.length > 0 && !members.some((member) => member.role === 'chair') ? members.map((member, index) => (index === 0 ? { ...member, role: 'chair' } : member)) : members, quorum: approval.escalated ? deanPanel(deanId).quorum : committee.quorum }
      : null
    const added = workspace.addCase({ docketId, subject: { type: isRevision ? SUBJECT_TYPES.revision : SUBJECT_TYPES.submission, ref: item.id, preparedBy: text(item.preparedBy) ? item.preparedBy : 'unassigned' }, ...(override ? { panelOverride: override } : {}), actorId })
    if (added.ok) cases.push({ caseId: added.caseId, itemId: item.id, reviewer: approval.approverRole })
    else refused.push({ itemId: item.id, code: added.code })
  }
  return { ok: refused.length === 0, docketId, cases, refused }
}

/** For a decided requirement change, only its id and outcome cross; the reason, votes and scores stay in the workspace ledger. */
export const revisionOutcome = (caseRecord) => (caseRecord?.subject?.type === SUBJECT_TYPES.revision && caseRecord.decision && CURRICULUM_OUTCOMES.includes(caseRecord.decision.outcome)
  ? { revisionId: caseRecord.subject.ref, outcome: caseRecord.decision.outcome }
  : null)

/** The proposals an approved class submission starts, for the catalog and scheduler work units. Anything else starts nothing. */
export const classSubmissionHandoff = (caseRecord, { submission = {} } = {}) => {
  if (caseRecord?.subject?.type !== SUBJECT_TYPES.submission || caseRecord.decision?.outcome !== 'approve' || submission.id !== caseRecord.subject.ref) return []
  const payload = { submissionId: submission.id, ...(text(submission.courseId) ? { courseId: submission.courseId } : {}), ...(text(submission.title) ? { title: submission.title } : {}) }
  return [{ unitId: CATALOG_HANDOFF_UNIT, payload: { ...payload } }, { unitId: SCHEDULER_HANDOFF_UNIT, payload: { ...payload } }]
}
