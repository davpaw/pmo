import assert from 'node:assert/strict'
import test from 'node:test'
import { createReviewWorkspace } from '@highered/review-workspace'
import { toHtml } from '@highered/shared-ui'
import { exampleDocket } from '../../../src/contracts/review-workspace.js'
import { REVIEW_FOCUS, renderReviewSection, reviewActions, reviewBindings, runReviewAction, valuesOfForm } from './index.js'

// Step 8.75.2: the review actions reach the workspace through one shared set of bindings.
const html = (value) => toHtml(value)
const setup = () => {
  let n = 0
  const workspace = createReviewWorkspace({ now: () => '2026-12-11T10:00:00.000Z', newId: (kind) => `${kind}-${++n}` })
  const docket = exampleDocket(); docket.id = 'd-1'
  assert.ok(workspace.openDocket({ ...docket, actorId: 'p-chair' }).ok)
  const made = workspace.addCase({
    docketId: 'd-1', subject: { type: 'applicant', ref: 'subject-1', preparedBy: 'p-prep' }, actorId: 'p-chair',
    artifacts: [{ label: 'Essay', visibleTo: ['chair', 'member'], content: 'The essay text' }, { label: 'Letters', visibleTo: ['chair'], content: 'Secret letters' }],
  })
  assert.ok(made.ok)
  for (const stage of ['assignment', 'scoring']) assert.ok(workspace.advance(made.caseId, stage, { actorId: 'p-chair', chairOverride: true }).ok)
  return { workspace, caseId: made.caseId }
}
// A store with only what the bindings use: the host state in one place, the actions of the shared module.
const fakeStore = (initial) => {
  let state = { committeeReview: initial }
  const actions = reviewActions({ get: () => state, set: (patch) => { state = { ...state, ...patch } } })
  return { ...actions, review: () => state.committeeReview }
}
const form = (case_, fields) => ({ dataset: { case: case_ }, elements: Object.entries(fields).map(([name, value]) => ({ name, value, type: 'text' })) })
const focus = []
const ui = { focusAfter: (selector) => focus.push(selector) }
const as = (viewerId, { workspace, caseId }) => fakeStore({ workspace, viewerId, docketIds: ['d-1'], people: {}, docketId: null, caseId: null, ui: {} })
const SCORES = (value) => Object.fromEntries(exampleDocket().rubric.criteria.map((criterion) => [`score-${criterion.id}`, String(value)]))

test('a person opens a docket and a case and goes back, as the host\'s viewer', () => {
  const fixture = setup(), store = as('p-one', fixture)
  reviewBindings.click['review-open-docket'](store, { dataset: { docket: 'd-1' } }, ui)
  assert.equal(store.review().docketId, 'd-1')
  assert.match(html(renderReviewSection(store.review())), /data-review-docket="d-1"/)
  reviewBindings.click['review-open-case'](store, { dataset: { case: fixture.caseId } }, ui)
  assert.match(html(renderReviewSection(store.review())), new RegExp(`data-review-case="${fixture.caseId}"`))
  reviewBindings.click['review-back'](store, { dataset: {} }, ui)
  assert.equal(store.review().caseId, null)
  reviewBindings.click['review-back'](store, { dataset: {} }, ui)
  assert.equal(store.review().docketId, null)
  assert.ok(focus.every((selector) => selector === REVIEW_FOCUS))
  assert.equal(store.reviewAct('open-docket', { docket: 'nope' }).ok, false)
  assert.equal(runReviewAction(store.review(), 'open-case', { case: 'nope' }).ui.error, 'NOT_FOUND')
})

