import assert from 'node:assert/strict'
import test from 'node:test'
import { createReviewWorkspace } from '@highered/review-workspace'
import { toHtml } from '@highered/shared-ui'
import { policyModule, openPolicyCycle, policyDecisionHandoff, policyReviewPath, renderCommitteeReview, reviewerPanel } from './index.js'

// Step 4.8.8: policy change review on the shared review workspace.
const out = (value) => (value === '' ? '' : toHtml(value))
const reviewers = reviewerPanel({ chairId: 'rv-chair', memberIds: ['rv-one', 'rv-two', 'rv-author'] })
const setup = () => {
  const workspace = createReviewWorkspace({ now: () => '2026-12-11T10:00:00.000Z' })
  const cycle = openPolicyCycle(workspace, { cycleId: '2027-q1', title: 'Policy review, first quarter', reviewers, drafts: [{ id: 'draft-1', authorId: 'rv-author' }, { id: 'draft-2', authorId: 'someone-outside' }], actorId: 'rv-chair' })
  assert.equal(cycle.ok, true, JSON.stringify(cycle.refused))
  return { workspace, cycle }
}
const caseOf = (workspace, cycle, draftId) => workspace.listCases(cycle.docketId).find((item) => item.subject.ref === draftId)
const decide = (workspace, caseId, outcome, reason) => {
  for (const stage of ['assignment', 'scoring']) assert.equal(workspace.advance(caseId, stage, { actorId: 'rv-chair' }).ok, true)
  for (const id of ['rv-chair', 'rv-one', 'rv-two', 'rv-author']) workspace.submitScore(caseId, { reviewerId: id, scores: { clarity: 4, safeguards: 4, effect: 3 } })
  for (const stage of ['reveal', 'discussion']) assert.equal(workspace.advance(caseId, stage, { actorId: 'rv-chair' }).ok, true)
  for (const id of ['rv-chair', 'rv-one', 'rv-two']) assert.equal(workspace.castVote(caseId, { voterId: id, vote: outcome }).ok, true)
  return workspace.decide(caseId, { actorId: 'rv-chair', outcome, reason })
}

test('a review cycle is a docket and each proposed change a case; the author cannot review their own change', () => {
  const { workspace, cycle } = setup()
  assert.equal(cycle.cases.length, 2)
  assert.deepEqual(workspace.listCases(cycle.docketId).map((item) => item.subject.type), ['policy-change', 'policy-change'])
  const own = caseOf(workspace, cycle, 'draft-1')
  assert.equal(own.panelOverride.members.some((member) => member.personId === 'rv-author'), false)
  assert.equal(caseOf(workspace, cycle, 'draft-2').panelOverride, undefined, 'a change by someone off the panel keeps the whole panel')
  for (const stage of ['assignment', 'scoring']) assert.equal(workspace.advance(own.id, stage, { actorId: 'rv-chair' }).ok, true)
  assert.equal(workspace.submitScore(own.id, { reviewerId: 'rv-author', scores: { clarity: 5, safeguards: 5, effect: 5 } }).ok, false)
  assert.equal(workspace.castVote(own.id, { voterId: 'rv-author', vote: 'approve' }).ok, false)
})

test('when the author is the only reviewer the draft is refused and listed, and a chair author hands the chair on', () => {
  const workspace = createReviewWorkspace({ now: () => '2026-12-11T10:00:00.000Z' })
  const solo = openPolicyCycle(workspace, { cycleId: 'solo', title: 'Solo', reviewers: reviewerPanel({ chairId: 'only' }), drafts: [{ id: 'd', authorId: 'only' }], actorId: 'only' })
  assert.equal(solo.ok, false)
  assert.deepEqual(solo.refused, [{ draftId: 'd', code: 'NO_INDEPENDENT_REVIEWER' }])
  const chairAuthor = openPolicyCycle(workspace, { cycleId: 'ca', title: 'Chair author', reviewers: reviewerPanel({ chairId: 'rv-chair', memberIds: ['rv-one'] }), drafts: [{ id: 'd2', authorId: 'rv-chair' }], actorId: 'rv-one' })
  assert.equal(chairAuthor.ok, true, JSON.stringify(chairAuthor.refused))
  assert.equal(workspace.listCases('policy-ca')[0].panelOverride.members[0].role, 'chair')
})

