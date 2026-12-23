import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { eventsModeratorModule, studentAffairsModule } from './index.js'
import { MODERATION_MESSAGES } from './moderation-copy.js'
import { reportRows, suggestDecision, thresholdEffect, thresholdHistory } from './moderation-part.js'

// Step 8.14.22: reasons in words, a post opened and a decision proposed, the threshold effect and history, Spanish.
const clock = () => new Date('2026-10-18T14:00:00Z')
const open = (preferences, role = 'events-moderator') => { const store = createHost({ modules: [eventsModeratorModule, studentAffairsModule], clock, preferences }); store.setRole(role); store.navigate('moderation'); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)

test('reason codes read as plain words and no reporter is shown', () => {
  const out = page(open())
  assert.match(out, /Safety concern/)
  assert.match(out, /Spam/)
  assert.match(out, /Message msg-1 · 3 reports/)
  assert.match(out, /Event evt-1 · 1 report/)
  assert.doesNotMatch(out, /safetyUrgent|spamReview|r-[1-5]\b|reporterId/)
  assert.doesNotMatch(out, /fewer than 5/)
})

test('a post opens with a suggestion and a decision is only proposed until confirmed', () => {
  const store = open()
  const ledger = store.getState().ledger.length
  assert.equal(store.openReport('message', 'nope').code, 'UNKNOWN_REPORT')
  assert.equal(store.proposeReportDecision('keep').code, 'NO_REPORT_OPEN')
  assert.equal(store.openReport('message', 'msg-1').ok, true)
  assert.match(page(store), /Suggested: hide this post/)
  assert.match(page(store), /no post text/)
  assert.equal(store.proposeReportDecision('delete').code, 'UNKNOWN_DECISION')
  assert.equal(store.proposeReportDecision('hide').ok, true)
  assert.match(page(store), /Nothing has changed until you confirm/)
  assert.equal(store.getState().ledger.length, ledger)
  assert.equal(store.confirmReportDecision(true).ok, true)
  assert.equal(store.getState().ledger.length, ledger + 1)
  assert.equal(store.getState().ledger.at(-1).action, 'moderation.hide_requested')
  assert.match(page(store), /Request recorded: hide Message msg-1/)
  assert.equal(reportRows(store.getState().moderationRule).length, 2)
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
  store.openReport('event', 'evt-1'); store.proposeReportDecision('keep')
  assert.equal(store.confirmReportDecision(false).cancelled, true)
  assert.equal(store.getState().modProposal, null)
})

test('the suggestion follows the reasons and the threshold', () => {
  const rule = { reviewAfterReports: 3 }
  const rows = reportRows(rule)
  assert.equal(suggestDecision(rows.find((row) => row.targetId === 'evt-1'), rule), 'escalate')
  assert.equal(suggestDecision(rows.find((row) => row.targetId === 'msg-1'), rule), 'hide')
  assert.equal(suggestDecision({ urgent: false, reports: 1, reasons: ['other'] }, { reviewAfterReports: 1 }), 'keep')
})

test('a threshold preview explains the effect and the history shows who, when and the previous value', () => {
  const rule = { reviewAfterReports: 3 }
  assert.deepEqual(thresholdEffect(rule, 1), { waiting: 3, now: 2, added: 1, removed: 0 })
  assert.deepEqual(thresholdEffect(rule, 4), { waiting: 1, now: 2, added: 0, removed: 1 })
  const store = open()
  assert.match(page(store), /No change has been recorded yet/)
  assert.equal(store.previewModerationRule('1').ok, true)
  assert.match(page(store), /3 posts would wait for review, compared with 2 now/)
  assert.equal(store.previewModerationRule('11').code, 'MODERATION_RULE_REJECTED')
  assert.equal(store.setModerationRule({ reviewAfterReports: 5 }).changed, true)
  const history = thresholdHistory(store.getState().ledger)
  assert.equal(history.length, 1)
  assert.equal(history[0].from, 3); assert.equal(history[0].to, 5)
  assert.ok(history[0].by.length > 0 && history[0].at)
  assert.match(page(store), /changed it on .*: from 3 to 5 reports/)
})

test('other roles see the list only and cannot use the review actions', () => {
  const store = open({}, 'student-affairs')
  const out = page(store)
  assert.match(out, /Message msg-1/)
  assert.doesNotMatch(out, /data-action="report-open"/)
  assert.equal(store.openReport('message', 'msg-1').code, 'POLICY_DENIED')
  assert.equal(store.previewModerationRule('1').code, 'POLICY_DENIED')
})

test('the screen reads in Spanish with every message present', () => {
  const store = open({ language: 'es-US', locale: 'es-US' })
  store.openReport('message', 'msg-1'); store.proposeReportDecision('hide'); store.previewModerationRule('1')
  const out = page(store)
  assert.match(out, /Publicaciones reportadas/)
  assert.match(out, /Sugerencia: ocultar/)
  assert.match(out, /publicaciones esperarían revisión/)
  assert.doesNotMatch(out, /row\.line|reason\.spam|assist\.hide|propose\.summary|effect\.title|history\.row/)
  assert.deepEqual(Object.keys(MODERATION_MESSAGES['es-US']).sort(), Object.keys(MODERATION_MESSAGES['en-US']).sort())
})
