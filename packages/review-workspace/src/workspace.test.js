import test from 'node:test'
import assert from 'node:assert/strict'
import { exampleDocket } from '../../../src/contracts/review-workspace.js'
import { SMALL_COUNT, createReviewWorkspace, reviewWorkspacePackage } from './index.js'

// Step 4.8.2: the service applies the review workspace contract and keeps a ledger of every change.
const clock = () => '2026-12-11T10:00:00.000Z'
const make = () => {
  const recorded = []
  const workspace = createReviewWorkspace({ now: clock, record: (entry) => recorded.push(entry) })
  const { id: _id, ...body } = exampleDocket()
  const docket = workspace.openDocket({ ...body, actorId: 'p-staff' })
  assert.equal(docket.ok, true)
  return { workspace, docketId: docket.docketId, recorded }
}
const subject = { type: 'applicant', ref: 'subject-1', preparedBy: 'p-prep' }
const scores = { preparation: 4, fit: 3 }
const toScoring = (workspace, caseId) => { for (const to of ['assignment', 'scoring']) assert.equal(workspace.advance(caseId, to, { actorId: 'p-chair' }).ok, true, to) }
const scoreAll = (workspace, caseId) => { for (const reviewerId of ['p-chair', 'p-one', 'p-two', 'p-adv']) assert.equal(workspace.submitScore(caseId, { reviewerId, scores }).ok, true, reviewerId) }

test('a case moves through the contract stages in order, and every step is in the ledger', () => {
  const { workspace, docketId, recorded } = make()
  const { caseId } = workspace.addCase({ docketId, subject, actorId: 'p-staff' })
  assert.equal(workspace.getCase(caseId).stage, 'intake')
  assert.equal(workspace.advance(caseId, 'scoring', { actorId: 'p-chair' }).code, 'STAGE_ORDER')
  assert.equal(workspace.advance(caseId, 'assignment', { actorId: 'p-one' }).code, 'CHAIR_ONLY')
  toScoring(workspace, caseId)
  scoreAll(workspace, caseId)
  assert.equal(workspace.advance(caseId, 'reveal', { actorId: 'p-chair' }).ok, true)
  assert.equal(workspace.advance(caseId, 'discussion', { actorId: 'p-chair' }).ok, true)
  assert.equal(workspace.advance(caseId, 'decision', { actorId: 'p-chair' }).code, 'USE_DECIDE')
  assert.equal(workspace.advance(caseId, 'notice', { actorId: 'p-chair' }).code, 'DECISION_MISSING')
  assert.equal(workspace.castVote(caseId, { voterId: 'p-chair', vote: 'approve' }).ok, true)
  assert.equal(workspace.castVote(caseId, { voterId: 'p-one', vote: 'approve' }).ok, true)
  assert.equal(workspace.decide(caseId, { actorId: 'p-chair', outcome: 'approve', reason: 'Meets the rubric' }).ok, true)
  assert.equal(workspace.advance(caseId, 'notice', { actorId: 'p-chair' }).ok, true)
  const actions = workspace.entries().map((entry) => entry.action)
  assert.deepEqual(actions.slice(0, 2), ['review.docket-opened', 'review.case-opened'])
  assert.ok(actions.includes('review.decided') && actions.filter((action) => action === 'review.stage-advanced').length === 5)
  assert.equal(recorded.length, workspace.entries().length)
  assert.ok(workspace.entries().every((entry) => entry.at === clock() && entry.actorId))
})

test('a score sheet is unreadable by others until the reveal, and cannot change after it', () => {
  const { workspace, docketId } = make()
  const { caseId } = workspace.addCase({ docketId, subject, actorId: 'p-staff' })
  toScoring(workspace, caseId)
  assert.equal(workspace.submitScore(caseId, { reviewerId: 'p-one', scores }).ok, true)
  assert.equal(workspace.submitScore(caseId, { reviewerId: 'p-one', scores: { preparation: 5, fit: 5 } }).ok, true)
  workspace.submitScore(caseId, { reviewerId: 'p-chair', scores })
  const before = workspace.readScoreSheets(caseId, 'p-chair')
  assert.deepEqual([before.sheets.length, before.hidden], [1, 1])
  assert.equal(before.sheets[0].reviewerId, 'p-chair')
  assert.equal(workspace.readScoreSheets(caseId, 'p-prep').code, 'NOT_ELIGIBLE')
  assert.equal(workspace.advance(caseId, 'reveal', { actorId: 'p-chair' }).code, 'SCORES_MISSING')
  assert.equal(workspace.advance(caseId, 'reveal', { actorId: 'p-chair', chairOverride: true }).ok, true)
  assert.ok(workspace.entries().some((entry) => entry.action === 'review.stage-advanced-override'))
  const after = workspace.readScoreSheets(caseId, 'p-chair')
  assert.deepEqual([after.sheets.length, after.hidden], [2, 0])
  assert.equal(workspace.getCase(caseId).scoreViews.length, 1)
  assert.equal(workspace.submitScore(caseId, { reviewerId: 'p-one', scores }).code, 'NOT_SCORING')
})