test('the decision reaches the existing policy approval request and nothing is published by it', () => {
  const { workspace, cycle } = setup()
  const record = caseOf(workspace, cycle, 'draft-2')
  assert.equal(policyDecisionHandoff(record, { draft: { id: 'draft-2' } }), null, 'nothing before a decision')
  assert.equal(decide(workspace, record.id, 'approve', 'Safeguards hold and the wording is clear').ok, true)
  const decided = caseOf(workspace, cycle, 'draft-2')
  const handoff = policyDecisionHandoff(decided, { draft: { id: 'draft-2' } })
  assert.deepEqual(handoff, { method: 'POST', path: policyReviewPath('draft-2'), body: { decision: 'approve', rationale: 'Safeguards hold and the wording is clear' } })
  assert.equal(handoff.path, '/v1/platform/policies/drafts/draft-2/review')
  assert.doesNotMatch(JSON.stringify(handoff), /publish|vote|score/i)
  assert.equal(policyDecisionHandoff(decided, { draft: { id: 'draft-1' } }), null, 'the draft must be this case')
  assert.equal(policyReviewPath('a/b c'), '/v1/platform/policies/drafts/a%2Fb%20c/review', 'the id is encoded')
})

test('the review route draws the shared workspace when the host supplies one, in English and Spanish', () => {
  const { workspace, cycle } = setup()
  const committeeReview = { workspace, viewerId: 'rv-one', docketIds: [cycle.docketId] }
  assert.equal(out(renderCommitteeReview({})), '')
  assert.match(out(renderCommitteeReview({ preferences: { language: 'en-US', locale: 'en-US' }, committeeReview })), /Policy review, first quarter/)
  assert.doesNotMatch(out(renderCommitteeReview({ preferences: { language: 'es-US', locale: 'es-US' }, committeeReview })), /Review dockets/)
  const view = policyModule.views['policy-review']
  assert.equal(typeof view, 'function')
  assert.match(out(view({ preferences: {}, committeeReview }, {})), /data-committee-review/)
  assert.doesNotMatch(out(view({ preferences: {} }, {})), /data-committee-review/)
})

