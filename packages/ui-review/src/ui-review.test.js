import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import { createReviewWorkspace } from '@highered/review-workspace'
import { toHtml } from '@highered/shared-ui'
import { exampleDocket } from '../../../src/contracts/review-workspace.js'
import { REVIEW_MESSAGES, artifactModel, caseModel, docketListModel, errorKey, renderCaseView, renderDocketList, renderReviewError, scoresFromForm } from './index.js'

const EN = { language: 'en-US', locale: 'en-US', timeZone: 'UTC' }
const ES = { language: 'es-US', locale: 'es-US', timeZone: 'UTC' }
const PEOPLE = { 'p-chair': 'Chair Person', 'p-one': 'Reviewer One', 'p-two': 'Reviewer Two', 'p-adv': 'Adviser' }
const html = (value) => toHtml(value)

const setup = ({ stage = 'scoring', extraCases = 0 } = {}) => {
  let n = 0
  const ws = createReviewWorkspace({ now: () => '2026-12-11T10:00:00.000Z', newId: (kind) => `${kind}-${++n}` })
  const docket = exampleDocket(); docket.id = 'd-1'
  const opened = ws.openDocket({ ...docket, actorId: 'p-chair' })
  assert.ok(opened.ok, JSON.stringify(opened))
  const made = ws.addCase({
    docketId: 'd-1', subject: { type: 'applicant', ref: 'subject-1', preparedBy: 'p-prep' }, actorId: 'p-chair',
    artifacts: [{ label: 'Essay <b>', visibleTo: ['chair', 'member'], content: 'The <script>x</script> essay' }, { label: 'Letters', visibleTo: ['chair'], content: 'Secret letters' }],
  })
  assert.ok(made.ok, JSON.stringify(made))
  for (let i = 0; i < extraCases; i += 1) ws.addCase({ docketId: 'd-1', subject: { type: 'applicant', ref: `s-${i}`, preparedBy: 'p-prep' }, actorId: 'p-chair' })
  const caseId = made.caseId
  const to = (stages) => { for (const s of stages) assert.ok(ws.advance(caseId, s, { actorId: 'p-chair', chairOverride: true }).ok, s) }
  if (stage !== 'intake') to(['assignment', 'scoring'])
  return { ws, caseId, to }
}

test('the docket list shows scope, progress and a translatable floor instead of a small count', () => {
  const { ws } = setup({ extraCases: 1 })
  const rows = docketListModel(ws, ['d-1', 'missing'])
  assert.equal(rows.length, 1)
  assert.equal(rows[0].total.few, true)
  const out = html(renderDocketList(rows, EN))
  assert.match(out, /Fewer than 5 cases/)
  assert.match(out, /Term: 2027-fall/)
  assert.match(out, /data-action="review-open-docket"/)
  assert.match(html(renderDocketList(rows, ES)), /Menos de 5 casos/)
  assert.match(html(renderDocketList([], EN)), /There are no dockets/)
})

