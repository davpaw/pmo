import test from 'node:test'
import assert from 'node:assert/strict'
import { exampleDocket } from '../../../src/contracts/review-workspace.js'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { REVIEW_UNIT_IDS, createCaseSummary, createReviewHandlers, createReviewWorkspace } from './index.js'

// Step 4.8.4: the platform handlers for the review work units act only as the signed-in actor and never log evaluation text.
const SECRET = 'SECRET-EVALUATION-TEXT'
const make = () => {
  const recorded = []
  const workspace = createReviewWorkspace({ now: () => '2026-12-11T10:00:00.000Z', record: (entry) => recorded.push(entry) })
  const { id: _id, ...body } = exampleDocket()
  const { docketId } = workspace.openDocket({ ...body, actorId: 'p-staff' })
  const { caseId } = workspace.addCase({ docketId, subject: { type: 'applicant', ref: 's-1', preparedBy: 'p-prep' }, actorId: 'p-staff', artifacts: [{ label: 'Essay', visibleTo: ['chair', 'member'], content: SECRET }] })
  const { readHandlers, actionHandlers } = createReviewHandlers(workspace)
  const as = (id) => ({ actor: { id, roles: ['admissions-reader'] } })
  const read = (id, query) => readHandlers[REVIEW_UNIT_IDS.case]({ ...as(id), query })
  const act = (unit, id, payload) => actionHandlers[unit]({ ...as(id), payload })
  const to = (...stages) => { for (const stage of stages) assert.equal(workspace.advance(caseId, stage, { actorId: 'p-chair', chairOverride: true }).ok, true, stage) }
  return { workspace, caseId, recorded, read, act, to }
}

test('every review work unit in the registry has a handler, and no handler is for another unit', () => {
  const workspace = createReviewWorkspace()
  const { actionHandlers, readHandlers } = createReviewHandlers(workspace, { summary: createCaseSummary(workspace, { complete: async () => ({ claims: [] }) }) })
  const registry = GW_MCP_WORK_UNIT_REGISTRY.filter((unit) => unit.moduleId === 'review-workspace')
  assert.deepEqual(registry.map((unit) => unit.id).sort(), Object.values(REVIEW_UNIT_IDS).sort())
  for (const unit of registry) assert.equal(typeof (unit.effect === 'read' ? readHandlers : actionHandlers)[unit.id], 'function', unit.id)
  assert.deepEqual(Object.keys({ ...readHandlers, ...actionHandlers }).sort(), registry.map((unit) => unit.id).sort())
})

test('a score sheet is readable through the platform only by its author before the reveal', () => {
  const { caseId, read, act, to } = make()
  to('assignment', 'scoring')
  assert.equal(act(REVIEW_UNIT_IDS.scoreSheet, 'p-one', { caseId, scores: { preparation: 4, fit: 3 }, comment: SECRET }).ok, true)
  assert.equal(act(REVIEW_UNIT_IDS.scoreSheet, 'p-two', { caseId, scores: { preparation: 2, fit: 5 } }).ok, true)
  const author = read('p-one', { caseId })
  assert.equal(author.found, true)
  assert.equal(author.myScoreSheet.scores.preparation, 4)
  assert.deepEqual(author.scoreSheets, [], 'another reviewer sees no sheet of theirs')
  assert.equal(author.hiddenScoreSheets, 1)
  const chair = read('p-chair', { caseId })
  assert.equal(chair.myScoreSheet, null)
  assert.deepEqual(chair.scoreSheets, [])
  assert.doesNotMatch(JSON.stringify(chair), new RegExp(SECRET))
  to('reveal')
  const after = read('p-two', { caseId })
  assert.equal(after.scoreSheets.length, 1)
  assert.equal(after.scoreSheets[0].reviewerId, 'p-one')
})

test('a call acts only as the signed-in actor: a name in the request is ignored', () => {
  const { caseId, workspace, act, to } = make()
  to('assignment', 'scoring')
  assert.equal(act(REVIEW_UNIT_IDS.scoreSheet, 'p-one', { caseId, reviewerId: 'p-two', scores: { preparation: 5, fit: 5 } }).ok, true)
  assert.deepEqual(workspace.getCase(caseId).sheets.map((sheet) => sheet.reviewerId), ['p-one'])
  assert.equal(act(REVIEW_UNIT_IDS.scoreSheet, 'p-stranger', { caseId, scores: { preparation: 1, fit: 1 } }).code, 'NOT_ELIGIBLE')
  assert.equal(act(REVIEW_UNIT_IDS.scoreSheet, 'p-prep', { caseId, scores: { preparation: 1, fit: 1 } }).code, 'NOT_ELIGIBLE', 'the preparer cannot score')
  assert.equal(act(REVIEW_UNIT_IDS.scoreSheet, null, { caseId, scores: {} }).code, 'ACTOR_REQUIRED')
  assert.equal(act(REVIEW_UNIT_IDS.scoreSheet, 'p-one', { scores: {} }).code, 'CASE_REQUIRED')
})

