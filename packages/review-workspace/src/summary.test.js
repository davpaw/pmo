import assert from 'node:assert/strict'
import test from 'node:test'
import { artifactsMayReachModel, exampleDocket, validateDocket } from '../../../src/contracts/review-workspace.js'
import { REVIEW_UNIT_IDS, createCaseSummary, createReviewHandlers, createReviewWorkspace } from './index.js'

// Step 4.8.14: artifacts reach a model only for a docket that opted in, only those the viewer may open, only through the server's complete.
const OPT_IN = { artifactsToModel: true, reason: 'Panel asked for summaries of long files', approvedBy: 'p-director' }
const setup = ({ assistant } = {}) => {
  let n = 0
  const ws = createReviewWorkspace({ now: () => '2026-12-11T10:00:00.000Z', newId: (kind) => `${kind}-${++n}` })
  const docket = exampleDocket(); docket.id = 'd-1'
  const opened = ws.openDocket({ ...docket, ...(assistant === undefined ? {} : { assistant }), actorId: 'p-chair' })
  assert.ok(opened.ok, JSON.stringify(opened))
  const made = ws.addCase({ docketId: 'd-1', subject: { type: 'applicant', ref: 'subject-1', preparedBy: 'p-prep' }, actorId: 'p-chair', artifacts: [
    { label: 'Essay', visibleTo: ['chair', 'member'], content: 'About robotics.' },
    { label: 'Letters', visibleTo: ['chair'], content: 'Secret letters' },
  ] })
  assert.ok(made.ok)
  return { ws, caseId: made.caseId }
}
const idsOf = (ws, caseId) => Object.fromEntries(ws.getCase(caseId).artifacts.map((a) => [a.label, a.id]))

test('a docket opts in with a reason and an approver, or the setting is refused; the default is no model', () => {
  assert.equal(artifactsMayReachModel(exampleDocket()), false)
  assert.equal(artifactsMayReachModel({ assistant: OPT_IN }), true)
  assert.equal(artifactsMayReachModel({ assistant: { ...OPT_IN, reason: 'short' } }), false)
  const problems = (assistant) => validateDocket({ ...exampleDocket(), assistant }).map((p) => p.code)
  assert.deepEqual(problems(OPT_IN), [])
  assert.deepEqual(problems({ artifactsToModel: true }), ['ASSISTANT_REASON_REQUIRED'])
  assert.deepEqual(problems({ artifactsToModel: 'yes' }), ['ASSISTANT_INVALID'])
  assert.deepEqual(problems({ artifactsToModel: false }), [])
  const ws = createReviewWorkspace({ now: () => '2026-12-11T10:00:00.000Z' })
  const refused = ws.openDocket({ ...exampleDocket(), assistant: { artifactsToModel: true }, actorId: 'p-chair' })
  assert.equal(refused.ok, false)
  const { ws: open } = setup({ assistant: OPT_IN })
  assert.ok(open.entries().some((e) => e.action === 'review.assistant-artifacts-allowed'), 'the opt-in is written to the ledger')
})

test('without an opt-in nothing is opened and the model is never asked', async () => {
  const { ws, caseId } = setup()
  let asked = 0
  const audits = []
  const summary = createCaseSummary(ws, { complete: async () => { asked += 1; return { claims: [] } }, audit: (e) => audits.push(e) })
  assert.deepEqual(await summary.summarize({ caseId, viewerId: 'p-one' }), { ok: false, code: 'MODEL_NOT_PERMITTED' })
  assert.equal(asked, 0)
  assert.equal(ws.entries().some((e) => e.action === 'review.artifact-opened'), false)
  assert.deepEqual(audits.map((a) => a.outcome), ['not-permitted'])
})

