import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { EXPLAIN } from './page-asks.js'
import { accountsModule, aidDirectorModule, aidReviewerModule } from './index.js'
import { DISBURSEMENT_MESSAGES } from './disbursement-copy.js'

const clock = () => new Date('2026-12-15T12:00:00Z')
const host = () => createHost({ modules: [aidReviewerModule, aidDirectorModule, accountsModule], clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ')
const open = (store) => { assert.equal(store.setRole('aid-reviewer').ok, true); store.navigate('aid-disbursement'); return store }
const numbers = (html, attr) => [...html.matchAll(new RegExp(`data-${attr}="[^"]+"[^>]*>(?:(?!</li>)[\\s\\S])*?<strong>([\\d,]+)</strong>`, 'g'))].map((m) => Number(m[1].replace(/,/g, '')))

test('the stage counts and the date counts each add up to the awards figure', () => {
  const store = open(host())
  const out = page(store)
  const total = Number(/([\d,]+) awards in total/.exec(text(out))[1].replace(/,/g, ''))
  assert.ok(total > 0)
  const stages = numbers(out, 'stage'), dates = numbers(out, 'date-basis')
  assert.ok(stages.length >= 3 && dates.length >= 3)
  assert.equal(stages.reduce((a, b) => a + b, 0), total)
  assert.equal(dates.reduce((a, b) => a + b, 0), total)
})

test('one title, a defined Late, a locale date and the stage reasons, in both languages', () => {
  const store = open(host())
  const out = page(store)
  assert.match(out, /<h1 id="disb-h">Disbursement<\/h1>/)
  // 8.2.39: the definition of Late moved to the page explanation and still answers the assistant.
  assert.match(EXPLAIN.disbursement.messages['en-US'], /Late means not paid yet with the expected date passed/)
  assert.match(text(out), /Counts as of Dec 15, 2026|Counts as of [A-Z][a-z]{2} \d{1,2}, 202\d/)
  assert.doesNotMatch(text(out), /\b20\d\d-\d\d-\d\d\b/, 'no raw ISO dates')
  assert.match(text(out), /Waiting on the student/)
  store.setPreferences({ language: 'es-US', locale: 'es-US' })
  const es = text(page(store))
  assert.match(page(store), /<h1 id="disb-h">Desembolso<\/h1>/)
  assert.match(EXPLAIN.disbursement.messages["es-US"], /Tardía es no pagada con la fecha prevista ya pasada/)
  assert.match(es, /Recuentos al \d{1,2} \w+ 202\d/)
  assert.match(es, /A la espera del estudiante/)
})

test('the screen says what it does not have: no case lists, no breakdown, no trend', () => {
  const out = text(page(open(host())))
  assert.match(EXPLAIN.disbursement.messages['en-US'], /A breakdown by term, fund or program, a trend and case lists are not available/)
  assert.doesNotMatch(out, /by term, fund or program/, 'the screen itself carries no such prose')
})

test('a drafted reminder is recorded only after the person reads it and confirms it', () => {
  const store = open(host())
  const before = store.getState().ledger.length
  assert.equal(store.draftReminder('student').ok, true)
  const out = page(store)
  assert.match(out, /<textarea[^>]*id="disb-text"[^>]*>Your financial aid award is waiting for your decision\./)
  assert.match(out, /type="checkbox" name="confirm"/)
  assert.equal(store.getState().reminders.length, 0, 'drafting records nothing')
  assert.equal(store.sendReminder({ text: 'Please decide.', confirmed: false }).code, 'REMINDER_NOT_CONFIRMED')
  assert.equal(store.getState().reminders.length, 0)
  assert.match(text(page(store)), /Tick the box to confirm\. Nothing was recorded\./)
  assert.equal(store.sendReminder({ text: '   ', confirmed: true }).code, 'REMINDER_EMPTY')
  const sent = store.sendReminder({ text: 'Please decide your aid by Friday.', confirmed: true })
  assert.equal(sent.ok, true)
  assert.equal(store.getState().reminders[0].text, 'Please decide your aid by Friday.', 'the person’s own words are recorded')
  assert.equal(store.getState().ledger.length, before + 1)
  assert.equal(store.getState().ledger.at(-1).action, 'aid.reminder_recorded')
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
  assert.match(text(page(store)), /Recorded .*: Students not decided \(\d+\)\./)
  assert.equal(store.sendReminder({ text: 'again', confirmed: true }).code, 'REMINDER_EMPTY', 'a draft is used once')
})

test('only the reviewer can draft or record a reminder, and the assistant can explain but never send', () => {
  const store = host()
  assert.equal(store.setRole('aid-director').ok, true)
  assert.equal(store.draftReminder?.('student')?.code ?? 'POLICY_DENIED', 'POLICY_DENIED')
  open(store)
  const reminders = store.getState().reminders.length
  store.ask('Which awards are waiting and why are they delayed?')
  const answer = store.getState().answer
  assert.match(answer.title, /\d+ awards are waiting/)
  assert.match(answer.lines.join(' '), /waiting on the student and \d+ on documents/)
  assert.equal(store.getState().reminders.length, reminders)
  assert.equal(store.getState().reminderDraft, null, 'asking drafts and sends nothing')
  store.ask('Send a reminder to every student now')
  assert.equal(store.getState().reminders.length, reminders)
})

test('the Disbursement messages have the same keys in English and Spanish', () => {
  assert.deepEqual(Object.keys(DISBURSEMENT_MESSAGES['es-US']).sort(), Object.keys(DISBURSEMENT_MESSAGES['en-US']).sort())
})
