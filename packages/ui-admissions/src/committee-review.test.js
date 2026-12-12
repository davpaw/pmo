import assert from 'node:assert/strict'
import test from 'node:test'
import { createReviewWorkspace } from '@highered/review-workspace'
import { toHtml } from '@highered/shared-ui'
import { renderCommitteeReview } from './index.js'
import { renderApplications } from './views.js'

// Step 4.8.6: the admissions screen embeds the shared review workspace.
const panel = { members: [{ personId: 'r-chair', role: 'chair' }, { personId: 'r-one', role: 'member' }, { personId: 'r-two', role: 'member' }], quorum: { kind: 'majority' } }
const rubric = { id: 'rubric', version: 1, criteria: [{ id: 'preparation', label: 'Academic preparation', weight: 1, scale: { min: 1, max: 5 } }] }
const setup = () => {
  const workspace = createReviewWorkspace({ now: () => '2026-12-11T10:00:00.000Z' })
  const docket = workspace.openDocket({ id: 'd-1', title: 'Incoming class 2027-fall: arts, biology', scope: { term: '2027-fall' }, rubric, panel, outcomes: ['admit', 'deny', 'waitlist', 'request-info'], actorId: 'r-chair' })
  assert.ok(docket.ok)
  const made = workspace.addCase({ docketId: 'd-1', subject: { type: 'applicant', ref: 'app-1', preparedBy: 'r-prep' }, actorId: 'r-chair' })
  assert.ok(made.ok)
  return { workspace, caseId: made.caseId }
}
const out = (value) => (value === '' ? '' : toHtml(value))

test('with no workspace from the host the committee section is empty and the screen is unchanged', () => {
  assert.equal(out(renderCommitteeReview({})), '')
  assert.equal(out(renderCommitteeReview({ committeeReview: { workspace: null, viewerId: 'r-one' } })), '')
  assert.equal(out(renderCommitteeReview({ committeeReview: { workspace: setup().workspace } })), '', 'no viewer, nothing drawn')
})

test('the docket list and a case come from the shared screens, in English and Spanish', () => {
  const { workspace, caseId } = setup()
  const list = out(renderCommitteeReview({ preferences: { language: 'en-US', locale: 'en-US' }, committeeReview: { workspace, viewerId: 'r-one', docketIds: ['d-1'] } }))
  assert.match(list, /data-committee-review/)
  assert.match(list, /Incoming class 2027-fall/)
  assert.match(list, /data-docket="d-1"/)
  const es = out(renderCommitteeReview({ preferences: { language: 'es-US', locale: 'es-US' }, committeeReview: { workspace, viewerId: 'r-one', docketIds: ['d-1'] } }))
  assert.match(es, /Incoming class 2027-fall/)
  assert.doesNotMatch(es, /Review dockets/)
  const open = out(renderCommitteeReview({ committeeReview: { workspace, viewerId: 'r-one', caseId } }))
  assert.match(open, /data-review-stages/)
  assert.match(open, /data-review-panel/)
  assert.doesNotMatch(open, /app-1</, 'the applicant file id is not drawn as a name')
  assert.match(out(renderCommitteeReview({ committeeReview: { workspace, viewerId: 'r-one', caseId: 'missing' } })), /data-review-error="NOT_FOUND"/)
})

test('a person off the panel gets the not-on-panel notice, never the evaluation', () => {
  const { workspace, caseId } = setup()
  const view = out(renderCommitteeReview({ committeeReview: { workspace, viewerId: 'someone-else', caseId } }))
  assert.match(view, /not on the panel|not available|panel/i)
  assert.doesNotMatch(view, /data-form="review-score"/)
})

test('the applications screen draws the committee section only when the host supplies a workspace', () => {
  const { workspace } = setup()
  const base = { applications: [], seatsLeft: 5, selectedApplicationId: null, preferences: {} }
  assert.doesNotMatch(out(renderApplications(base)), /data-committee-review/)
  assert.match(out(renderApplications({ ...base, committeeReview: { workspace, viewerId: 'r-one', docketIds: ['d-1'] } })), /data-committee-review/)
})

// Step 8.75.2: the shared review actions are bound in this host, through the workspace and the host's own viewer.
test('in this host a person opens a docket and a case, scores, posts, votes, and the chair advances and decides', async () => {
  const { createHost } = await import('@highered/ui-kernel')
  const { exampleDocket } = await import('../../../src/contracts/review-workspace.js')
  const { admissionsModule } = await import('./index.js')
  let n = 0
  const workspace = createReviewWorkspace({ now: () => '2026-12-11T10:00:00.000Z', newId: (kind) => `${kind}-${++n}` })
  const docket = exampleDocket(); docket.id = 'd-1'
  assert.ok(workspace.openDocket({ ...docket, actorId: 'p-chair' }).ok)
  const made = workspace.addCase({ docketId: 'd-1', subject: { type: 'applicant', ref: 's-1', preparedBy: 'p-prep' }, actorId: 'p-chair', artifacts: [{ label: 'Essay', visibleTo: ['chair', 'member'], content: 'Essay text' }] })
  for (const stage of ['assignment', 'scoring']) assert.ok(workspace.advance(made.caseId, stage, { actorId: 'p-chair', chairOverride: true }).ok)
  const store = createHost({ modules: [admissionsModule] })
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
  const { admissionsModule } = await import('./index.js')
  const workspace = createReviewWorkspace({ now: () => '2026-12-11T10:00:00.000Z' })
  const docket = exampleDocket(); docket.id = 'd-1'
  assert.ok(workspace.openDocket({ ...docket, actorId: 'p-chair' }).ok)
  const made = workspace.addCase({ docketId: 'd-1', subject: { type: 'applicant', ref: 's-1', preparedBy: 'p-prep' }, actorId: 'p-chair' })
  const store = createHost({ modules: [admissionsModule] })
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