// Step 8.75.2: the shared review actions are bound in this host, through the workspace and the host's own viewer.
test('in this host a person opens a docket and a case, scores, posts, votes, and the chair advances and decides', async () => {
  const { createHost } = await import('@highered/ui-kernel')
  const { exampleDocket } = await import('../../../src/contracts/review-workspace.js')
  const { policyModule } = await import('./index.js')
  let n = 0
  const workspace = createReviewWorkspace({ now: () => '2026-12-11T10:00:00.000Z', newId: (kind) => `${kind}-${++n}` })
  const docket = exampleDocket(); docket.id = 'd-1'
  assert.ok(workspace.openDocket({ ...docket, actorId: 'p-chair' }).ok)
  const made = workspace.addCase({ docketId: 'd-1', subject: { type: 'applicant', ref: 's-1', preparedBy: 'p-prep' }, actorId: 'p-chair', artifacts: [{ label: 'Essay', visibleTo: ['chair', 'member'], content: 'Essay text' }] })
  for (const stage of ['assignment', 'scoring']) assert.ok(workspace.advance(made.caseId, stage, { actorId: 'p-chair', chairOverride: true }).ok)
  const store = createHost({ modules: [policyModule] })
  await store.ready
  const { click, submit } = store.meta.bindings
  const ui = { focusAfter() {} }
  const form = (fields) => ({ dataset: { case: made.caseId }, elements: Object.entries(fields).map(([name, value]) => ({ name, value, type: 'text' })) })
  const as = (viewerId) => { assert.equal(store.setCommitteeReview({ workspace, viewerId, docketIds: ['d-1'] }).ok, true) }
  const scores = (value) => Object.fromEntries(docket.rubric.criteria.map((criterion) => [`score-${criterion.id}`, String(value)]))
  as('p-one')
  click['review-open-docket'](store, { dataset: { docket: 'd-1' } }, ui)
  assert.match(toHtml(renderCommitteeReview(store.getState())), /data-review-docket="d-1"/)
  click['review-open-case'](store, { dataset: { case: made.caseId } }, ui)
  submit['review-score'](store, form({ ...scores(99), comment: 'kept' }), null, ui)
  assert.match(toHtml(renderCommitteeReview(store.getState())), /kept/)
  assert.equal(workspace.getCase(made.caseId).sheets.length, 0, 'a refused score records nothing')
  submit['review-score'](store, form(scores(3)), null, ui)
  as('p-two'); submit['review-score'](store, form(scores(3)), null, ui)
  as('p-chair')
  click['review-advance'](store, { dataset: { case: made.caseId, to: 'reveal', override: 'true' } }, ui)
  click['review-advance'](store, { dataset: { case: made.caseId, to: 'discussion' } }, ui)
  assert.equal(workspace.getCase(made.caseId).stage, 'discussion')
  const outcome = docket.outcomes[0]
  for (const voter of ['p-one', 'p-two', 'p-chair']) { as(voter); submit['review-post'](store, form({ text: `Post from ${voter}` }), null, ui); submit['review-vote'](store, form({ vote: outcome }), null, ui) }
  assert.equal(workspace.getCase(made.caseId).votes.length, 3)
  as('p-one'); submit['review-decision'](store, form({ outcome, reason: 'Not mine to decide' }), null, ui)
  assert.match(toHtml(renderCommitteeReview(store.getState())), /data-review-error=/)
  as('p-chair'); submit['review-decision'](store, form({ outcome, reason: 'Recorded reason' }), null, ui)
  assert.equal(workspace.getCase(made.caseId).decision.outcome, outcome)
})

// Step 8.75.3: this host draws the roll-up, the case assistant and the read states.
test('in this host the roll-up opens for a scoped person, the assistant is drawn in a case, and a refused read hides the section', async () => {
  const { createHost } = await import('@highered/ui-kernel')
  const { exampleDocket } = await import('../../../src/contracts/review-workspace.js')
  const { policyModule } = await import('./index.js')
  const workspace = createReviewWorkspace({ now: () => '2026-12-11T10:00:00.000Z' })
  const docket = exampleDocket(); docket.id = 'd-1'
  assert.ok(workspace.openDocket({ ...docket, actorId: 'p-chair' }).ok)
  const made = workspace.addCase({ docketId: 'd-1', subject: { type: 'applicant', ref: 's-1', preparedBy: 'p-prep' }, actorId: 'p-chair' })
  const store = createHost({ modules: [policyModule] })
  await store.ready
  const { click } = store.meta.bindings
  const ui = { focusAfter() {} }
  const base = { workspace, viewerId: 'p-chair', docketIds: ['d-1'] }
  assert.equal(store.setCommitteeReview(base).ok, true)
  assert.doesNotMatch(toHtml(renderCommitteeReview(store.getState())), /review-open-rollup/, 'no scope, no roll-up button')
  assert.equal(store.setCommitteeReview({ ...base, authorities: [{ term: docket.scope.term }] }).ok, true)
  click['review-open-rollup'](store, { dataset: {} }, ui)
  assert.match(toHtml(renderCommitteeReview(store.getState())), /data-review-rollup/)
  click['review-rollup-close'](store, { dataset: {} }, ui)
  click['review-open-docket'](store, { dataset: { docket: 'd-1' } }, ui)
  click['review-open-case'](store, { dataset: { case: made.caseId } }, ui)
  assert.match(toHtml(renderCommitteeReview(store.getState())), /data-review-assistant/)
  assert.equal(store.setReviewRead({ status: 'refused' }).ok, true)
  const hidden = toHtml(renderCommitteeReview(store.getState()))
  assert.match(hidden, /data-review-read="refused"/); assert.doesNotMatch(hidden, /data-review-case|data-review-assistant/)
})