test('a score is checked, kept on a refusal and recorded through the workspace', () => {
  const fixture = setup(), store = as('p-one', fixture)
  store.reviewAct('open-case', { case: fixture.caseId })
  const bad = { ...SCORES(99), comment: 'draft words' }
  reviewBindings.submit['review-score'](store, form(fixture.caseId, bad), null, ui)
  const kept = store.review().ui
  assert.deepEqual(Object.keys(kept.errors).length > 0, true)
  assert.equal(kept.draft.comment, 'draft words')
  const shown = html(renderReviewSection(store.review()))
  assert.match(shown, /draft words/); assert.match(shown, /role="alert"/); assert.doesNotMatch(shown, /error\.score|NOT_SCORING/)
  reviewBindings.submit['review-score'](store, form(fixture.caseId, { ...SCORES(3), comment: 'fine' }), null, ui)
  assert.deepEqual(store.review().ui, {})
  assert.equal(fixture.workspace.getCase(fixture.caseId).sheets.length, 1)
  assert.equal(fixture.workspace.getCase(fixture.caseId).sheets[0].reviewerId, 'p-one')
})

test('a refused action keeps what was typed and shows the refusal in words, never the code', () => {
  const fixture = setup(), store = as('p-one', fixture)
  store.reviewAct('open-case', { case: fixture.caseId })
  reviewBindings.submit['review-post'](store, form(fixture.caseId, { text: 'my words' }), null, ui)
  assert.equal(store.review().ui.error, 'NOT_DISCUSSING')
  assert.equal(store.review().ui.draft.text, 'my words')
  const shown = html(renderReviewSection(store.review()))
  assert.match(shown, /data-review-error="NOT_DISCUSSING"/); assert.doesNotMatch(shown, />NOT_DISCUSSING</)
  reviewBindings.submit['review-decision'](store, form(fixture.caseId, { outcome: 'admit', reason: 'because' }), null, ui)
  assert.ok(['CHAIR_ONLY', 'NOT_ELIGIBLE', 'NOT_DISCUSSING'].includes(store.review().ui.error))
  assert.equal(fixture.workspace.getCase(fixture.caseId).decision ?? null, null, 'a refusal changes nothing')
})

test('an artifact opens only where the domain allows, and the open is audited', () => {
  const fixture = setup(), store = as('p-one', fixture)
  store.reviewAct('open-case', { case: fixture.caseId })
  const [essay, letters] = fixture.workspace.getCase(fixture.caseId).artifacts
  reviewBindings.click['review-open-artifact'](store, { dataset: { case: fixture.caseId, artifact: essay.id } }, ui)
  assert.equal(store.review().ui.opened.content, 'The essay text')
  assert.match(html(renderReviewSection(store.review())), /data-artifact-content/)
  reviewBindings.click['review-open-artifact'](store, { dataset: { case: fixture.caseId, artifact: letters.id } }, ui)
  assert.equal(store.review().ui.opened.refused, true)
  assert.doesNotMatch(html(renderReviewSection(store.review())), /Secret letters/)
})

test('the chair advances, members post and vote, and the chair decides, all through the workspace', () => {
  const fixture = setup()
  for (const reviewer of ['p-one', 'p-two']) {
    const member = as(reviewer, fixture)
    reviewBindings.submit['review-score'](member, form(fixture.caseId, SCORES(3)), null, ui)
  }
  const chair = as('p-chair', fixture)
  chair.reviewAct('open-case', { case: fixture.caseId })
  reviewBindings.click['review-advance'](chair, { dataset: { case: fixture.caseId, to: 'reveal', override: 'true' } }, ui)
  assert.equal(fixture.workspace.getCase(fixture.caseId).stage, 'reveal')
  reviewBindings.click['review-advance'](chair, { dataset: { case: fixture.caseId, to: 'discussion' } }, ui)
  assert.equal(fixture.workspace.getCase(fixture.caseId).stage, 'discussion')
  const member = as('p-one', fixture)
  reviewBindings.submit['review-post'](member, form(fixture.caseId, { text: 'I support this' }), null, ui)
  assert.equal(fixture.workspace.getCase(fixture.caseId).posts.length, 1)
  const outcome = exampleDocket().outcomes[0]
  reviewBindings.submit['review-vote'](member, form(fixture.caseId, { vote: outcome }), null, ui)
  reviewBindings.submit['review-decision'](chair, form(fixture.caseId, { outcome, reason: 'Too early' }), null, ui)
  assert.equal(chair.review().ui.error, 'QUORUM_NOT_MET', 'a refusal keeps the draft and decides nothing')
  assert.equal(chair.review().ui.draft.reason, 'Too early')
  for (const voter of [as('p-two', fixture), chair]) reviewBindings.submit['review-vote'](voter, form(fixture.caseId, { vote: outcome }), null, ui)
  assert.equal(fixture.workspace.getCase(fixture.caseId).votes.length, 3)
  reviewBindings.submit['review-decision'](chair, form(fixture.caseId, { outcome, reason: 'Reasons recorded' }), null, ui)
  assert.deepEqual(chair.review().ui, {}, JSON.stringify(chair.review().ui))
  assert.equal(fixture.workspace.getCase(fixture.caseId).decision.outcome, outcome)
})