test('with an opt-in only the artifacts the viewer may open are sent, and claims need a source and no advice', async () => {
  const { ws, caseId } = setup({ assistant: OPT_IN })
  const ids = idsOf(ws, caseId)
  const audits = []
  let seen
  const complete = async (request) => { seen = request; return { claims: [
    { text: 'The essay is about robotics.', artifactId: ids.Essay },
    { text: 'No source here.', artifactId: 'artifact-nope' },
    { text: 'I recommend admit for this applicant.', artifactId: ids.Essay },
    { text: 'Secret letters are glowing.', artifactId: ids.Letters },
  ] } }
  const summary = createCaseSummary(ws, { complete, audit: (e) => audits.push(e) })
  const member = await summary.summarize({ caseId, viewerId: 'p-one' })
  assert.deepEqual(seen.artifacts.map((a) => a.label), ['Essay'], 'the chair-only Letters never left the workspace')
  assert.deepEqual(member, { ok: true, claims: [{ text: 'The essay is about robotics.', artifactId: ids.Essay, artifactLabel: 'Essay' }], dropped: 3, unavailable: 1 })
  assert.deepEqual(Object.keys(seen).sort(), ['artifacts', 'instructions', 'kind'], 'nothing else about the case is sent')
  assert.deepEqual(seen.artifacts.map((a) => Object.keys(a).sort()), [['content', 'id', 'label']])
  assert.doesNotMatch(JSON.stringify(seen.artifacts), /Secret letters|p-prep|subject-1/)
  await summary.summarize({ caseId, viewerId: 'p-chair' })
  assert.deepEqual(seen.artifacts.map((a) => a.label), ['Essay', 'Letters'], 'the chair may open both')
  assert.ok(audits.every((a) => a.action === 'review.assistant-summary'))
  assert.doesNotMatch(JSON.stringify(audits), /robotics|Secret/, 'the audit holds ids and counts only')
  assert.equal(ws.entries().filter((e) => e.action === 'review.artifact-opened').length, 3, 'the workspace logs each open')
})

test('the preparer, a stranger and a recused reviewer get nothing, and a failing model is a refusal not a crash', async () => {
  const { ws, caseId } = setup({ assistant: OPT_IN })
  let asked = 0
  const summary = createCaseSummary(ws, { complete: async () => { asked += 1; throw new Error('down') } })
  assert.deepEqual(await summary.summarize({ caseId, viewerId: 'p-prep' }), { ok: false, code: 'NOT_ALLOWED' })
  assert.deepEqual(await summary.summarize({ caseId, viewerId: 'p-stranger' }), { ok: false, code: 'NOT_ALLOWED' })
  assert.deepEqual(await summary.summarize({ caseId: 'case-missing', viewerId: 'p-one' }), { ok: false, code: 'NOT_FOUND' })
  assert.deepEqual(await summary.summarize({ caseId, viewerId: ' ' }), { ok: false, code: 'ACTOR_REQUIRED' })
  assert.ok(ws.recuse(caseId, { personId: 'p-two', reason: 'conflict of interest', actorId: 'p-chair' }).ok)
  assert.deepEqual(await summary.summarize({ caseId, viewerId: 'p-two' }), { ok: false, code: 'NOT_ELIGIBLE' })
  assert.equal(asked, 0)
  assert.deepEqual(await summary.summarize({ caseId, viewerId: 'p-one' }), { ok: false, code: 'ASSISTANT_FAILED' })
  assert.deepEqual(await createCaseSummary(ws, {}).summarize({ caseId, viewerId: 'p-one' }), { ok: false, code: 'ASSISTANT_OFFLINE' })
})

test('the summary read acts only as the signed-in actor and exists only where a summary service was given', async () => {
  const { ws, caseId } = setup({ assistant: OPT_IN })
  assert.equal(REVIEW_UNIT_IDS.caseSummary in createReviewHandlers(ws).readHandlers, false)
  const handlers = createReviewHandlers(ws, { summary: createCaseSummary(ws, { complete: async (request) => ({ claims: [{ text: 'It covers robotics.', artifactId: request.artifacts[0].id }] }) }) }).readHandlers
  const read = handlers[REVIEW_UNIT_IDS.caseSummary]
  const done = await read({ actor: { id: 'p-one' }, query: { caseId } })
  assert.equal(done.found, true)
  assert.equal(done.claims.length, 1)
  assert.deepEqual(await read({ actor: { id: 'p-stranger' }, query: { caseId, viewerId: 'p-one' } }), { ok: false, code: 'NOT_ALLOWED' }, 'a viewer named in the query is ignored')
  assert.deepEqual(await read({ actor: {}, query: { caseId } }), { ok: false, code: 'ACTOR_REQUIRED' })
  assert.equal((await read({ actor: { id: 'p-one' }, query: {} })).found, false)
  assert.equal((await read({ actor: { id: 'p-one' }, query: { caseId: 'nope' } })).found, false)
})