test('someone off the panel is refused and the refusal is audited; a recused reviewer sees no evaluation', () => {
  const { caseId, workspace, recorded, read, act, to } = make()
  to('assignment', 'scoring')
  act(REVIEW_UNIT_IDS.scoreSheet, 'p-one', { caseId, scores: { preparation: 4, fit: 3 }, comment: SECRET })
  assert.deepEqual(read('p-stranger', { caseId }), { ok: false, code: 'NOT_ALLOWED' })
  assert.deepEqual(read('p-one', {}), { found: false, message: 'Name the review case to read.' })
  assert.deepEqual(read('p-one', { caseId: 'nope' }), { found: false, message: 'No such review case.' })
  assert.ok(recorded.some((entry) => entry.action === 'review.case-refused' && entry.actorId === 'p-stranger' && entry.subject === caseId))
  assert.ok(workspace.recuse(caseId, { personId: 'p-two', reason: SECRET, actorId: 'p-two' }).ok)
  const recused = read('p-two', { caseId })
  assert.equal(recused.eligible, false)
  assert.deepEqual([recused.myScoreSheet, recused.scoreSheets, recused.discussion], [null, [], []])
  assert.equal(read('p-adv', { caseId }).role, 'advisory', 'an advisory member may read the case')
})

test('discussion, votes and the decision go through the workspace rules, with a reason required', () => {
  const { caseId, workspace, read, act, to } = make()
  to('assignment', 'scoring')
  for (const id of ['p-chair', 'p-one', 'p-two']) act(REVIEW_UNIT_IDS.scoreSheet, id, { caseId, scores: { preparation: 3, fit: 3 } })
  to('reveal')
  assert.equal(act(REVIEW_UNIT_IDS.discussionPost, 'p-one', { caseId, text: 'early' }).code, 'NOT_DISCUSSING')
  to('discussion')
  assert.equal(act(REVIEW_UNIT_IDS.discussionPost, 'p-one', { caseId, text: SECRET }).ok, true)
  assert.equal(act(REVIEW_UNIT_IDS.discussionPost, 'p-stranger', { caseId, text: 'x' }).code, 'NOT_ELIGIBLE')
  assert.equal(act(REVIEW_UNIT_IDS.decision, 'p-chair', { caseId, outcome: 'approve', reason: 'ok reason' }).code, 'QUORUM_NOT_MET')
  for (const id of ['p-chair', 'p-one', 'p-two']) assert.equal(workspace.castVote(caseId, { voterId: id, vote: 'approve' }).ok, true)
  assert.equal(act(REVIEW_UNIT_IDS.decision, 'p-one', { caseId, outcome: 'approve', reason: 'ok reason' }).code, 'CHAIR_ONLY')
  assert.equal(act(REVIEW_UNIT_IDS.decision, 'p-chair', { caseId, outcome: 'approve', reason: '' }).code, 'DECISION_REASON_REQUIRED')
  assert.equal(act(REVIEW_UNIT_IDS.decision, 'p-chair', { caseId, outcome: 'approve', reason: 'Strong file' }).ok, true)
  const done = read('p-one', { caseId })
  assert.equal(done.decision.outcome, 'approve')
  assert.deepEqual(done.votes.counts, { approve: 3, decline: 0, waitlist: 0 })
})

test('every call is audited with actor, case and outcome, and no evaluation text reaches the ledger', () => {
  const { caseId, workspace, recorded, read, act, to } = make()
  to('assignment', 'scoring')
  for (const id of ['p-chair', 'p-one', 'p-two']) act(REVIEW_UNIT_IDS.scoreSheet, id, { caseId, scores: { preparation: 3, fit: 3 }, comment: SECRET })
  to('reveal', 'discussion')
  act(REVIEW_UNIT_IDS.discussionPost, 'p-one', { caseId, text: SECRET })
  for (const id of ['p-chair', 'p-one', 'p-two']) workspace.castVote(caseId, { voterId: id, vote: 'approve' })
  act(REVIEW_UNIT_IDS.decision, 'p-chair', { caseId, outcome: 'approve', reason: SECRET })
  read('p-one', { caseId })
  workspace.recuse(caseId, { personId: 'p-two', reason: SECRET, actorId: 'p-two' })
  assert.doesNotMatch(JSON.stringify(recorded), new RegExp(SECRET), 'no score comment, message or reason is in the ledger')
  const decided = recorded.find((entry) => entry.action === 'review.decided')
  assert.deepEqual([decided.actorId, decided.subject, decided.summary], ['p-chair', caseId, 'approve'])
  for (const entry of recorded) assert.ok(entry.actorId && entry.subject && entry.action, JSON.stringify(entry))
  assert.ok(recorded.some((entry) => entry.action === 'review.case-read' && entry.actorId === 'p-one'))
})

