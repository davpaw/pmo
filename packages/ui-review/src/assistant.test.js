import assert from 'node:assert/strict'
import test from 'node:test'
import { createReviewWorkspace } from '@highered/review-workspace'
import { toHtml } from '@highered/shared-ui'
import { exampleDocket } from '../../../src/contracts/review-workspace.js'
import { ASSISTANT_ACTION, assistCase, assistantInput, renderAssistant } from './index.js'

// Step 4.8.9: the assistant inside a case suggests nothing, decides nothing, and sees only what the viewer sees.
const EN = { language: 'en-US', locale: 'en-US', timeZone: 'UTC' }
const ES = { language: 'es-US', locale: 'es-US', timeZone: 'UTC' }
const html = (value) => toHtml(value)

const setup = () => {
  let n = 0
  const ws = createReviewWorkspace({ now: () => '2026-12-11T10:00:00.000Z', newId: (kind) => `${kind}-${++n}` })
  const docket = exampleDocket(); docket.id = 'd-1'
  assert.ok(ws.openDocket({ ...docket, actorId: 'p-chair' }).ok)
  const made = ws.addCase({
    docketId: 'd-1', subject: { type: 'applicant', ref: 'subject-1', preparedBy: 'p-prep' }, actorId: 'p-chair',
    artifacts: [
      { label: 'Essay', visibleTo: ['chair', 'member'], content: 'Wrote about <b>robotics</b> club.' },
      { label: 'Transcript', visibleTo: ['chair', 'member'], content: 'GPA 3.8 in the sciences.' },
      { label: 'Letters', visibleTo: ['chair'], content: 'Secret letters text' },
    ],
  })
  assert.ok(made.ok)
  const caseId = made.caseId
  const to = (stages) => { for (const s of stages) assert.ok(ws.advance(caseId, s, { actorId: 'p-chair', chairOverride: true }).ok, s) }
  to(['assignment', 'scoring'])
  return { ws, caseId, to, docket }
}
const artifactIds = (ws, caseId) => Object.fromEntries(ws.getCase(caseId).artifacts.map((a) => [a.label, a.id]))
const permit = { allowRestricted: true }

test('the summary labels every claim with its artifact, drops what has no source or reads as advice, and is audited without content', async () => {
  const { ws, caseId } = setup()
  const ids = artifactIds(ws, caseId)
  const audits = []
  let seen
  const ask = async (request) => {
    seen = request
    return { claims: [
      { text: 'The essay is about a robotics club.', artifactId: ids.Essay },
      { text: 'GPA is 3.8.', artifactId: ids.Transcript },
      { text: 'Nothing here is tied to a document.', artifactId: 'artifact-nope' },
      { text: 'I recommend admit for this applicant.', artifactId: ids.Essay },
      { text: 'This file deserves a 5 out of 5.', artifactId: ids.Transcript },
      { text: 'Secret letters text says glowing things.', artifactId: ids.Letters },
    ] }
  }
  const answer = await assistCase({ workspace: ws, caseId, viewerId: 'p-one', ask, audit: (entry) => audits.push(entry), expected: ['Essay', 'Transcript', 'Letters', 'Recommendation'], ...permit })
  assert.equal(answer.ok, true)
  assert.deepEqual(answer.summary.claims.map((c) => [c.artifactLabel, c.text]), [['Essay', 'The essay is about a robotics club.'], ['Transcript', 'GPA is 3.8.']])
  assert.equal(answer.summary.dropped, 4, 'no source, two pieces of advice and a document the role may not open')
  assert.deepEqual(seen.artifacts.map((a) => a.label), ['Essay', 'Transcript'], 'the Letters artifact is not visible to a member, so it was never opened or sent')
  assert.doesNotMatch(JSON.stringify(seen), /Secret letters/)
  assert.match(seen.instructions, /Do not suggest a score/)
  assert.deepEqual(answer.gaps, ['Recommendation'], 'gaps are the expected documents the case does not hold; Letters is held but a member cannot open it')
  assert.equal(answer.unavailable, 1)
  assert.equal(audits.length, 1)
  assert.equal(audits[0].action, ASSISTANT_ACTION)
  assert.deepEqual(audits[0].artifactIds, [ids.Essay, ids.Transcript])
  assert.doesNotMatch(JSON.stringify(audits), /robotics|GPA|Secret/, 'the audit record holds no case content')
  const logged = ws.entries().map((e) => e.action)
  assert.equal(logged.filter((a) => a === 'review.artifact-opened').length, 2, 'the workspace logs each artifact it opened for the assistant')
})