test('scores must follow the rubric', () => {
  const { workspace, docketId } = make()
  const { caseId } = workspace.addCase({ docketId, subject, actorId: 'p-staff' })
  toScoring(workspace, caseId)
  assert.equal(workspace.submitScore(caseId, { reviewerId: 'p-one', scores: { preparation: 9, fit: 3 } }).code, 'CONTRACT_VIOLATION')
  assert.equal(workspace.submitScore(caseId, { reviewerId: 'p-one', scores: { preparation: 4 } }).code, 'CONTRACT_VIOLATION')
  assert.equal(workspace.getCase(caseId).sheets.length, 0)
})

test('the preparer cannot be on the panel, score or vote, and a recused reviewer is not counted', () => {
  const { workspace, docketId } = make()
  const withPrep = { members: [{ personId: 'p-chair', role: 'chair' }, { personId: 'p-prep', role: 'member' }, { personId: 'p-one', role: 'member' }], quorum: { kind: 'majority' } }
  assert.equal(workspace.addCase({ docketId, subject, panelOverride: withPrep, actorId: 'p-staff' }).code, 'CONTRACT_VIOLATION')
  const { caseId } = workspace.addCase({ docketId, subject, actorId: 'p-staff' })
  toScoring(workspace, caseId)
  assert.equal(workspace.submitScore(caseId, { reviewerId: 'p-prep', scores }).code, 'NOT_ELIGIBLE')
  workspace.submitScore(caseId, { reviewerId: 'p-two', scores })
  assert.equal(workspace.recuse(caseId, { personId: 'p-two', reason: ' ', actorId: 'p-two' }).code, 'REASON_REQUIRED')
  assert.equal(workspace.recuse(caseId, { personId: 'p-two', reason: 'Taught the applicant', actorId: 'p-one' }).code, 'NOT_ALLOWED')
  assert.equal(workspace.recuse(caseId, { personId: 'p-two', reason: 'Taught the applicant', actorId: 'p-two' }).ok, true)
  assert.equal(workspace.getCase(caseId).sheets.length, 0)
  assert.equal(workspace.submitScore(caseId, { reviewerId: 'p-two', scores }).code, 'NOT_ELIGIBLE')
  assert.equal(workspace.recuse(caseId, { personId: 'p-two', reason: 'Again', actorId: 'p-two' }).code, 'ALREADY_RECUSED')
  assert.equal(workspace.recuse(caseId, { personId: 'p-nobody', reason: 'Not on it', actorId: 'p-chair' }).code, 'NOT_ON_PANEL')
})

const toDiscussion = (workspace, caseId) => { toScoring(workspace, caseId); scoreAll(workspace, caseId); for (const to of ['reveal', 'discussion']) assert.equal(workspace.advance(caseId, to, { actorId: 'p-chair' }).ok, true) }

test('a decision needs a quorum, a reason and the outcome the votes gave; only the chair records it', () => {
  const { workspace, docketId } = make()
  const { caseId } = workspace.addCase({ docketId, subject, actorId: 'p-staff' })
  toDiscussion(workspace, caseId)
  assert.equal(workspace.castVote(caseId, { voterId: 'p-adv', vote: 'approve' }).code, 'NOT_ELIGIBLE')
  assert.equal(workspace.castVote(caseId, { voterId: 'p-one', vote: 'maybe' }).code, 'OUTCOME_UNKNOWN')
  workspace.castVote(caseId, { voterId: 'p-chair', vote: 'approve' })
  const early = workspace.decide(caseId, { actorId: 'p-chair', outcome: 'approve', reason: 'Fine' })
  assert.deepEqual([early.code, early.needed], ['QUORUM_NOT_MET', 2])
  workspace.castVote(caseId, { voterId: 'p-one', vote: 'decline' })
  workspace.castVote(caseId, { voterId: 'p-one', vote: 'approve' })
  assert.equal(workspace.decide(caseId, { actorId: 'p-one', outcome: 'approve', reason: 'Fine' }).code, 'CHAIR_ONLY')
  assert.equal(workspace.decide(caseId, { actorId: 'p-chair', outcome: 'approve', reason: ' ' }).code, 'DECISION_REASON_REQUIRED')
  assert.equal(workspace.decide(caseId, { actorId: 'p-chair', outcome: 'decline', reason: 'Not this one' }).code, 'OUTCOME_NOT_VOTED')
  assert.equal(workspace.getCase(caseId).decision, null)
  assert.equal(workspace.decide(caseId, { actorId: 'p-chair', outcome: 'approve', reason: 'Meets the rubric' }).ok, true)
  assert.equal(workspace.getCase(caseId).stage, 'decision')
  assert.equal(workspace.castVote(caseId, { voterId: 'p-two', vote: 'approve' }).code, 'NOT_DISCUSSING')
})