// Step 4.8.15: the executor runs a proposal as its approver with the request in step.payload, so the requester is the person who acts.
test('run through the platform executor, an action is the requester\'s, read from step.payload, and never the approver\'s', () => {
  const { caseId, read, to, workspace, recorded } = make()
  to('assignment', 'scoring')
  const run = (unit, requestedBy, approver, payload) => actionHandlers(workspace)[unit]({
    proposal: { facts: requestedBy ? { requestedBy: { id: requestedBy } } : {} }, step: { workUnitId: unit, payload }, actor: { id: approver }, grant: {},
  })
  const scores = { preparation: 4, fit: 3 }
  assert.deepEqual(run(REVIEW_UNIT_IDS.scoreSheet, 'p-one', 'p-chair', { caseId, scores, comment: SECRET }), { ok: true })
  assert.equal(read('p-one', { caseId }).myScoreSheet.scores.preparation, 4)
  assert.equal(read('p-chair', { caseId }).myScoreSheet ?? null, null, 'the approver who ran it did not score')
  assert.equal(run(REVIEW_UNIT_IDS.scoreSheet, null, 'p-two', { caseId, scores }).code, 'ACTOR_REQUIRED', 'a proposal with no requester is refused, not run as the approver')
  assert.equal(run(REVIEW_UNIT_IDS.scoreSheet, 'p-two', 'p-chair', { scores }).code, 'CASE_REQUIRED')
  assert.equal(JSON.stringify(recorded).includes(SECRET), false)
})
const actionHandlers = (workspace) => createReviewHandlers(workspace).actionHandlers

// Step 4.8.16: vote, advance, dockets and roll-up.
const asRequest = (unit, workspace, requestedBy, approver, payload, options) => createReviewHandlers(workspace, options).actionHandlers[unit]({
  proposal: { facts: { requestedBy: { id: requestedBy } } }, step: { workUnitId: unit, payload }, actor: { id: approver }, grant: {},
})

test('a vote is the requester\'s and the chair alone advances a case, with the workspace\'s own refusal codes', () => {
  const { caseId, read, to, workspace } = make()
  to('assignment', 'scoring')
  assert.equal(asRequest(REVIEW_UNIT_IDS.advance, workspace, 'p-one', 'p-chair', { caseId, to: 'reveal', override: true }).code, 'CHAIR_ONLY')
  assert.equal(asRequest(REVIEW_UNIT_IDS.advance, workspace, 'p-chair', 'p-one', { caseId, to: 'reveal', override: true }).ok, true)
  assert.equal(asRequest(REVIEW_UNIT_IDS.advance, workspace, 'p-chair', 'p-one', { caseId, to: 'discussion' }).ok, true)
  assert.equal(asRequest(REVIEW_UNIT_IDS.vote, workspace, 'p-one', 'p-chair', { caseId, vote: 'approve' }).ok, true)
  assert.equal(read('p-one', { caseId }).votes.mine, 'approve')
  assert.equal(read('p-chair', { caseId }).votes.mine ?? null, null, 'the approver did not vote')
  assert.equal(asRequest(REVIEW_UNIT_IDS.vote, workspace, 'p-one', 'p-chair', { vote: 'approve' }).code, 'CASE_REQUIRED')
  assert.equal(asRequest(REVIEW_UNIT_IDS.vote, workspace, null, 'p-chair', { caseId, vote: 'approve' }).code, 'ACTOR_REQUIRED', 'no requester, no vote')
})

