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

const METRIC = { id: 'housing.accessible_rooms', label: 'Accessible rooms', measure: 'count', source: { table: 'housingRooms', where: [{ field: 'accessible', op: 'eq', values: ['true'] }] }, dimensions: ['room_type'], synonyms: ['accessible rooms'], rationale: 'Housing wants to see how many accessible rooms there are.' }

test('an analyst proposes a metric, and it waits for a data steward', () => {
  const store = standalone()
  store.navigate('metrics')
  assert.match(page(store), /Propose a metric/)
  assert.match(page(store), /What a metric can read/)
  const sent = store.proposeMetric(METRIC)
  assert.equal(sent.ok, true)
  assert.match(page(store), /Awaiting the data steward/)
  assert.match(page(store), /MP-0001/)
  const proposal = store.getState().proposals.find((item) => item.id === sent.proposalId)
  assert.equal(proposal.approverRole, 'data-steward')
  assert.equal(proposal.kind, 'metric-add')
  assert.equal(store.getState().metricRegistry.proposals[0].state, 'pending')
  assert.doesNotMatch(page(store), /Added to the catalog/)
  assert.equal(store.proposeMetric(METRIC).ok, false, 'the same metric cannot wait twice')
})

test('a proposal that reaches for a person or a table a metric may not read is refused with the reason', () => {
  const store = standalone()
  const bad = (change) => store.proposeMetric({ ...METRIC, ...change })
  assert.equal(bad({ source: { table: 'students' } }).code, 'METRIC_NOT_VALID')
  assert.match(page(store), /not one a metric may read/)
  assert.equal(bad({ source: { table: 'housingRooms', where: [{ field: 'studentId', op: 'eq', values: ['S1'] }] } }).code, 'METRIC_NOT_VALID')
  assert.equal(bad({ id: 'housing.occupancy' }).code, 'METRIC_NOT_VALID')
  assert.equal(bad({ rationale: 'List the name of each student in a room' }).code, 'METRIC_NOT_VALID')
  assert.equal(store.getState().metricRegistry, null)
  assert.equal(store.getState().proposals.some((item) => item.kind === 'metric-add'), false)
})

test('the proposer cannot decide their own metric; a steward approves it with a reason and the designer then offers it', () => {
  const store = standalone()
  const sent = store.proposeMetric(METRIC)
  assert.equal(store.decide(sent.proposalId, 'approve', 'my own metric').code, 'POLICY_DENIED')
  assert.equal(store.getState().proposals.find((item) => item.id === sent.proposalId).status, 'pending')
  as(store, 'data-steward')
  assert.match(page(store), /Add metric: Accessible rooms/)
  assert.equal(store.proposeMetric({ ...METRIC, id: 'housing.other' }).code, 'POLICY_DENIED')
  assert.equal(store.decide(sent.proposalId, 'approve', 'Reads one table and no person.').ok, true)
  store.navigate('metrics')
  assert.match(page(store), /Added to the catalog/)
  assert.match(page(store), /Approved by data-steward: Reads one table and no person\./)
  assert.match(page(store), /Only an analyst proposes a metric/)
  as(store, 'institutional-research')
  store.navigate('designer')
  assert.match(page(store), /Accessible rooms/)
})

test('a declined metric shows the steward’s reason and is never offered', () => {
  const store = standalone()
  const sent = store.proposeMetric(METRIC)
  as(store, 'data-steward')
  assert.equal(store.decide(sent.proposalId, 'reject', 'Duplicates an existing view.').ok, true)
  as(store, 'institutional-research')
  store.navigate('metrics')
  assert.match(page(store), /Declined by data-steward: Duplicates an existing view\./)
  assert.doesNotMatch(page(store), /Added to the catalog/)
  store.navigate('designer')
  assert.doesNotMatch(page(store), /Accessible rooms/)
  assert.equal(store.proposeMetric(METRIC).ok, true, 'a declined metric can be proposed again')
})

test('a report built on an approved metric designs, previews, publishes and runs', () => {
  const store = standalone()
  const sent = store.proposeMetric(METRIC)
  as(store, 'data-steward')
  store.decide(sent.proposalId, 'approve', 'Reads one table and no person.')
  as(store, 'institutional-research')
  assert.equal(store.designReport({ question: 'Email me this report daily at 8am: accessible rooms by room type' }).ok, true)
  store.navigate('designer')
  assert.match(page(store), /Preview today/)
  assert.doesNotMatch(page(store), /S1\d{6}/)
  const report = store.sendReport()
  assert.equal(report.ok, true)
  as(store, 'data-steward')
  assert.equal(store.decide(report.proposalId, 'approve', 'Counts only.').ok, true)
  assert.equal(store.runAgents({ hours: 24 }).ran, 1)
})

test('the metric form reads plain fields into a proposal', async () => {
  const { metricProposalFromForm } = await import('./index.js')
  const fields = { id: 'a.b', label: 'L', measure: 'ratio', table: 'incidents', 'where-field': 'severity', 'where-op': 'in', 'where-value': 'high, low', 'numerator-field': 'status', 'numerator-op': 'eq', 'numerator-value': 'open', synonyms: 'x, y', rationale: 'why' }
  const proposal = metricProposalFromForm((name) => fields[name], (name) => (name === 'dimensions' ? ['status', 'nonsense'] : []))
  assert.deepEqual(proposal.source.where, [{ field: 'severity', op: 'in', values: ['high', 'low'] }])
  assert.deepEqual(proposal.source.numeratorWhere, [{ field: 'status', op: 'eq', values: ['open'] }])
  assert.deepEqual(proposal.dimensions, ['status'])
  assert.deepEqual(proposal.synonyms, ['x', 'y'])
  assert.deepEqual(metricProposalFromForm((name) => (name === 'where-field' ? 'capacity' : name === 'where-op' ? 'gt' : name === 'where-value' ? '5' : '')).source.where, [{ field: 'capacity', op: 'gt', values: [5] }])
  assert.deepEqual(metricProposalFromForm(() => '').source.where, [])
})
