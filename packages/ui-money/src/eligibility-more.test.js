import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { accountsModule, aidDirectorModule, aidReviewerModule } from './index.js'
import { ELIGIBILITY_MESSAGES } from './eligibility-copy.js'
import { EXPLAIN } from './page-asks.js'
import { ELIGIBILITY_REASON_MAX, limitStudents, parseEligibilitySentence, rosterFor } from './eligibility-more.js'

const clock = () => new Date('2026-12-15T12:00:00Z')
const host = () => createHost({ modules: [aidReviewerModule, aidDirectorModule, accountsModule], clock })
const as = (store, role) => { assert.equal(store.setRole(role).ok, true); store.navigate('eligibility'); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ')
const es = (store) => store.setPreferences({ language: 'es-US', locale: 'es-US' })

test('a sentence is read for a GPA and a completion rate, in English and Spanish, and nothing else', () => {
  assert.deepEqual(parseEligibilitySentence('what if we raise the minimum GPA to 2.25'), { minGpa: 2.25 })
  assert.deepEqual(parseEligibilitySentence('GPA 2.5 and pace 70%'), { minGpa: 2.5, minPace: 70 })
  assert.deepEqual(parseEligibilitySentence('lower pace to 60 and GPA to 2.1'), { minGpa: 2.1, minPace: 60 })
  assert.deepEqual(parseEligibilitySentence('2.4 GPA and 72% completion rate'), { minGpa: 2.4, minPace: 72 })
  assert.deepEqual(parseEligibilitySentence('qué pasa si subimos el promedio mínimo a 2,25'), { minGpa: 2.25 })
  assert.deepEqual(parseEligibilitySentence('el ritmo a 70 %'), { minPace: 70 })
  assert.equal(parseEligibilitySentence('what happens if the GPA threshold changes?'), null)
  assert.equal(parseEligibilitySentence(''), null)
  assert.equal(parseEligibilitySentence(undefined), null)
})

test('the screen defines pace and at risk, and each group of counts has a heading', () => {
  const store = as(host(), 'aid-reviewer')
  const out = page(store)
  const seen = text(out)
  // 8.2.39: the definitions left the screen; the route explanation (About this page) carries them in both languages.
  assert.doesNotMatch(seen, /Words used on this screen/)
  const about = EXPLAIN.eligibility.messages
  assert.match(about['en-US'], /Pace is the share of attempted credits completed/)
  assert.match(about['en-US'], /At risk means a student.s GPA or pace is below the thresholds/)
  assert.match(about['en-US'], /Newly at risk means meeting today.s thresholds but falling below the proposed ones/)
  assert.equal((out.match(/<h1/g) || []).length, 1)
  assert.match(out, /<h2>Reviews open<\/h2>/)
  es(store)
  const spanish = text(page(store))
  assert.match(EXPLAIN.eligibility.messages['es-US'], /El ritmo es la parte de los créditos/)
  assert.match(EXPLAIN.eligibility.messages['es-US'], /En riesgo significa que el promedio o el ritmo/)
  assert.match(spanish, /Revisiones abiertas/)
})

test('a status count opens the students as masked references, and a floored count opens none', () => {
  const store = as(host(), 'aid-reviewer')
  assert.match(page(store), /data-action="eligibility-roster" data-item="warning"[^>]*aria-expanded="false"/)
  assert.equal(store.toggleEligibilityRoster('warning').ok, true)
  const open = page(store)
  assert.match(open, /data-eligibility-roster="warning"/)
  assert.match(text(open), /6 students/)
  assert.equal((open.match(/data-roster-item/g) || []).length, 6)
  assert.match(text(open), /Student ending \d{4}: GPA \d\.\d\d, completion rate \d+%, term 2026-spring/)
  assert.ok(!/S1\d{6}/.test(open), 'a full student reference is never drawn')
  assert.match(open, /aria-expanded="true"/)
  assert.match(text(open), /References only, no names/)
  store.toggleEligibilityRoster('suspended')
  const floored = page(store)
  assert.match(floored, /data-roster-floor/)
  assert.match(text(floored), /Fewer than 5 students have this status, so the list is not shown/)
  assert.equal((floored.match(/data-roster-item/g) || []).length, 0)
  store.toggleEligibilityRoster('suspended')
  assert.ok(!/data-eligibility-roster/.test(page(store)), 'the same control closes the list')
  assert.equal(store.toggleEligibilityRoster('not-a-status').ok, false)
  es(store)
  store.toggleEligibilityRoster('plan-in-progress')
  assert.match(text(page(store)), /Estudiante terminado en \d{4}: promedio \d\.\d\d, tasa de finalización \d+ %/)
})

test('the director can open the same lists, and a record with a missing field says it is not stated', () => {
  const store = as(host(), 'aid-director')
  assert.equal(store.toggleEligibilityRoster('warning').ok, true)
  assert.match(page(store), /data-roster-item/)
  assert.equal(as(host(), 'student-accounts').toggleEligibilityRoster('warning').code, 'POLICY_DENIED')
  const fake = { tables: { sapReviews: [{ id: 'x', studentId: 'S99', status: 'warning' }] } }
  assert.deepEqual(rosterFor('warning', fake), [{ tail: '99', gpa: null, pace: null, term: null }])
})

test('Send needs a preview of the values shown that is within the limit, then a confirmation', () => {
  const store = as(host(), 'aid-reviewer')
  const sendButton = () => /<button[^>]*data-action="eligibility-send-ask"([^>]*)>/.exec(page(store))[1]
  assert.match(sendButton(), /disabled/)
  assert.match(text(page(store)), /Preview first\. It must be within the limit/)
  assert.equal(store.askSendEligibility().code, 'ELIGIBILITY_NOT_PREVIEWED')
  assert.equal(store.getState().eligibilityStage, null)
  // A value over the director's limit stays unsendable.
  store.previewEligibility({ minGpa: 2.5, minPace: 67 })
  assert.match(text(page(store)), /Over the limit/)
  assert.match(sendButton(), /disabled/)
  assert.equal(store.askSendEligibility().code, 'ELIGIBILITY_NOT_PREVIEWED')
  store.previewEligibility({ minGpa: 2.25, minPace: 67 })
  const preview = text(page(store))
  assert.match(preview, /Within the limit/)
  assert.match(preview, /Limit 5% of \d+: \d+ students\. This change: .* newly at risk/)
  assert.ok(!/disabled/.test(sendButton()))
  // Editing a field clears the preview and locks Send again.
  store.draftEligibility({ minGpa: '2.3', minPace: '67' })
  assert.equal(store.getState().eligibilityPreview, null)
  assert.match(sendButton(), /disabled/)
  store.previewEligibility({ minGpa: 2.3, minPace: 67 })
  assert.equal(store.askSendEligibility().ok, true)
  const asking = page(store)
  assert.match(asking, /data-eligibility-confirm/)
  assert.match(text(asking), /Send to the aid director\? GPA at least 2\.30/)
  assert.equal(store.getState().eligibilityChanges.length, 0, 'asking sends nothing')
  assert.equal(store.cancelSendEligibility().ok, true)
  assert.ok(!/data-eligibility-confirm/.test(page(store)))
  assert.equal(store.confirmSendEligibility().code, 'ELIGIBILITY_NOT_PREVIEWED', 'confirming needs the confirm stage')
  store.askSendEligibility()
  store.draftEligibility({ reason: 'Matches the peer institutions we benchmarked' })
  store.previewEligibility({ minGpa: 2.3, minPace: 67 })
  store.askSendEligibility()
  const sent = store.confirmSendEligibility()
  assert.equal(sent.ok, true)
  assert.equal(store.getState().eligibilityDraft, null)
  assert.equal(store.getState().eligibilityChanges[0].reason, 'Matches the peer institutions we benchmarked')
  assert.ok(store.getState().proposals.find((item) => item.id === sent.proposalId).rationale.some((line) => /Matches the peer institutions/.test(line)))
})

test('a sentence fills the fields as a draft and sends, previews and decides nothing', () => {
  const store = as(host(), 'aid-reviewer')
  const before = store.getState().proposals.length
  assert.equal(store.fillEligibilityFromSentence('what if we raise the minimum GPA to 2.25').ok, true)
  const state = store.getState()
  assert.deepEqual([state.eligibilityDraft.minGpa, state.eligibilityDraft.minPace], ['2.25', '67'])
  assert.equal(state.eligibilityPreview, null)
  assert.equal(state.eligibilityChanges.length, 0)
  assert.equal(state.proposals.length, before)
  const out = page(store)
  assert.match(out, /name="minGpa"[^>]*value="2.25"/)
  assert.match(text(out), /Fields filled as a draft/)
  assert.equal(store.fillEligibilityFromSentence('nothing useful here').ok, false)
  assert.match(text(page(store)), /No GPA or pace found/)
  assert.equal(store.getState().eligibilityDraft.minGpa, '2.25', 'a sentence with no numbers keeps the draft')
  es(store)
  assert.match(text(page(store)), /No hallé promedio ni ritmo/)
  assert.equal(as(host(), 'aid-director').fillEligibilityFromSentence('GPA 2.25').code, 'POLICY_DENIED')
})

test('the assistant fills the inputs, runs the preview, drafts a reason and never sends or decides', () => {
  const store = as(host(), 'aid-reviewer')
  const before = store.getState().proposals.length
  store.ask('What if we raise the minimum GPA to 2.25')
  const state = store.getState()
  assert.equal(state.eligibilityDraft.minGpa, '2.25')
  assert.equal(state.eligibilityPreview.rule.minGpa, 2.25)
  assert.match(state.eligibilityDraft.reason, /I propose GPA at least 2\.25, pace at least 67%/)
  assert.ok(state.eligibilityDraft.reason.length <= ELIGIBILITY_REASON_MAX)
  const lines = state.answer.lines.join(' ')
  assert.match(lines, /newly at risk/)
  assert.match(lines, /The limit is 5%/)
  assert.match(lines, /this change holds/)
  assert.match(lines, /Nothing is sent or decided/)
  assert.equal(state.answer.action.route, 'eligibility')
  assert.equal(state.eligibilityChanges.length, 0)
  assert.equal(state.proposals.length, before)
  assert.equal(state.eligibilityStage, null)
  // A change over the limit is explained and stays unsendable.
  store.ask('what if the GPA were 2.5')
  assert.match(store.getState().answer.lines.join(' '), /over the limit and cannot be sent/)
  assert.equal(store.askSendEligibility().code, 'ELIGIBILITY_NOT_PREVIEWED')
  // An impossible value fills nothing.
  store.ask('what if the GPA were 9')
  assert.match(store.getState().answer.lines.join(' '), /outside what is allowed.*Nothing was filled/)
  assert.equal(store.getState().eligibilityDraft.minGpa, '2.5')
  // Without a number the earlier route answer still applies.
  store.ask('What happens if the GPA threshold changes?')
  assert.equal(store.getState().route, 'eligibility')
  es(store)
  store.ask('qué pasa si el promedio mínimo sube a 2,25')
  assert.match(store.getState().answer.lines.join(' '), /Con Promedio mínimo 2[,.]25/i)
  assert.match(store.getState().answer.lines.join(' '), /No se envía ni se decide nada/)
})

test('the director gets no what-if filler and the assistant does not change the director screen', () => {
  const store = as(host(), 'aid-director')
  store.ask('what if the GPA were 2.25')
  assert.equal(store.getState().eligibilityDraft, null)
  assert.equal(store.getState().eligibilityPreview, null)
})

test('the history shows when a change was sent, the reason given, its state and the director’s decision with reason', () => {
  const store = as(host(), 'aid-reviewer')
  assert.match(text(page(store)), /None sent yet/)
  store.previewEligibility({ minGpa: 2.25, minPace: 67 })
  store.draftEligibility({ reason: 'A steadier path to completion' })
  store.previewEligibility({ minGpa: 2.25, minPace: 67 })
  store.askSendEligibility()
  const sent = store.confirmSendEligibility()
  const waiting = text(page(store))
  assert.match(waiting, /Awaiting the director/)
  assert.match(waiting, /Sent Dec 15, 2026/)
  assert.match(waiting, /Your reason: A steadier path to completion/)
  assert.match(waiting, /Not decided yet/)
  as(store, 'aid-director')
  assert.equal(store.decide(sent.proposalId, 'approve', 'Within the limit and well argued').ok, true)
  as(store, 'aid-reviewer')
  const decided = text(page(store))
  assert.match(decided, /In force/)
  assert.match(decided, /Decision by .* on Dec 15, 2026: Within the limit and well argued/)
  es(store)
  const spanish = text(page(store))
  assert.match(spanish, /Enviado 15 dic 2026/)
  assert.match(spanish, /Su motivo: A steadier path to completion/)
  assert.match(spanish, /Decisión de .* el 15 dic 2026: Within the limit and well argued/)
})

test('a student-supplied reason is escaped when drawn', () => {
  const store = as(host(), 'aid-reviewer')
  store.draftEligibility({ reason: '<img src=x onerror=alert(1)>' })
  assert.ok(!/<img src=x/.test(page(store)))
})

test('the limit as a number of students is the whole students the share allows', () => {
  assert.equal(limitStudents(100, 5), 5)
  assert.equal(limitStudents(99, 5), 4)
  assert.equal(limitStudents(0, 5), 0)
})

test('the new copy has the same keys in both languages, no colour is hard-coded, and the new code writes no markup directly', () => {
  assert.deepEqual(Object.keys(ELIGIBILITY_MESSAGES['es-US']).sort(), Object.keys(ELIGIBILITY_MESSAGES['en-US']).sort())
  for (const file of ['eligibility-copy.js', 'eligibility-view.js', 'eligibility-more.js']) {
    const source = readFileSync(new URL(`./${file}`, import.meta.url), 'utf8')
    assert.ok(!/#[0-9a-f]{3,8}\b/i.test(source), file)
    assert.ok(!/innerHTML/.test(source), file)
  }
})