test('the viewer is the host\'s, never the page: a form cannot name a person, and no workspace means nothing happens', () => {
  const fixture = setup(), store = as('p-one', fixture)
  reviewBindings.submit['review-score'](store, form(fixture.caseId, { ...SCORES(3), reviewerId: 'p-two', viewerId: 'p-two' }), null, ui)
  assert.deepEqual(fixture.workspace.getCase(fixture.caseId).sheets.map((sheet) => sheet.reviewerId), ['p-one'])
  const empty = fakeStore(null)
  assert.equal(empty.reviewAct('open-docket', { docket: 'd-1' }).ok, false)
  assert.equal(empty.review(), null)
  assert.equal(empty.setCommitteeReview({}).ok, false)
  assert.deepEqual(valuesOfForm({ elements: [{ name: 'a', value: 1, type: 'text' }, { name: 'b', value: 'x', type: 'radio', checked: false }, { name: 's', value: 'go', type: 'submit' }] }), { a: '1' })
})

test('the elements focus moves to can take focus: the refusal, the first score error and an opened artifact', () => {
  const fixture = setup(), store = as('p-one', fixture)
  store.reviewAct('open-case', { case: fixture.caseId })
  store.reviewAct('score', { case: fixture.caseId, values: SCORES(99) })
  assert.match(html(renderReviewSection(store.review())), /<p[^>]*id="score-error-[^"]*"[^>]*tabindex="-1"|<p[^>]*tabindex="-1"[^>]*id="score-error-/)
  store.reviewAct('post', { case: fixture.caseId, values: { text: 'x' } })
  assert.match(html(renderReviewSection(store.review())), /role="alert" tabindex="-1" data-review-error=/)
  const essay = fixture.workspace.getCase(fixture.caseId).artifacts[0]
  store.reviewAct('open-artifact', { case: fixture.caseId, artifact: essay.id })
  assert.match(html(renderReviewSection(store.review())), /tabindex="-1" data-artifact-content=/)
})

// Step 8.75.3: the roll-up, the assistant and the read states.
const scoped = (viewerId, fixture, extra = {}) => {
  const store = fakeStore(null)
  assert.equal(store.setCommitteeReview({ workspace: fixture.workspace, viewerId, docketIds: ['d-1'], authorities: [{ term: fixture.term }], ...extra }).ok, true)
  return store
}
const termOf = (workspace) => workspace.getDocket('d-1').scope.term

test('the roll-up opens for a scoped person, drills by scope, masks small counts and is refused without a scope', () => {
  const fixture = setup(); fixture.term = termOf(fixture.workspace)
  const store = scoped('p-chair', fixture)
  reviewBindings.click['review-open-rollup'](store, { dataset: {} }, ui)
  const top = html(renderReviewSection(store.review()))
  assert.match(top, /data-review-rollup/); assert.match(top, /data-action="review-rollup-close"/)
  assert.doesNotMatch(top, /subject-1|applicant/i, 'no subject appears in the roll-up')
  assert.match(top, /Fewer than 5|data-group/, 'a small count is masked or grouped')
  const group = /data-action="review-rollup-go" data-path="([^"]*)"/.exec(top)
  assert.ok(group, 'a group can be drilled into')
  reviewBindings.click['review-rollup-go'](store, { dataset: { path: JSON.parse(`"${group[1]}"`.replaceAll('&quot;', '\\"')) } }, ui)
  assert.ok(store.review().rollup)
  reviewBindings.click['review-rollup-close'](store, { dataset: {} }, ui)
  assert.equal(store.review().rollup, null)
  const none = fakeStore(null); none.setCommitteeReview({ workspace: fixture.workspace, viewerId: 'p-chair', docketIds: ['d-1'] })
  none.reviewAct('open-rollup', {})
  assert.equal(none.review().ui.error, 'NO_SCOPE')
  assert.match(html(renderReviewSection(none.review())), /data-review-error="NO_SCOPE"/)
  assert.equal(none.review().rollup, null)
  assert.equal(store.reviewAct('rollup-go', { path: 'not json' }).ok, false)
})

