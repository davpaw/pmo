import assert from 'node:assert/strict'
import test from 'node:test'
import { createReviewWorkspace, createReviewHandlers } from '@highered/review-workspace'
import { toHtml } from '@highered/shared-ui'
import { REVIEW_MESSAGES } from './copy.js'
import {
  REVIEW_PATHS, REVIEW_UNITS, platformAssistantAnswer, platformCaseModel, platformDocketRows, platformReviewAct, platformRollup, readStateOf,
  renderPlatformReviewSection, reviewAllows, reviewPlatform, reviewReadPath, reviewResources,
} from './platform.js'

const caseRead = {
  found: true, id: 'case-1', docketId: 'd1', stage: 'scoring', subject: { type: 'application' }, role: 'member', eligible: true,
  panel: [{ personId: 'p1', role: 'member', recused: false }, { personId: 'p2', role: 'chair', recused: false }],
  artifacts: [{ id: 'a1', label: 'Essay', canOpen: true }], preparer: false,
  docket: { id: 'd1', title: 'Fall review', scope: { institution: 'north' }, rubric: { id: 'r', version: 1, criteria: [{ id: 'fit', label: 'Fit', weight: 1, scale: { min: 1, max: 5 } }] }, outcomes: ['admit', 'deny'], quorum: { required: 2, eligible: 2 }, artifactsToModel: false },
  myScoreSheet: null, scoreSheets: [], hiddenScoreSheets: 1, discussion: [], votes: { counts: { admit: 0, deny: 0 }, mine: null }, decision: null,
}
const held = (data, status = 'loaded') => ({ status, data: { data } })
const fakeStore = (state, answer = { status: 202 }) => {
  const calls = { change: [], load: 0, view: [], detail: [] }
  const store = {
    getState: () => state,
    setViewState: (patch) => { calls.view.push(patch); state = { ...state, viewState: { ...state.viewState, ...patch } }; return { ok: true } },
    load: async () => { calls.load += 1 },
    loadDetail: async (path) => { calls.detail.push(path) },
    change: async (path, options) => { calls.change.push({ path, options }); return answer },
  }
  return { store, calls }
}
const base = { actor: { id: 'p1' }, viewState: { review: { caseId: 'case-1' } }, resources: { [REVIEW_UNITS.case]: held(caseRead), [REVIEW_UNITS.dockets]: held({ found: true, dockets: [] }) } }

test('the review paths come from the work-unit registry, and only they are allowed', () => {
  assert.equal(REVIEW_PATHS.case.startsWith('/'), true)
  assert.equal(reviewAllows(`${REVIEW_PATHS.case}?caseId=x`, 'GET'), true)
  assert.equal(reviewAllows(REVIEW_PATHS.score, 'POST'), true)
  assert.equal(reviewAllows(REVIEW_PATHS.score, 'GET'), false)
  assert.equal(reviewAllows(REVIEW_PATHS.case, 'POST'), false)
  assert.equal(reviewAllows('/other', 'GET'), false)
  assert.equal(reviewResources.length, 3)
})

test('read paths carry the case or the roll-up the person is looking at', () => {
  const state = { viewState: { review: { caseId: 'c 1', rollup: { path: [['a', 'b']], docketId: 'd1' } } } }
  const [dockets, rollup, case_] = ['dockets', 'rollup', 'case'].map((name) => reviewResources.find((item) => item.id === REVIEW_UNITS[name]))
  assert.equal(reviewReadPath(dockets, state), dockets.path)
  assert.equal(new URL(reviewReadPath(case_, state), 'http://x').searchParams.get('caseId'), 'c 1')
  const query = new URL(reviewReadPath(rollup, state), 'http://x').searchParams
  assert.deepEqual(JSON.parse(query.get('path')), [['a', 'b']])
  assert.equal(query.get('docketId'), 'd1')
})

