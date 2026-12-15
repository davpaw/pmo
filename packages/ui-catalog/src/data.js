import { PUBLICATION_CEILINGS, createCatalogService } from '@highered/catalog'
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

/** A person's decision on a conflict: the value approved, or the conflict sent back. Only an approved value closes a conflict for the gate; a conflict sent back stays open. */
export const conflictDecision = (state, conflictId) => (state.sourceDecisions ?? []).find((item) => item.conflictId === conflictId) ?? null
export const isConflictOpen = (state, item) => item.status === 'review-required' && conflictDecision(state, item.id)?.decision !== 'approve'

/** The conflicts still open after the manager's approved values. */
export const openConflicts = (state) => catalogData().conflicts({ status: 'review-required' }).filter((item) => isConflictOpen(state, item))

/** The publication gate for a draft, counting a conflict as closed once a person approved a value for it. The catalog service holds the rules; with no decision this is its answer unchanged. */
export const gateOf = (state, releaseId) => {
  const gate = catalogData().publicationGate(releaseId, state.publicationRules)
  if (gate.openConflicts === undefined) return gate
  const open = openConflicts(state).length
  if (open === gate.openConflicts) return gate
  const blockers = gate.blockers.filter((item) => !item.startsWith('open-conflicts'))
  if (open > gate.rules.maxOpenConflicts) blockers.push(`open-conflicts:${open}>${gate.rules.maxOpenConflicts}`)
  return { ...gate, openConflicts: open, blockers, allowed: blockers.length === 0 }
}

/** Which typed gate values are out of range: not a whole number of zero or more, or above the ceiling the platform enforces. The ceilings stay in the catalog package. */
export const rangeProblems = (values) => {
  const problems = {}
  for (const [key, ceiling] of Object.entries(PUBLICATION_CEILINGS)) {
    const text = String(values[key] ?? '').trim(), number = Number(text)
    if (text === '' || !Number.isInteger(number) || number < 0) problems[key] = 'whole'
    else if (number > ceiling) problems[key] = 'ceiling'
  }
  return problems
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
