import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { advisorModule } from './index.js'
import { ADVISOR_MESSAGES } from './advisor-copy.js'
import { dueOf } from './advisor-decisions-view.js'

// Step 8.10.7: the advisor's decision rows say kind, rule, standing, effect and due time; the queue sorts, filters and shows decided items.
const clock = () => new Date('2026-10-18T14:00:00Z')
const open = (preferences) => createHost({ modules: [advisorModule], clock, preferences })
const page = (store) => renderAppHtml(store.getState(), store.meta)

test('a row names its kind, rule, standing, effect and an unambiguous due time', () => {
  const out = page(open())
  assert.match(out, /Kind: Credit overload/)
  assert.match(out, /Rule: Overload above 18 credits needs advisor approval/)
  assert.match(out, /Standing: On track with a 3\.7 GPA/)
  assert.match(out, /If approved: graduation May 2028 \(unchanged\); aid No change/)
  assert.match(out, /Decision due in 2 hours/)
  assert.match(out, /Decision due in 1 day/)
  assert.match(out, /Due within a day/)
  assert.doesNotMatch(out, />Due 2h</)
})

test('the queue sorts by due time and by kind and filters by kind', () => {
  const store = open()
  const order = () => [...page(store).matchAll(/data-action="select-proposal" data-id="([^"]+)"/g)].map((match) => match[1])
  assert.deepEqual(order(), ['prop-seed-1', 'prop-seed-2'])
  assert.equal(store.setAdvisorQueue({ sort: 'kind' }).ok, true)
  assert.deepEqual(order(), ['prop-seed-1', 'prop-seed-2'])
  assert.equal(store.setAdvisorQueue({ kind: 'program-change' }).ok, true)
  assert.deepEqual(order(), ['prop-seed-2'])
  assert.equal(store.setAdvisorQueue({ kind: 'nope' }).code, 'UNKNOWN_VIEW')
  assert.equal(store.setAdvisorQueue({ tab: 'later' }).code, 'UNKNOWN_VIEW')
  store.meta.bindings.change['advisor-queue-kind'](store, { value: 'all' })
  assert.equal(order().length, 2)
  assert.deepEqual([dueOf('2h')?.hours, dueOf('1d')?.hours, dueOf('soon')], [2, 24, null])
})

test('decided requests appear on their own tab', () => {
  const store = open()
  store.selectProposal('prop-seed-1')
  assert.equal(store.decide('prop-seed-1', 'approve', 'Meets the credit rule').ok, true)
  assert.doesNotMatch(page(store), /data-id="prop-seed-1"/)
  store.meta.bindings.click['advisor-queue-tab'](store, { dataset: { tab: 'decided' } })
  const out = page(store)
  assert.match(out, /data-id="prop-seed-1"/)
  assert.doesNotMatch(out, /data-id="prop-seed-2"/)
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('opening a request logs it, says the student can see it, and labels the summary as a suggestion', () => {
  const store = open()
  assert.match(page(store), /Opening a student’s plan is logged and the student can see it/)
  const before = store.getState().ledger.length
  assert.equal(store.selectProposal('prop-seed-1').ok, true)
  assert.equal(store.getState().ledger.length, before + 1)
  const out = page(store)
  assert.match(out, /Summary \(suggestion\)/)
  assert.match(out, /It is a suggestion\. You choose to approve or decline/)
  assert.match(out, /The student can see that you opened it/)
  assert.match(out, /name="reason" required/)
  assert.deepEqual([...out.matchAll(/name="decision" value="([a-z]+)"/g)].map((match) => match[1]), ['approve', 'reject'])
  assert.equal(store.decide('prop-seed-1', 'approve', ' ').code, 'ACCESS_REASON_REQUIRED')
  assert.equal(store.getState().proposals.find((p) => p.id === 'prop-seed-1').status, 'pending')
})

test('the screen reads in Spanish with every message present', () => {
  const store = open({ language: 'es-US', locale: 'es-ES' })
  store.selectProposal('prop-seed-1')
  const out = page(store)
  assert.match(out, /Requiere su decisión/)
  assert.match(out, /Decisión en 2 horas/)
  assert.match(out, /Resumen \(sugerencia\)/)
  assert.doesNotMatch(out, /queue\.|row\.|summary\.|decide\./)
  assert.deepEqual(Object.keys(ADVISOR_MESSAGES['es-US']).sort(), Object.keys(ADVISOR_MESSAGES['en-US']).sort())
})