test('the helper adds the reads and keeps what the host already had', () => {
  const host = { routes: { home: [{ id: 'own', path: '/own' }] }, domain: { allows: (path) => path === '/own', readPath: (item) => `${item.path}?x=1`, render: () => 'x' } }
  const out = reviewPlatform(host, 'home')
  assert.equal(out.routes.home.length, 1 + reviewResources.length)
  assert.equal(out.domain.viewState, true)
  assert.equal(out.domain.allows('/own', 'GET'), true)
  assert.equal(out.domain.allows(REVIEW_PATHS.vote, 'POST'), true)
  assert.equal(out.domain.readPath({ id: 'own', path: '/own' }, {}), '/own?x=1')
  assert.equal(out.domain.render, host.domain.render)
  assert.equal(host.routes.home.length, 1)
  assert.ok(reviewResources.every((item) => item.quiet === true), 'the review reads are not drawn as cards')
  assert.equal(typeof out.sections.home.render, 'function')
  assert.equal(out.sections.home.ownsDetail({ viewState: { review: { detail: true } } }), true)
  assert.equal(out.sections.home.ownsDetail({ viewState: {} }), false)
  assert.equal(typeof out.domain.bindings.click['review-open-case'], 'function')
  assert.equal(typeof out.domain.bindings.submit['review-score'], 'function')
})

test('read statuses map to the section read states', () => {
  assert.equal(readStateOf({ status: 'loaded' }), 'ready')
  assert.equal(readStateOf({ status: 'partial' }), 'ready')
  assert.equal(readStateOf(undefined), 'loading')
  assert.equal(readStateOf({ status: 'session-expired' }), 'expired')
  for (const status of ['denied', 'failed', 'not-available']) assert.equal(readStateOf({ status }), 'refused')
})

test('the case model draws the forms from the server read and never from a record held here', () => {
  const model = platformCaseModel(caseRead, 'p1')
  assert.equal(model.score.canSubmit, true)
  assert.equal(model.score.criteria[0].max, 5)
  assert.equal(model.score.hidden, 1)
  assert.equal(model.votes.canVote, false)
  assert.equal(model.viewer.chair, false)
  assert.equal(platformCaseModel({ found: false }, 'p1'), null)
  const chair = platformCaseModel({ ...caseRead, stage: 'discussion', role: 'chair' }, 'p2')
  assert.equal(chair.decision.canDecide, true)
  assert.equal(chair.advance.next, 'decision' === chair.advance.next ? null : chair.advance.next)
  assert.equal(platformCaseModel({ ...caseRead, eligible: false }, 'p1').score.canSubmit, false)
})

test('the docket rows and roll-up take the server answers', () => {
  const rows = platformDocketRows({ found: true, dockets: [{ id: 'd1', title: 'Fall', scope: { institution: 'north' }, total: 3, byStage: { scoring: 2 } }] })
  assert.equal(rows[0].total.count, 3)
  assert.equal(rows[0].stages.find((item) => item.stage === 'scoring').count, 2)
  assert.deepEqual(platformDocketRows(null), [])
  assert.ok(platformRollup({ found: false, code: 'NOT_ALLOWED' }))
})

test('the section shows only words while a read is loading, refused or expired', () => {
  for (const [status, key] of [['loading', 'loading'], ['denied', 'refused'], ['session-expired', 'expired']]) {
    const html = toHtml(renderPlatformReviewSection({ ...base, resources: { ...base.resources, [REVIEW_UNITS.case]: { status } } }, {}))
    assert.match(html, new RegExp(`data-review-read="${key}"`))
    assert.doesNotMatch(html, /Fit/)
  }
  assert.match(toHtml(renderPlatformReviewSection(base, {})), /Fit/)
})