test('the chair sees an artifact members cannot, and score disagreement only after the reveal', async () => {
  const { ws, caseId, to } = setup()
  const ids = artifactIds(ws, caseId)
  const ask = async (request) => ({ claims: request.artifacts.map((a) => ({ text: `${a.label} was read.`, artifactId: a.id })) })
  assert.ok(ws.submitScore(caseId, { reviewerId: 'p-chair', scores: { preparation: 5, fit: 3 } }).ok)
  assert.ok(ws.submitScore(caseId, { reviewerId: 'p-one', scores: { preparation: 2, fit: 3 } }).ok)
  assert.ok(ws.submitScore(caseId, { reviewerId: 'p-two', scores: { preparation: 3, fit: 3 } }).ok)
  const criteria = ws.getDocket('d-1').rubric.criteria
  const before = await assistCase({ workspace: ws, caseId, viewerId: 'p-chair', ask, criteria, ...permit })
  assert.equal(before.disagreement, null, 'not before the reveal')
  assert.equal(before.summary.claims.some((c) => c.artifactId === ids.Letters), true)
  to(['reveal'])
  const chair = await assistCase({ workspace: ws, caseId, viewerId: 'p-chair', ask, criteria, ...permit })
  assert.deepEqual(chair.disagreement, [{ id: 'preparation', label: 'Academic preparation', low: 2, high: 5 }])
  const member = await assistCase({ workspace: ws, caseId, viewerId: 'p-one', ask, criteria, ...permit })
  assert.equal(member.disagreement, null, 'a member does not get the disagreement list')
})

test('the assistant is unavailable to the preparer, a recused reviewer, a stranger and when no model is permitted', async () => {
  const { ws, caseId } = setup()
  let asked = 0
  const ask = async () => { asked += 1; return { claims: [] } }
  const audits = []
  for (const viewer of ['p-prep', 'p-stranger']) {
    const refused = await assistCase({ workspace: ws, caseId, viewerId: viewer, ask, audit: (e) => audits.push(e), ...permit })
    assert.deepEqual(refused, { ok: false, code: 'NOT_ALLOWED' }, viewer)
  }
  assert.ok(ws.recuse(caseId, { personId: 'p-two', reason: 'conflict of interest', actorId: 'p-chair' }).ok)
  assert.deepEqual(await assistCase({ workspace: ws, caseId, viewerId: 'p-two', ask, ...permit }), { ok: false, code: 'NOT_ELIGIBLE' })
  assert.deepEqual(assistantInput(ws, 'case-missing', 'p-one'), { ok: false, code: 'NOT_FOUND' })
  assert.equal(asked, 0, 'the model was never asked')
  assert.equal(audits.length, 2)
  assert.ok(audits.every((e) => e.outcome === 'refused'))

  // artifact content is a restricted field (G-006): without the host's explicit permission nothing is opened or sent
  const noPermit = await assistCase({ workspace: ws, caseId, viewerId: 'p-one', ask, expected: ['Essay', 'Recommendation'] })
  assert.deepEqual(noPermit.summary, { ok: false, code: 'MODEL_NOT_PERMITTED' })
  assert.deepEqual(noPermit.gaps, ['Recommendation'], 'the checks still work')
  assert.equal(asked, 0)
  assert.equal(ws.entries().some((e) => e.action === 'review.artifact-opened'), false, 'no artifact was opened for the assistant')
  const offline = await assistCase({ workspace: ws, caseId, viewerId: 'p-one', ...permit })
  assert.deepEqual(offline.summary, { ok: false, code: 'ASSISTANT_OFFLINE' })
  const failing = await assistCase({ workspace: ws, caseId, viewerId: 'p-one', ask: async () => { throw new Error('boom') }, ...permit })
  assert.deepEqual(failing.summary, { ok: false, code: 'ASSISTANT_FAILED' })
  const checksOnly = await assistCase({ workspace: ws, caseId, viewerId: 'p-one', ask, summarize: false, ...permit })
  assert.equal(checksOnly.summary, null)
  assert.equal(asked, 0)
})

test('the assistant section asks only when the person acts, shows sources and notices, and reads the same in Spanish', async () => {
  const { ws, caseId } = setup()
  const ids = artifactIds(ws, caseId)
  const idle = html(renderAssistant(null, EN, { caseId }))
  assert.match(idle, /data-action="review-assistant-ask"/)
  assert.match(idle, /does not suggest scores or decisions/)
  const answer = await assistCase({ workspace: ws, caseId, viewerId: 'p-one', ask: async () => ({ claims: [{ text: 'It is <i>about</i> robotics.', artifactId: ids.Essay }] }), expected: ['Recommendation'], ...permit })
  const shown = html(renderAssistant(answer, EN, { caseId }))
  assert.match(shown, /Written by an assistant/)
  assert.match(shown, /data-action="review-open-artifact"/)
  assert.match(shown, /It is &lt;i&gt;about&lt;\/i&gt; robotics\./)
  assert.doesNotMatch(shown, /<i>about/)
  assert.match(shown, /Missing documents/)
  assert.match(shown, /Recommendation/)
  assert.match(shown, /not available to your role and was not used/)
  const es = html(renderAssistant(answer, ES, { caseId }))
  assert.doesNotMatch(es, /Missing documents/)
  assert.match(es, /Documentos que faltan/)
  assert.match(html(renderAssistant({ ok: false, code: 'NOT_ALLOWED' }, EN)), /not available to you/)
  assert.match(html(renderAssistant({ ok: true, gaps: [], unavailable: 0, disagreement: null, summary: { ok: false, code: 'MODEL_NOT_PERMITTED' } }, EN)), /not permitted for this review/)
  assert.match(html(renderAssistant({ ok: true, gaps: [], unavailable: 0, disagreement: [{ id: 'fit', label: 'Fit', low: 1, high: 4 }], summary: null }, ES)), /Fit: las calificaciones van de 1 a 4/)
})
