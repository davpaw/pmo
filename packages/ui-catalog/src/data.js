import { createCatalogService } from '@highered/catalog'
import { personOf } from '@highered/ui-kernel'

export const CATALOG_ERRORS = Object.freeze({
  PUBLICATION_BLOCKED: { title: 'Not ready to publish', message: 'The publication gate is not met, so this draft cannot go to the registrar yet.', action: 'Resolve the conflicts listed, then try again.' },
  RELEASE_REQUESTED: { title: 'Already with the registrar', message: 'This release is already waiting for a decision.', action: 'Wait for the registrar.' },
  RELEASE_CLOSED: { title: 'Already published', message: 'A published release does not change. Start a new draft instead.', action: 'Choose a draft release.' },
  CATALOG_RULE_REJECTED: { title: 'Setting not allowed', message: 'That value is outside what is allowed.', action: 'Use a whole number within the range shown.' },
})

let service = null
/** The catalog records, built the first time a screen needs them. */
export const catalogData = () => (service ||= createCatalogService())

/** Where a release stands: its own status, until a publication request follows it. */
export const releaseStatus = (state, release) => {
  const request = state.requests.find((item) => item.releaseId === release.id)
  if (!request) return release.status === 'published' ? 'published' : 'draft'
  const proposal = state.proposals.find((item) => item.id === request.proposalId)
  if (!proposal || proposal.status === 'pending') return 'awaiting-registrar'
  return proposal.status === 'approved' ? 'published' : 'declined'
}

export const STATUS_CHIP = Object.freeze({
  draft: ['Draft', 'info'],
  'awaiting-registrar': ['Awaiting registrar', 'warn'],
  published: ['Published', 'ok'],
  declined: ['Declined', 'danger'],
})

/** What the registrar sees: the release, the open conflicts, the gate in force when it was sent, and who decides. */
export const publicationProposal = ({ id, release, gate, conflicts, now }) => ({
  id, kind: 'catalog-release', title: `Publish catalog release ${release.id}`, subjectName: release.source, subjectIsYou: false,
  requestedAt: now, due: '7d', status: 'pending', approverRole: 'registrar', scopes: [],
  plan: [`Publish ${release.id} (${release.courseCount} courses). A published release does not change.`],
  rationale: [`The gate allowed ${gate.rules.maxOpenConflicts} open conflicts and a drop of ${gate.rules.maxCourseDropPct}% in courses; this draft has ${gate.openConflicts} open.`],
  citations: [`Draft ${release.id}`, gate.publishedRelease ? `Published release ${gate.publishedRelease}` : 'No earlier published release'],
  impact: {
    'courses in the draft': release.courseCount,
    'open conflicts': gate.openConflicts,
    'conflicts the gate allows': gate.rules.maxOpenConflicts,
    'conflicting courses': conflicts.map((item) => item.courseId).join(', ') || 'none',
  },
  trace: [
    { rule: 'The draft has no more open conflicts than the registrar allows', outcome: gate.openConflicts <= gate.rules.maxOpenConflicts ? 'pass' : 'needs-review' },
    { rule: 'The catalog manager cannot loosen the gate that checks the draft', outcome: 'pass' },
    { rule: 'The person who proposes a release cannot approve it', outcome: 'pass' },
  ],
  decision: null, closedReason: null,
  timeline: [
    { at: now, label: `${personOf('catalog-manager')} asked for publication` },
    { at: now, label: 'Policy: registrar approval required' },
  ],
})

/** A catalog manager's request for an exception to the gate. The registrar decides; approving it records agreement, and the registrar changes the gate on the Publication gate screen. */
export const gateExceptionProposal = ({ id, release, gate, note, now }) => ({
  id, kind: 'catalog-gate-exception', title: `Gate exception for catalog release ${release.id}`, subjectName: release.source, subjectIsYou: false,
  requestedAt: now, due: '7d', status: 'pending', approverRole: 'registrar', scopes: [],
  plan: [note, 'Approving records that you agree. Only you change the gate, on the Publication gate screen.'],
  rationale: [`The gate allows ${gate.rules.maxOpenConflicts} open conflicts and a drop of ${gate.rules.maxCourseDropPct}% in courses; this draft has ${gate.openConflicts} open.`],
  citations: [`Draft ${release.id}`, gate.publishedRelease ? `Published release ${gate.publishedRelease}` : 'No earlier published release'],
  impact: { 'open conflicts': gate.openConflicts, 'conflicts the gate allows': gate.rules.maxOpenConflicts, 'course drop the gate allows': `${gate.rules.maxCourseDropPct}%` },
  trace: [
    { rule: 'The catalog manager cannot loosen the gate that checks the draft', outcome: 'pass' },
    { rule: 'The person who asks for an exception cannot grant it', outcome: 'pass' },
  ],
  decision: null, closedReason: null,
  timeline: [{ at: now, label: `${personOf('catalog-manager')} asked for a gate exception` }, { at: now, label: 'Policy: registrar decision required' }],
})