test('discussion opens at the reveal', () => {
  const { workspace, docketId } = make()
  const { caseId } = workspace.addCase({ docketId, subject, actorId: 'p-staff' })
  toScoring(workspace, caseId)
  assert.equal(workspace.post(caseId, { authorId: 'p-one', text: 'My scores were high' }).code, 'NOT_DISCUSSING')
  scoreAll(workspace, caseId)
  workspace.advance(caseId, 'reveal', { actorId: 'p-chair' })
  workspace.advance(caseId, 'discussion', { actorId: 'p-chair' })
  assert.equal(workspace.post(caseId, { authorId: 'p-adv', text: 'The fit score looks low to me.' }).ok, true)
  assert.equal(workspace.post(caseId, { authorId: 'p-prep', text: 'Let me weigh in' }).code, 'NOT_ELIGIBLE')
  assert.equal(workspace.post(caseId, { authorId: 'p-one', text: ' ' }).code, 'POST_INVALID')
  assert.equal(workspace.getCase(caseId).posts.length, 1)
})

test('a panel override changes one case and leaves the docket’s panel alone', () => {
  const { workspace, docketId } = make()
  const override = { members: [{ personId: 'p-alt', role: 'chair' }, { personId: 'p-one', role: 'member' }], quorum: { kind: 'majority' } }
  const { caseId } = workspace.addCase({ docketId, subject, panelOverride: override, actorId: 'p-staff' })
  const plain = workspace.addCase({ docketId, subject: { ...subject, ref: 'subject-2' }, actorId: 'p-staff' })
  assert.equal(workspace.advance(caseId, 'assignment', { actorId: 'p-chair' }).code, 'CHAIR_ONLY')
  assert.equal(workspace.advance(caseId, 'assignment', { actorId: 'p-alt' }).ok, true)
  assert.equal(workspace.advance(plain.caseId, 'assignment', { actorId: 'p-chair' }).ok, true)
  assert.deepEqual(workspace.getDocket(docketId).panel.members.map((member) => member.personId), ['p-chair', 'p-one', 'p-two', 'p-adv'])
})

test('artifact opens and refusals are logged, and visibility follows the panel role', () => {
  const { workspace, docketId } = make()
  const { caseId } = workspace.addCase({ docketId, subject, actorId: 'p-staff', artifacts: [{ label: 'Essay', visibleTo: ['chair', 'member', 'advisory'], content: 'essay text' }, { label: 'Recommendation', visibleTo: ['chair'], content: 'letter text' }] })
  const [essay, letter] = workspace.getCase(caseId).artifacts
  assert.equal(workspace.openArtifact(caseId, essay.id, 'p-adv').artifact.content, 'essay text')
  assert.equal(workspace.openArtifact(caseId, letter.id, 'p-adv').code, 'NOT_ALLOWED')
  assert.equal(workspace.openArtifact(caseId, letter.id, 'p-prep').code, 'NOT_ALLOWED')
  assert.equal(workspace.openArtifact(caseId, letter.id, 'p-chair').ok, true)
  const trail = workspace.entries().filter((entry) => entry.action.startsWith('review.artifact'))
  assert.deepEqual(trail.map((entry) => entry.action), ['review.artifact-opened', 'review.artifact-refused', 'review.artifact-refused', 'review.artifact-opened'])
  assert.ok(trail.every((entry) => !JSON.stringify(entry).includes('text')))
})

test('progress counts are masked below five and a refused change leaves nothing behind', () => {
  const { workspace, docketId } = make()
  for (let n = 0; n < SMALL_COUNT + 1; n += 1) workspace.addCase({ docketId, subject: { ...subject, ref: `s-${n}` }, actorId: 'p-staff' })
  const first = workspace.listCases(docketId)[0].id
  workspace.advance(first, 'assignment', { actorId: 'p-chair' })
  const progress = workspace.progress(docketId)
  assert.deepEqual([progress.total, progress.byStage.intake, progress.byStage.assignment, progress.byStage.notice], [6, 5, 'fewer than 5', 0])
  const entries = workspace.entries().length
  assert.equal(workspace.advance(first, 'notice', { actorId: 'p-chair' }).code, 'DECISION_MISSING')
  assert.equal(workspace.advance('missing', 'assignment', { actorId: 'p-chair' }).code, 'NOT_FOUND')
  assert.equal(workspace.entries().length, entries)
  assert.equal(workspace.openDocket({ id: docketId, title: 'Again', rubric: exampleDocket().rubric, panel: exampleDocket().panel, outcomes: ['a', 'b'], actorId: 'x' }).code, 'DOCKET_EXISTS')
  assert.equal(workspace.openDocket({ title: 'Bad', scope: { cohort: 'x' }, rubric: exampleDocket().rubric, panel: exampleDocket().panel, outcomes: ['a', 'b'], actorId: 'x' }).code, 'CONTRACT_VIOLATION')
  assert.equal(workspace.openDocket({ title: 'No actor' }).code, 'ACTOR_REQUIRED')
})

test('the package describes itself', () => {
  assert.equal(reviewWorkspacePackage.name, '@highered/review-workspace')
})
