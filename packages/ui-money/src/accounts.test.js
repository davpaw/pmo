import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { toHtml } from '@highered/shared-ui'
import { accountsModule, aidDirectorModule, aidReviewerModule, renderAccountsSummary } from './index.js'
import { ACCOUNTS_MESSAGES } from './accounts-copy.js'

const clock = () => new Date('2026-12-15T12:00:00Z')
const host = () => createHost({ modules: [aidReviewerModule, aidDirectorModule, accountsModule], clock })
const open = (store) => { assert.equal(store.setRole('student-accounts').ok, true); store.navigate('accounts'); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)
const visible = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const summary = { accountsOwing: 161, outstandingCents: 137650312, activePlans: 42, eligibleForPlan: 120, belowMinimum: 0, verificationPending: 3 }
const state = (extra = {}) => ({ platform: { mode: 'ok' }, preferences: { language: 'en-US', locale: 'en-US' }, planTerms: { maxInstallments: 4, minBalanceCents: 50000 }, ...extra })
const render = (summaryValue, extra) => toHtml(renderAccountsSummary(state(extra), summaryValue))

test('Outstanding and Accounts owing are replaced by distinct labels, one h1, and no old label remains', () => {
  const out = page(open(host())), text = visible(out)
  assert.equal((out.match(/<h1/g) || []).length, 1)
  assert.match(text, /Accounts with a balance/)
  assert.match(text, /Total owed/)
  assert.match(text, /Could be offered a payment plan now/)
  assert.match(text, /Aid checks still open/)
  assert.doesNotMatch(text, /Accounts owing|Outstanding|Aid verifications open|Could be offered a plan\b/)
})

test('amounts use the locale currency format and counts under five are a floor', () => {
  let text = visible(render(summary))
  assert.match(text, /Total owed \$1,376,503/)
  assert.match(text, /fewer than 5/, 'an aid check count of 3 is a floor')
  assert.match(text, /Too small for a payment plan 0/, 'zero is shown as zero')
  text = visible(render(summary, { preferences: { language: 'es-US', locale: 'de-DE' } }))
  assert.match(text, /1\.376\.503\s*\$/)
  assert.match(text, /menos de 5/)
  text = visible(render(summary, { preferences: { language: 'es-US', locale: 'es-US' } }))
  assert.match(text, /Total adeudado \$1,376,503/)
})

test('each count links to a stated-reason flow and no account is named', () => {
  const out = page(open(host())), text = visible(out)
  for (const id of ['owing', 'plans', 'eligible', 'below', 'aid']) assert.match(out, new RegExp(`data-count-link="${id}"`))
  assert.ok(!/data-count-link="total"/.test(out))
  assert.match(out, /data-count-link="aid"[^>]*>/)
  assert.match(out, /data-route="plan-check" data-count-link="owing"/)
  assert.match(out, /data-route="reconciliation" data-count-link="aid"/)
  assert.match(text, /You give a reason first\. This screen never names an account\./)
  assert.doesNotMatch(out, /S1\d{6}|student-\d|person-\d/)
})

test('ageing and trend appear only when the summary supplies them, otherwise the screen says so', () => {
  let out = render(summary)
  assert.match(out, /data-unsupplied="ageing"/)
  assert.match(out, /data-unsupplied="trend"/)
  assert.match(visible(out), /The server has not supplied the age of the balances, so none is shown\./)
  assert.match(visible(out), /so I cannot say what moved/)
  assert.doesNotMatch(out, /data-bucket|data-trend-change/)
  out = render({ ...summary, ageing: [{ fromDays: 0, toDays: 30, accounts: 90, cents: 80000000 }, { fromDays: 90, toDays: null, accounts: 3, cents: 1200000 }], trend: { accountsOwing: 150, outstandingCents: 130000000 } })
  const text = visible(out)
  assert.doesNotMatch(out, /data-unsupplied/)
  assert.match(text, /0 to 30 days 90 accounts, \$800,000 owed/)
  assert.match(text, /Over 90 days fewer than 5 accounts, \$12,000 owed/)
  assert.match(text, /Last term: 150 accounts with a balance and \$1,300,000 owed\./)
  assert.match(text, /Change: \+11 accounts and \+\$76,503 owed\./)
  assert.match(text, /\+11 accounts and \+\$76,503 owed against last term/)
  assert.match(visible(render({ ...summary, trend: { accountsOwing: 150, outstandingCents: 130000000 } }, { preferences: { language: 'es-US', locale: 'es-US' } })), /Cambio: \+11 cuentas y \+\$76,503 adeudados/)
})

test('a line connects the plan count to Plan terms with the terms in force, and the answers use counts only', () => {
  const out = page(open(host())), text = visible(out)
  assert.match(text, /a balance of \$500 or more can be offered a plan of up to 4 installments\. \d+ could be offered one now/)
  assert.match(out, /data-route="plan-terms"/)
  assert.match(text, /shows how many accounts a change would newly qualify before you save it/)
  assert.match(text, /Which balances are likely to need a plan\? By the counts:/)
  assert.match(text, /a person decides what to do next/)
  assert.match(text, /Nothing is sent or decided from here/)
  const store = host(); open(store)
  const ledger = store.getState().ledger.length
  page(store)
  assert.equal(store.getState().ledger.length, ledger, 'viewing records and sends nothing')
})

test('the Spanish copy has the same keys, is rendered, and no colour is hard-coded', () => {
  assert.deepEqual(Object.keys(ACCOUNTS_MESSAGES['es-US']).sort(), Object.keys(ACCOUNTS_MESSAGES['en-US']).sort())
  const store = open(host())
  store.setPreferences({ language: 'es-US', locale: 'es-US' })
  const text = visible(page(store))
  assert.match(text, /Cuentas con saldo/)
  assert.match(text, /Total adeudado/)
  assert.match(text, /Revisiones de ayuda aún abiertas/)
  assert.match(text, /Una persona decide|una persona decide/)
  assert.ok(!/#[0-9a-f]{3,8}\b/i.test(readFileSync(new URL('./accounts-copy.js', import.meta.url), 'utf8')))
})