test('a case renders its stage line, panel, quorum, rubric and escaped content', () => {
  const { ws, caseId } = setup()
  const model = caseModel(ws, caseId, 'p-one', { people: PEOPLE })
  const out = html(renderCaseView(model, EN))
  assert.match(out, /aria-current="step"/)
  assert.match(out, /Current stage: Scoring/)
  assert.match(out, /Reviewer One/)
  assert.match(out, /Quorum not met/)
  assert.match(out, /Academic preparation \(1 to 5, weight 2\)/)
  assert.match(out, /name="score-preparation"/)
  assert.match(out, /Essay &lt;b&gt;/)
  assert.doesNotMatch(out, /<b>|#[0-9a-fA-F]{3,8}\b|style=/)
})

test('artifact visibility comes from the domain: hidden artifacts show no content and every open is audited', () => {
  const { ws, caseId } = setup()
  const member = caseModel(ws, caseId, 'p-one')
  assert.deepEqual(member.artifacts.map((a) => a.canOpen), [true, false])
  const hiddenId = member.artifacts[1].id
  const hidden = html(renderCaseView(member, EN, { opened: { refused: true, id: hiddenId } }))
  assert.match(hidden, /Letters: not available to your role/)
  assert.doesNotMatch(hidden, /Secret letters/)
  assert.deepEqual(artifactModel(ws, caseId, hiddenId, 'p-one'), { ok: false, code: 'NOT_ALLOWED' })
  const opened = artifactModel(ws, caseId, member.artifacts[0].id, 'p-one')
  assert.equal(opened.ok, true)
  const shown = html(renderCaseView(member, EN, { opened }))
  assert.match(shown, /The &lt;script&gt;x&lt;\/script&gt; essay/)
  assert.doesNotMatch(shown, /<script>/)
  const actions = ws.entries().map((entry) => entry.action)
  assert.ok(actions.includes('review.artifact-refused') && actions.includes('review.artifact-opened'))
  assert.equal(artifactModel(ws, caseId, hiddenId, 'p-chair').content, 'Secret letters')
  assert.equal(artifactModel(ws, caseId, hiddenId, 'p-stranger').ok, false)
})

test('score sheets stay private until the reveal and reading another sheet is logged only after it', () => {
  const { ws, caseId, to } = setup()
  assert.ok(ws.submitScore(caseId, { reviewerId: 'p-one', scores: { preparation: 4, fit: 3 } }).ok)
  assert.ok(ws.submitScore(caseId, { reviewerId: 'p-two', scores: { preparation: 2, fit: 5 }, comment: 'a <i>note</i>' }).ok)
  const before = caseModel(ws, caseId, 'p-two', { people: PEOPLE })
  assert.deepEqual(before.score.others, [])
  assert.equal(ws.entries().some((entry) => entry.action === 'review.scores-read'), false)
  assert.doesNotMatch(html(renderCaseView(before, EN)), /Scores from Reviewer One/)
  to(['reveal'])
  const after = caseModel(ws, caseId, 'p-two', { people: PEOPLE })
  assert.equal(after.score.others.length, 1)
  assert.equal(ws.entries().some((entry) => entry.action === 'review.scores-read'), true)
  const out = html(renderCaseView(after, EN))
  assert.match(out, /Scores from Reviewer One/)
  assert.match(out, /Academic preparation: 4/)
})

test('the decision form needs a reason and is hidden from a recused reviewer, the preparer and anyone but the chair', () => {
  const { ws, caseId, to } = setup()
  for (const id of ['p-chair', 'p-one', 'p-two']) ws.submitScore(caseId, { reviewerId: id, scores: { preparation: 3, fit: 3 } })
  to(['reveal', 'discussion'])
  const chair = caseModel(ws, caseId, 'p-chair', { people: PEOPLE })
  assert.equal(chair.decision.canDecide, true)
  const form = html(renderCaseView(chair, EN))
  assert.match(form, /data-form="review-decision"/)
  assert.match(form, /<textarea id="review-decision-reason" name="reason" rows="3" minlength="3" required/)
  assert.match(form, /Reason \(required\)/)
  for (const viewer of ['p-one', 'p-adv', 'p-prep', 'p-stranger']) assert.equal(caseModel(ws, caseId, viewer).decision.canDecide, false, viewer)
  const member = html(renderCaseView(caseModel(ws, caseId, 'p-one'), EN))
  assert.doesNotMatch(member, /data-form="review-decision"/)
  assert.match(member, /Only the chair records the decision/)
  assert.ok(ws.recuse(caseId, { personId: 'p-chair', reason: 'conflict of interest', actorId: 'p-chair' }).ok)
  const recused = caseModel(ws, caseId, 'p-chair')
  assert.equal(recused.decision.canDecide, false)
  const out = html(renderCaseView(recused, EN))
  assert.doesNotMatch(out, /data-form="review-decision"|data-form="review-score"|data-form="review-post"|data-form="review-vote"/)
  assert.match(out, /You are recused from this case/)
  assert.match(html(renderCaseView(caseModel(ws, caseId, 'p-prep'), EN)), /You prepared this case/)
})

test('discussion, votes and the recorded decision render, with user text escaped', () => {
  const { ws, caseId, to } = setup()
  for (const id of ['p-chair', 'p-one', 'p-two']) ws.submitScore(caseId, { reviewerId: id, scores: { preparation: 3, fit: 3 } })
  to(['reveal', 'discussion'])
  assert.ok(ws.post(caseId, { authorId: 'p-one', text: 'I think <img src=x onerror=alert(1)>' }).ok)
  for (const id of ['p-chair', 'p-one', 'p-two']) assert.ok(ws.castVote(caseId, { voterId: id, vote: 'approve' }).ok)
  const open = html(renderCaseView(caseModel(ws, caseId, 'p-one', { people: PEOPLE }), EN))
  assert.match(open, /&lt;img src=x onerror=alert\(1\)&gt;/)
  assert.doesNotMatch(open, /<img/)
  assert.match(open, /Approve: 3/)
  assert.match(open, /Dec 11, 2026/)
  assert.match(html(renderCaseView(caseModel(ws, caseId, 'p-chair'), EN)), /The votes give: Approve/)
  assert.ok(ws.decide(caseId, { actorId: 'p-chair', outcome: 'approve', reason: 'Strong file' }).ok)
  const done = html(renderCaseView(caseModel(ws, caseId, 'p-one'), EN))
  assert.match(done, /Decision recorded: Approve\. Reason: Strong file/)
  assert.doesNotMatch(done, /data-form="review-decision"/)
})

test('domain refusal codes reach the screen as words, never raw', () => {
  for (const code of ['QUORUM_NOT_MET', 'REASON_REQUIRED', 'CONTRACT_VIOLATION', 'CHAIR_ONLY']) {
    assert.ok(`error.${code}` in REVIEW_MESSAGES['en-US'], code)
    assert.equal(errorKey(code), `error.${code}`)
  }
  assert.equal(errorKey('SOMETHING_NEW'), 'error.generic')
  const out = html(renderReviewError('QUORUM_NOT_MET', EN))
  assert.match(out, /There are not enough votes/)
  assert.match(html(renderReviewError('QUORUM_NOT_MET', ES)), /Todavía no hay votos suficientes/)
  assert.match(html(renderReviewError('NOPE', EN)), /could not be saved/)
})

test('score form values are checked against the rubric', () => {
  const { ws, caseId } = setup()
  const { score } = caseModel(ws, caseId, 'p-one')
  assert.deepEqual(scoresFromForm(score.criteria, { 'score-preparation': '4', 'score-fit': '5' }), { scores: { preparation: 4, fit: 5 }, errors: {}, ok: true })
  const bad = scoresFromForm(score.criteria, { 'score-preparation': '9', 'score-fit': '' })
  assert.equal(bad.ok, false)
  assert.deepEqual(Object.keys(bad.errors), ['preparation', 'fit'])
  assert.equal(scoresFromForm(score.criteria, { 'score-preparation': '2.5', 'score-fit': '1' }).ok, false)
  const out = html(renderCaseView(caseModel(ws, caseId, 'p-one'), EN, { errors: bad.errors, draft: { 'score-preparation': '9' } }))
  assert.match(out, /Enter a whole number from 1 to 5/)
  assert.match(out, /aria-invalid="true"/)
})

test('English and Spanish catalogs have the same keys and the same placeholders', () => {
  const en = REVIEW_MESSAGES['en-US'], es = REVIEW_MESSAGES['es-US']
  assert.deepEqual(Object.keys(es).sort(), Object.keys(en).sort())
  const holes = (text) => [...text.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]).sort().join(',')
  for (const key of Object.keys(en)) assert.equal(holes(es[key]), holes(en[key]), key)
})