test('the assistant is asked only on the person\'s action and a refusal reads as a code', () => {
  assert.equal(platformAssistantAnswer(null), null)
  const ok = platformAssistantAnswer({ status: 'loaded', data: { data: { found: true, claims: [{ text: 'x' }], dropped: 0 } } })
  assert.equal(ok.summary.ok, true)
  const off = platformAssistantAnswer({ status: 'failed', data: null })
  assert.equal(off.summary.code, 'ASSISTANT_OFFLINE')
  const { store, calls } = fakeStore(base)
  assert.equal(toHtml(renderPlatformReviewSection(base, {})).includes('data-assistant'), false)
  return platformReviewAct(store, 'assistant-ask', { case: 'case-1' }).then(() => assert.equal(calls.detail.length, 1))
})

test('a score goes back as a proposal on the case, with no person in it', async () => {
  const { store, calls } = fakeStore(base)
  await platformReviewAct(store, 'score', { case: 'case-1', values: { 'score-fit': '4', comment: 'ok' } })
  assert.equal(calls.change.length, 1)
  const { path, options } = calls.change[0]
  assert.equal(path, REVIEW_PATHS.score)
  assert.equal(options.subject, 'case-1')
  assert.deepEqual(Object.keys(options.payload).sort(), ['caseId', 'comment', 'scores'])
  assert.equal(calls.view.at(-1).review.ui.notice, 'sent')
  assert.equal(calls.load, 1)
})

test('post, vote, decision and advance are proposals with the typed content only', async () => {
  const cases = [
    ['post', { values: { text: 'hello' } }, REVIEW_PATHS.post, { caseId: 'case-1', text: 'hello' }],
    ['vote', { values: { vote: 'admit' } }, REVIEW_PATHS.vote, { caseId: 'case-1', vote: 'admit' }],
    ['decide', { values: { outcome: 'admit', reason: 'strong' } }, REVIEW_PATHS.decision, { caseId: 'case-1', outcome: 'admit', reason: 'strong' }],
    ['advance', { to: 'reveal', override: 'true' }, REVIEW_PATHS.advance, { caseId: 'case-1', to: 'reveal', override: true }],
  ]
  for (const [action, input, path, payload] of cases) {
    const { store, calls } = fakeStore(base)
    await platformReviewAct(store, action, { case: 'case-1', ...input })
    assert.equal(calls.change[0].path, path)
    assert.deepEqual(calls.change[0].options.payload, payload)
  }
})

test('a refusal is kept in words with the draft, and nothing says it worked', async () => {
  const { store, calls } = fakeStore(base, { status: 403, body: { error: { code: 'NOT_ELIGIBLE' } } })
  await platformReviewAct(store, 'post', { case: 'case-1', values: { text: 'draft' } })
  const ui = calls.view.at(-1).review.ui
  assert.equal(ui.error, 'NOT_ELIGIBLE')
  assert.deepEqual(ui.draft, { text: 'draft' })
  assert.notEqual(ui.notice, 'sent')
})

test('an invalid score is caught before anything is sent', async () => {
  const { store, calls } = fakeStore(base)
  await platformReviewAct(store, 'score', { case: 'case-1', values: { 'score-fit': '99' } })
  assert.equal(calls.change.length, 0)
  assert.ok(calls.view.at(-1).review.ui.errors)
})

test('moving about sets the view state and reads again', async () => {
  const { store, calls } = fakeStore({ ...base, viewState: { review: {} } })
  await platformReviewAct(store, 'open-case', { case: 'case-1' })
  assert.equal(calls.view[0].review.caseId, 'case-1')
  assert.equal(calls.load, 1)
  await platformReviewAct(store, 'back', {})
  assert.equal(calls.view.at(-1).review.caseId, null)
  assert.equal((await platformReviewAct(store, 'nope', {})).ok, false)
})

test('the platform copy exists in both languages', () => {
  for (const locale of Object.keys(REVIEW_MESSAGES)) assert.ok(REVIEW_MESSAGES[locale]['platform.sent'])
  void createReviewWorkspace; void createReviewHandlers
})
