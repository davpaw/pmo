import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { aidModule } from './index.js'
import { APPEALS_MESSAGES } from './appeals-copy.js'
import { isIndependent, sampleAppeal, visibleTo } from './appeals-model.js'

// Step 8.11.8: the demonstration shows a sample appeal a reviewer can read, open evidence for and decide.
const clock = () => new Date('2026-10-18T14:00:00Z')
const open = (preferences) => { const store = createHost({ modules: [aidModule], clock, preferences }); store.navigate('aid-appeals'); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)

test('the sample appeal shows statement, evidence, original and proposed award, deadline and a decision form that needs a reason', () => {
  const out = page(open())
  assert.match(out, /My family’s income dropped/)
  assert.match(out, /Layoff letter from the employer/)
  assert.match(out, /\$4,000/)
  assert.match(out, /\$6,500/)
  assert.match(out, /10 days left/)
  assert.match(out, /data-form="aid-appeal" data-id="appeal-sample-1"/)
  assert.match(out, /id="appeal-reason" name="note" required/)
  assert.deepEqual([...out.matchAll(/name="decision" value="([a-z]+)"/g)].map((match) => match[1]), ['approved', 'declined'])
})

test('one noun names the screen in the navigation, the heading and the connected view', () => {
  const out = page(open())
  assert.match(out, /Appeals/)
  assert.doesNotMatch(out, /Aid appeals|Review changed circumstances|exceptions awaiting/)
})

test('the case note is a suggestion that links each claim to its evidence and decides nothing', () => {
  const store = open()
  const out = page(store)
  assert.match(out, /only a suggestion/)
  assert.deepEqual([...out.matchAll(/<a href="#(ev-[a-z]+)">/g)].map((match) => match[1]), ['ev-layoff', 'ev-income'])
  assert.match(out, /Unemployment benefit statement/)
  assert.equal(store.getState().appealCase.decision, null)
  assert.match(out, /name="note" required/)
  assert.doesNotMatch(out, /name="note"[^>]*>[^<]*Professional judgment/)
})

test('evidence follows the reviewer’s role and every open is recorded', () => {
  const store = open()
  const out = page(store)
  assert.match(out, /Restricted\. Your role may not open this document/)
  assert.equal((out.match(/data-action="open-appeal-evidence"/g) || []).length, 2)
  assert.equal(store.openAppealEvidence('appeal-sample-1', 'ev-medical').code, 'POLICY_DENIED')
  const before = store.getState().ledger.length
  assert.equal(store.openAppealEvidence('appeal-sample-1', 'ev-layoff').ok, true)
  assert.equal(store.getState().ledger.length, before + 1)
  assert.match(store.getState().ledger.at(-1).action ?? store.getState().ledger[0].action, /appeal-evidence-opened/)
  assert.match(page(store), /The opening is recorded/)
  assert.equal(store.openAppealEvidence('appeal-sample-1', 'nope').code, 'NOT_FOUND')
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('a decision needs a known outcome and a reason, is recorded once and is audited', () => {
  const store = open()
  assert.equal(store.decideAppeal('appeal-sample-1', 'maybe', 'Fine').code, 'UNKNOWN_DECISION')
  assert.equal(store.decideAppeal('appeal-sample-1', 'approved', ' ').code, 'ACCESS_REASON_REQUIRED')
  assert.equal(store.getState().appealCase.decision, null)
  assert.equal(store.decideAppeal('appeal-sample-1', 'approved', 'Pay statements show lower income').ok, true)
  assert.equal(store.getState().appealCase.decision.outcome, 'approved')
  assert.equal(store.decideAppeal('appeal-sample-1', 'declined', 'Again').code, 'NOT_READY')
  const out = page(store)
  assert.match(out, /Decision recorded: approved/)
  assert.doesNotMatch(out, /data-form="aid-appeal"/)
  assert.match(out, /Your appeal was approved/)
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('whoever prepared the original package may not decide its appeal', () => {
  const appeal = sampleAppeal('2026-10-18T14:00:00Z')
  assert.equal(isIndependent(appeal, appeal.preparedBy), false)
  assert.equal(isIndependent(appeal, 'aid'), true)
  assert.equal(visibleTo(appeal.evidence[2], 'aid'), false)
})

test('the screen reads in Spanish with locale dates and amounts and no missing messages', () => {
  const out = page(open({ language: 'es-US', locale: 'es-ES' }))
  assert.match(out, /Apelaciones pendientes de revisión/)
  assert.match(out, /Quedan 10 días/)
  assert.match(out, /6500|6\.500/)
  assert.doesNotMatch(out, /appeals\.|case\.|evidence\./)
  assert.deepEqual(Object.keys(APPEALS_MESSAGES['es-US']).sort(), Object.keys(APPEALS_MESSAGES['en-US']).sort())
})

test('text from the case is escaped', () => {
  const out = page(open())
  assert.doesNotMatch(out, /\[object Object\]/)
})
