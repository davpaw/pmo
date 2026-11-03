import test from 'node:test'
import assert from 'node:assert/strict'
import { observedCohorts, planTerms } from './planning.js'
import { createEnrollmentService, createEnrollmentReadHandlers } from './index.js'
const apps = [{ id: 'a', term: '2025' }, { id: 'b', term: '2025' }, { id: 'c', term: '2026' }, { id: 'd', term: '2026' }]
const offers = [{ applicationId: 'a', status: 'accepted' }, { applicationId: 'b', status: 'declined' }, { applicationId: 'c', status: 'open', aidOfferCents: 0 }, { applicationId: 'missing', status: 'accepted' }]
const defaults = { baseline: .33, targetedAidLift: .09, targetedAidCents: 500000 }
test('observations separate cohorts, open cases and missing data', () => {
  const rows = observedCohorts(apps, offers)
  assert.equal(rows[0].resolvedRate, .5)
  assert.equal(rows[0].complete, true)
  assert.equal(rows[1].complete, false)
  assert.equal(rows[1].observedRate, 0)
  assert.equal(rows[1].resolvedRate, null)
  assert.deepEqual(observedCohorts([], []), [])
  assert.equal(observedCohorts([{ id: 'x', term: 'empty' }], [])[0].observedRate, null)
})
test('term plans feed back an explicitly selected complete cohort and keep estimates labeled', () => {
  const original = JSON.stringify({ apps, offers, defaults })
  const result = planTerms(apps, offers, defaults, { terms: [{ term: '2026', useObserved: true, referenceTerm: '2025' }, { term: '2027', open: 100, unaided: 20 }] })
  assert.equal(result[0].scenarioA, .5)
  assert.equal(result[0].scenarioB, .59)
  assert.equal(result[0].assumptions.referenceTerm, '2025')
  assert.equal(result[1].scenarioA, 33)
  assert.equal(result[1].scenarioB, 34.8)
  assert.equal(result[1].addedAidCents, 10000000)
  assert.equal(result[1].assumptions.source, 'estimate')
  assert.equal(JSON.stringify({ apps, offers, defaults }), original)
})
test('invalid counts, rates, excessive horizons and incomplete reference cohorts are rejected', () => {
  for (const options of [0, 13, Infinity, { terms: [] }, { terms: ['x', 'x'] }, { terms: [{ term: 'x', baseline: 2 }] }, { terms: [{ term: 'x', open: -1 }] }, { terms: [{ term: 'x', open: 1, unaided: 2 }] }, { terms: ['future'], useObserved: true, referenceTerm: '2026' }, { terms: ['2025'], useObserved: true, referenceTerm: '2025' }]) assert.throws(() => planTerms(apps, offers, defaults, options))
})
test('service preserves default scenario and exposes planning through the existing staff-only read', () => {
  const service = createEnrollmentService()
  assert.equal(Array.isArray(service.scenarios()), false)
  assert.equal(service.multiTermScenarios(3).length, 3)
  const read = createEnrollmentReadHandlers(service)['highered.enrollment.yield-scenario']
  assert.ok(!read.roles.includes('student'))
  assert.ok(read.run({ query: { observed: true } }).cohorts.length)
  assert.equal(read.run({ query: { terms: ['future'] } })[0].term, 'future')
})
