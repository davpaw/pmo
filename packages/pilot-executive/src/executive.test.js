import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/pilot-kernel'
import { INTERVENTIONS, executiveModule, forecast, normaliseScenario } from './index.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const standalone = () => createHost({ modules: [executiveModule], clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)

test('the executive module runs alone and opens on the forecast', () => {
  const store = standalone()
  assert.equal(store.getState().role, 'executive')
  assert.equal(store.getState().route, 'forecast')
  assert.match(page(store), /Expected enrolled/)
})

test('the scenario is clamped to its limits and ignores unknown fields', () => {
  const store = standalone()
  store.setScenario('aidPct', 99)
  assert.equal(store.getState().scenario.aidPct, 50)
  assert.equal(store.setScenario('bogus', 1).code, 'UNKNOWN_FIELD')
  assert.deepEqual(normaliseScenario({ outreach: -4 }).outreach, 0)
})

test('more aid and outreach raise the forecast, and seats cap it', () => {
  const base = forecast()
  const richer = forecast({ aidPct: 50, outreach: 3, sections: 0 })
  assert.ok(richer.demand > base.demand)
  assert.ok(richer.expected <= richer.seats)
})

test('an action is sent to its owner as a request, once, and recorded', () => {
  const store = standalone()
  const id = INTERVENTIONS[0].id
  const before = store.getState().ledger.length
  const sent = store.proposeIntervention(id)
  assert.equal(sent.ok, true)
  const proposal = store.getState().proposals.find((p) => p.id === sent.id)
  assert.equal(proposal.approverRole, 'registrar')
  assert.equal(proposal.subjectIsYou, false)
  assert.equal(store.getState().ledger.length, before + 1)
  assert.equal(store.proposeIntervention(id).code, 'ALREADY_PROPOSED')
  assert.equal(store.proposeIntervention('missing').code, 'NOT_FOUND')
  assert.match(page(store), /With the registrar/)
})

test('the executive cannot decide requests or touch the platform', () => {
  const store = standalone()
  const { id } = store.proposeIntervention(INTERVENTIONS[0].id)
  assert.equal(store.decide(id, 'approve', 'my own idea').code, 'POLICY_DENIED')
  assert.equal(store.injectFault().code, 'POLICY_DENIED')
})