test('the docket list and the roll-up show only what the person sits on, mask small counts and treat a scope they lack as absent', () => {
  const { workspace, caseId } = make()
  const { readHandlers } = createReviewHandlers(workspace)
  const as = (id, query) => ({ actor: { id }, query })
  const mine = readHandlers[REVIEW_UNIT_IDS.dockets](as('p-one', {}))
  assert.equal(mine.found, true); assert.equal(mine.dockets.length, 1)
  assert.equal(JSON.stringify(mine).includes('s-1'), false, 'no subject appears')
  assert.deepEqual(readHandlers[REVIEW_UNIT_IDS.dockets](as('p-stranger', {})).dockets, [])
  const top = readHandlers[REVIEW_UNIT_IDS.rollup](as('p-one', {}))
  assert.equal(top.found, true); assert.equal(top.level, 'term')
  assert.equal(JSON.stringify(top).includes('s-1') || JSON.stringify(top).includes(caseId), false, 'the roll-up above the cases names none')
  assert.equal(readHandlers[REVIEW_UNIT_IDS.rollup](as('p-stranger', {})).code, 'NO_SCOPE')
  const hidden = readHandlers[REVIEW_UNIT_IDS.rollup](as('p-one', { path: JSON.stringify(['2099-fall']) }))
  const absent = readHandlers[REVIEW_UNIT_IDS.rollup](as('p-one', { path: JSON.stringify(['no-such-term']) }))
  assert.deepEqual(hidden, absent, 'a scope the person lacks looks like one that does not exist')
  assert.equal(readHandlers[REVIEW_UNIT_IDS.rollup](as('p-one', { path: 'not json' })).code, 'PATH_INVALID')
  assert.equal(readHandlers[REVIEW_UNIT_IDS.rollup]({ query: {} }).code, 'ACTOR_REQUIRED')
  const wide = createReviewHandlers(workspace, { authorities: (id) => (id === 'p-stranger' ? [{ term: '2027-fall' }] : []) }).readHandlers
  assert.equal(wide[REVIEW_UNIT_IDS.rollup](as('p-stranger', {})).found, true, 'a college can grant a wider scope')
  assert.equal(wide[REVIEW_UNIT_IDS.rollup](as('p-one', {})).code, 'NO_SCOPE')
})

// Step 4.8.18: the case read carries the docket detail, and one artifact opens through the workspace for the signed-in actor.
test('the case read carries the docket title, scope, rubric, outcomes and quorum for a panel member, and still refuses a stranger', () => {
  const { caseId, read } = make()
  const seen = read('p-one', { caseId })
  assert.equal(seen.docket.title, exampleDocket().title)
  assert.deepEqual(seen.docket.rubric.criteria.map((criterion) => criterion.id), exampleDocket().rubric.criteria.map((criterion) => criterion.id))
  assert.deepEqual(seen.docket.rubric.criteria[0].scale, { min: 1, max: 5 })
  assert.deepEqual(seen.docket.outcomes, exampleDocket().outcomes)
  assert.equal(typeof seen.docket.quorum.required, 'number'); assert.ok(seen.docket.quorum.eligible >= seen.docket.quorum.required)
  assert.equal(seen.docket.artifactsToModel, false); assert.equal(seen.preparer, false)
  assert.equal(read('p-stranger', { caseId }).code, 'NOT_ALLOWED')
})

test('an artifact opens only for an eligible viewer whose role may open it, each open is logged and the ledger never holds the content', () => {
  const { workspace, recorded } = make()
  const { readHandlers } = createReviewHandlers(workspace)
  const made = workspace.addCase({ docketId: workspace.listDockets()[0].id, subject: { type: 'applicant', ref: 's-2', preparedBy: 'p-prep' }, actorId: 'p-staff',
    artifacts: [{ label: 'Essay', visibleTo: ['chair', 'member'], content: 'Essay body SECRET-ESSAY' }, { label: 'Letters', visibleTo: ['chair'], content: 'Letters body' }] })
  const caseId = made.caseId
  const open = (id, artifactId) => readHandlers[REVIEW_UNIT_IDS.artifact]({ actor: { id }, query: { caseId, artifactId } })
  const [essay, letters] = workspace.getCase(caseId).artifacts
  const ok = open('p-one', essay.id)
  assert.equal(ok.found, true); assert.ok(typeof ok.artifact.content === 'string' && ok.artifact.content.length > 0)
  assert.equal(open('p-one', letters.id).code, 'NOT_ALLOWED', 'a role not on the visibility list is refused')
  assert.equal(open('p-stranger', essay.id).code, 'NOT_ALLOWED')
  assert.equal(open('p-one', 'no-such').found, false)
  assert.equal(readHandlers[REVIEW_UNIT_IDS.artifact]({ query: { caseId, artifactId: essay.id } }).code, 'ACTOR_REQUIRED')
  assert.equal(readHandlers[REVIEW_UNIT_IDS.artifact]({ actor: { id: 'p-one' }, query: {} }).found, false)
  assert.ok(recorded.some((entry) => entry.action === 'review.artifact-opened' && entry.actorId === 'p-one'))
  assert.equal(JSON.stringify(recorded).includes(ok.artifact.content), false)
})