test('Spanish renders the screens, formats dates for the locale, and leaves no English', () => {
  const { ws, caseId, to } = setup()
  for (const id of ['p-chair', 'p-one', 'p-two']) ws.submitScore(caseId, { reviewerId: id, scores: { preparation: 3, fit: 3 } })
  to(['reveal', 'discussion'])
  ws.post(caseId, { authorId: 'p-one', text: 'hola' })
  const out = html(renderCaseView(caseModel(ws, caseId, 'p-chair', { people: PEOPLE }), ES))
  assert.match(out, /Etapa actual: Discusión/)
  assert.match(out, /Registrar la decisión/)
  assert.match(out, /11 dic 2026|11 de dic de 2026|dic 11, 2026/)
  assert.doesNotMatch(out, /Record the decision|Reason \(|Quorum/)
})

test('the sources use the safe template, no innerHTML, no colours and no physical left or right', () => {
  const dir = new URL('.', import.meta.url)
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.js') && !name.endsWith('.test.js'))) {
    const source = readFileSync(new URL(file, dir), 'utf8')
    assert.doesNotMatch(source, /\.innerHTML\s*=|insertAdjacentHTML|document\.write/, file)
    assert.doesNotMatch(source.replace(/\/\*[\s\S]*?\*\//g, ''), /#[0-9a-fA-F]{3,8}\b|rgba?\(|margin-left|margin-right|padding-left|padding-right|text-align:\s*(left|right)/, file)
  }
})

test('the roll-up screen drills by scope, masks small counts and reads the same in Spanish', async () => {
  const { buildRollup, createReviewWorkspace: _unused } = await import('@highered/review-workspace')
  const { renderRollup, rollupModel } = await import('./index.js')
  const dockets = [
    { id: 'a', title: 'Biology', scope: { term: '2027-fall', school: 'arts' } },
    { id: 'b', title: 'Chemistry', scope: { term: '2027-fall', school: 'sci' } },
  ]
  const cases = [...Array.from({ length: 9 }, (_, i) => ({ id: `ca${i}`, docketId: 'a', stage: 'intake' })), ...Array.from({ length: 2 }, (_, i) => ({ id: `cb${i}`, docketId: 'b', stage: 'intake' }))]
  const result = (path, extra = {}) => buildRollup({ dockets, cases, authorities: [{ term: '2027-fall' }], path, ...extra })
  const schools = html(renderRollup(rollupModel(result(['2027-fall'])), EN))
  assert.match(schools, /data-rollup-level="school"/)
  assert.match(schools, /Fewer than 5 cases/)
  assert.match(schools, /Not shown, to protect small groups/, 'the neighbour of a masked cell is withheld')
  assert.doesNotMatch(schools, /\b9 cases\b|\b2 cases\b/)
  assert.match(schools, /data-action="review-rollup-go"/)
  assert.match(schools, /All terms/)
  assert.match(html(renderRollup(rollupModel(result(['2027-fall'])), ES)), /Menos de 5 casos/)
  const hidden = html(renderRollup(rollupModel(buildRollup({ dockets, cases, authorities: [{ term: '2027-fall', school: 'arts' }], path: ['2027-fall', 'sci'] })), EN))
  const missing = html(renderRollup(rollupModel(buildRollup({ dockets, cases, authorities: [{ term: '2027-fall', school: 'arts' }], path: ['2027-fall', 'zzz'] })), EN))
  assert.equal(hidden, missing)
  assert.match(hidden, /nothing to show/)
  const caseLevel = html(renderRollup(rollupModel(buildRollup({ dockets, cases, authorities: [{ term: '2027-fall' }], path: ['2027-fall', 'arts'], docketId: 'a', viewerId: 'nobody' })), EN))
  assert.match(caseLevel, /not on a panel/)
  assert.doesNotMatch(caseLevel, /ca0/)
})

test('the docket scope line is whole catalog messages joined by the locale, and a bad score input names its error (8.75.4)', () => {
  const { ws } = setup()
  const rows = docketListModel(ws, ['d-1'])
  const scoped = rows.map((row) => ({ ...row, scope: [['term', '2027-fall'], ['school', 'Arts']] }))
  const en = html(renderDocketList(scoped, EN)), es = html(renderDocketList(scoped, ES))
  assert.match(en, /Term: 2027-fall/); assert.match(en, /School: Arts/)
  assert.match(es, /Período: 2027-fall/); assert.match(es, /Facultad: Arts/)
  assert.doesNotMatch(en, /scope\.line|{value}/)
  const { ws: sw, caseId } = setup()
  const model = caseModel(sw, caseId, 'p-one', { people: PEOPLE })
  const first = model.score.criteria[0].id
  const bad = html(renderCaseView(model, EN, { errors: { [first]: 'error.score' }, draft: {} }))
  assert.match(bad, new RegExp(`aria-describedby="score-error-${first}"`))
  assert.match(bad, new RegExp(`id="score-error-${first}"`))
  assert.doesNotMatch(html(renderCaseView(model, EN, {})), /aria-describedby="score-error/)
})
