import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, verifyLedger } from '@highered/pilot-kernel'
import { dataStewardModule, institutionalResearchModule } from './index.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const standalone = () => createHost({ modules: [institutionalResearchModule, dataStewardModule], clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const as = (store, role) => { assert.equal(store.setRole(role).ok, true); return store }

const SENTENCE = 'Email me this report daily at 8am: housing occupancy by building'
const sendOne = (store, question = SENTENCE) => {
  assert.equal(store.designReport({ question }).ok, true)
  return store.sendReport()
}
const publish = (store, question) => {
  const sent = sendOne(store, question)
  as(store, 'data-steward')
  assert.equal(store.decide(sent.proposalId, 'approve', 'Definition is clear and counts only.').ok, true)
  return sent
}

test('the reports modules run alone and open on the designer', () => {
  const store = standalone()
  assert.equal(store.getState().role, 'institutional-research')
  assert.equal(store.getState().route, 'designer')
  assert.match(page(store), /Design a report/)
  assert.doesNotMatch(page(store), /S1\d{6}/)
})

test('every screen renders for every role', () => {
  const store = standalone()
  for (const [role, routes] of Object.entries(store.meta.routes)) {
    as(store, role)
    for (const route of routes) {
      store.navigate(route.id)
      assert.ok(!/undefined|\[object Object\]|NaN/.test(page(store)), `${role}/${route.id}`)
    }
  }
})

test('a sentence becomes a previewed definition, and saving keeps the definition, not the numbers', () => {
  const store = standalone()
  assert.equal(store.designReport({ question: SENTENCE }).ok, true)
  assert.match(page(store), /Preview today/)
  assert.match(page(store), /Litchfield Towers/)
  const sent = store.sendReport()
  assert.equal(sent.ok, true)
  const library = store.getState().library
  assert.doesNotMatch(JSON.stringify(library), /Litchfield/)
  assert.equal(library.reports[0].versions[0].state, 'pending_approval')
  assert.equal(store.getState().design, null)
  assert.equal(store.sendReport().code, 'NOTHING_TO_SEND')
})

test('a request for people is refused with the reason, and a vague one asks for changes', () => {
  const store = standalone()
  assert.equal(store.designReport({ question: 'List the name of each student on probation' }).code, 'REPORT_REFUSED')
  assert.match(page(store), /never lists a student|counts and rates/)
  assert.equal(store.designReport({ question: 'Show me something clever please' }).code, 'REPORT_NOT_VALID')
  assert.equal(store.sendReport().code, 'NOTHING_TO_SEND')
  assert.equal(as(standalone(), 'data-steward').designReport({ question: SENTENCE }).code, 'POLICY_DENIED')
})

test('the same report cannot be sent twice while it waits, and the author cannot decide it', () => {
  const store = standalone()
  const sent = sendOne(store)
  assert.equal(store.designReport({ question: SENTENCE }).ok, true)
  assert.equal(store.sendReport().code, 'REPORT_REQUESTED')
  const proposal = store.getState().proposals.find((item) => item.id === sent.proposalId)
  assert.equal(proposal.approverRole, 'data-steward')
  assert.equal(store.decide(sent.proposalId, 'approve', 'my own report').code, 'POLICY_DENIED')
})

test('the steward publishes it, and only then do agents run it', () => {
  const store = standalone()
  const sent = sendOne(store)
  assert.equal(store.runAgents({ hours: 24 }).ran, 0)
  as(store, 'data-steward')
  assert.match(page(store), /Awaiting the data steward|Publish report/)
  assert.equal(store.decide(sent.proposalId, 'approve', 'Clear and counts only.').ok, true)
  store.navigate('library')
  assert.match(page(store), /Published, agents run it/)
  assert.equal(store.runAgents({ hours: 24 }).ran, 1)
})

test('a declined report is never run', () => {
  const store = standalone()
  const sent = sendOne(store)
  as(store, 'data-steward')
  assert.equal(store.decide(sent.proposalId, 'reject', 'Too frequent.').ok, true)
  assert.equal(store.runAgents({ hours: 24 }).ran, 0)
  store.navigate('library')
  assert.match(page(store), /Declined/)
})

test('agents re-run the saved definition when its schedule comes round, and queue delivery to the owner and subscribers', () => {
  const store = standalone()
  publish(store)
  assert.equal(store.runAgents({ hours: 0 }).queued, 0, 'not due on the day it was published')
  assert.equal(store.subscribeToReport('RPT-0001').ok, true)
  const ran = store.runAgents({ hours: 24 })
  assert.equal(ran.ran, 1)
  assert.equal(ran.queued, 2)
  assert.deepEqual(store.getState().outbox.map((item) => item.to).sort(), ['data-steward', 'institutional-research'])
  store.navigate('library')
  assert.match(page(store), /Queued for delivery/)
  assert.match(page(store), /queued for 2/)
  assert.doesNotMatch(page(store), /S1\d{6}/)
  assert.equal(store.runAgents({ hours: 1 }).queued, 0, 'it does not run twice for the same occurrence')
})

test('an alert fires on its condition and then waits out its cooldown', () => {
  const store = standalone()
  publish(store, 'Alert me when housing occupancy goes above 50% by building')
  const first = store.runAgents({ hours: 1 })
  assert.equal(first.queued, 1)
  assert.match(JSON.stringify(store.getState().outbox), /occupancy/)
  assert.equal(store.runAgents({ hours: 2 }).queued, 0)
})

test('every change is recorded and the record verifies', () => {
  const store = standalone()
  publish(store)
  store.runAgents({ hours: 24 })
  const actions = store.getState().ledger.map((entry) => entry.action)
  for (const wanted of ['report.designed', 'report.sent_for_approval', 'report.agents_ran']) assert.ok(actions.includes(wanted), wanted)
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})
