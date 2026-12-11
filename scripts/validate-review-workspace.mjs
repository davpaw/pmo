import {
  REVIEW_CONTRACT_VERSION, exampleCase, exampleDocket, validateCase, validateDocket,
} from '../src/contracts/review-workspace.js'

// The contract's own example must be valid, and each rule must refuse the case that breaks it.
const docket = exampleDocket()
const base = exampleCase()
const decided = {
  ...base, stage: 'decision',
  sheets: ['p-chair', 'p-one', 'p-two'].map((reviewerId) => ({ reviewerId, rubricVersion: 1, scores: { preparation: 4, fit: 4 } })),
  decision: { outcome: 'approve', reason: 'Meets the rubric', votes: [{ voterId: 'p-chair', vote: 'approve' }, { voterId: 'p-one', vote: 'approve' }] },
}
const withMember = (member) => ({ ...docket, panel: { ...docket.panel, members: [...docket.panel.members, member] } })

const valid = [['example docket', validateDocket(docket)], ['example case', validateCase(docket, base)], ['decided case', validateCase(docket, decided)]]
const refused = [
  ['scores shown before reveal', 'SCORES_SHOWN_EARLY', validateCase(docket, { ...base, scoreViews: [{ viewerId: 'p-chair', sheetAuthorId: 'p-one', stage: 'scoring' }] })],
  ['preparer on the panel', 'PREPARER_ON_PANEL', validateCase(withMember({ personId: 'p-prep', role: 'member' }), base)],
  ['decision without quorum', 'QUORUM_NOT_MET', validateCase(docket, { ...decided, decision: { ...decided.decision, votes: [decided.decision.votes[0]] } })],
  ['decision without a reason', 'DECISION_REASON_REQUIRED', validateCase(docket, { ...decided, decision: { ...decided.decision, reason: '' } })],
  ['unknown scope attribute', 'SCOPE_ATTRIBUTE_UNKNOWN', validateDocket({ ...docket, scope: { cohort: 'x' } })],
  ['a case that holds cases', 'NO_NESTING', validateCase(docket, { ...base, cases: [] })],
]

const failures = []
for (const [name, problems] of valid) if (problems.length) failures.push(`${name} should be valid: ${problems.map((item) => item.code).join(', ')}`)
for (const [name, code, problems] of refused) if (!problems.some((item) => item.code === code)) failures.push(`${name} should be refused with ${code}`)
if (failures.length) throw new Error(`Review workspace contract validation failed:\n- ${failures.join('\n- ')}`)
console.log(`Review workspace contract ${REVIEW_CONTRACT_VERSION} validates: ${valid.length} valid examples accepted, ${refused.length} rule breaks refused.`)