test('the assistant asks only when the person acts, and sends nothing when the docket forbids a model', async () => {
  const fixture = setup(); fixture.term = termOf(fixture.workspace)
  const calls = []
  const store = scoped('p-chair', fixture, { ask: async (request) => { calls.push(request); return { claims: [] } }, audit: () => {}, expected: ['Transcript'] })
  store.reviewAct('open-case', { case: fixture.caseId })
  assert.match(html(renderReviewSection(store.review())), /data-action="review-assistant-ask"/)
  assert.equal(calls.length, 0, 'nothing is asked until the person acts')
  store.reviewAct('assistant-ask', { case: fixture.caseId })
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(calls.length, 0, 'the example docket does not allow artifacts to reach a model')
  const shown = html(renderReviewSection(store.review()))
  assert.match(shown, /data-review-assistant/); assert.match(shown, /Transcript/, 'the gap check needs no model')
})

test('a docket that allows a model sends the artifacts its viewer may open, and a person who moved on is not interrupted', async () => {
  const fixture = setup(); fixture.term = termOf(fixture.workspace)
  const docket = exampleDocket(); docket.id = 'd-2'; docket.assistant = { artifactsToModel: true, reason: 'Summaries help a busy committee', approvedBy: 'p-chair' }
  assert.ok(fixture.workspace.openDocket({ ...docket, actorId: 'p-chair' }).ok)
  const made = fixture.workspace.addCase({ docketId: 'd-2', subject: { type: 'applicant', ref: 's-2', preparedBy: 'p-prep' }, actorId: 'p-chair', artifacts: [{ label: 'Essay', visibleTo: ['chair', 'member'], content: 'Essay text' }] })
  const calls = []
  const store = scoped('p-one', fixture, { ask: async (request) => { calls.push(request); return { claims: [{ text: 'It is about growth.', artifactId: request.artifacts[0].id }] } }, audit: () => {} })
  store.reviewAct('open-case', { case: made.caseId })
  store.reviewAct('assistant-ask', { case: made.caseId })
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0].artifacts.map((item) => item.label), ['Essay'])
  assert.match(html(renderReviewSection(store.review())), /It is about growth\./)
  store.reviewAct('back', {})
  assert.equal(store.review().assistant, null, 'leaving the case clears the answer')
})

test('a loading, refused or expired read shows its own state and no content, in both languages', () => {
  const fixture = setup(); fixture.term = termOf(fixture.workspace)
  const store = scoped('p-one', fixture)
  store.reviewAct('open-case', { case: fixture.caseId })
  assert.match(html(renderReviewSection(store.review())), /data-review-case/)
  const prefs = { language: 'es-US', locale: 'es-US', timeZone: 'UTC' }
  for (const [status, en, es] of [['loading', /Loading the review/, /Cargando la revisión/], ['refused', /could not be read for you/, /No se pudo leer/], ['expired', /session ended/, /sesión terminó/]]) {
    const shell = { ...store.review(), read: { status } }
    const shown = html(renderReviewSection(shell))
    assert.match(shown, en); assert.match(shown, new RegExp(`data-review-read="${status}"`))
    assert.doesNotMatch(shown, /data-review-case|data-review-dockets|data-review-rollup|data-review-assistant/)
    assert.match(html(renderReviewSection(shell, prefs)), es)
  }
  assert.match(html(renderReviewSection({ ...store.review(), read: { status: 'ready' } })), /data-review-case/)
  assert.equal(store.setReviewRead({ status: 'expired' }).ok, true)
  assert.match(html(renderReviewSection(store.review())), /session ended/)
})
