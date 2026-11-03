import test from 'node:test'
import assert from 'node:assert/strict'
import { betaReadiness } from './beta.js'
import { phaseOf } from './phase.js'
import { indexPlan } from './plan.js'

test('explicit phase overrides inherited scope while conflicts remain unclassified', () => {
  assert.equal(phaseOf({}, ['beta']), 'beta')
  assert.equal(phaseOf({ tags: ['post-beta'] }, ['beta']), 'post-beta')
  assert.equal(phaseOf({ tags: ['beta', 'post-beta'] }), 'unclassified')
})
test('readiness totals count complete, open, and missing coverage without claiming verified delivery', () => {
  const plan = { workstreams: [{ id: '7', epics: [{ id: '7.1', summary: '(B1) sign in; (B2) load data. Everything else is later.', steps: [] }, { id: '7.2', steps: [
    { id: '7.2.1', status: 'complete', tags: ['beta'], evidence: ['a.js'] },
    { id: '7.2.2', status: 'roadmap', tags: ['beta'] },
    { id: '7.2.3', status: 'roadmap', tags: ['post-beta'] },
  ] }] }] }
  const config = { sourceEpic: '7.1', criteria: [{ id: 'B1', steps: ['7.2.1'] }, { id: 'B2', epics: ['7.2'] }, { id: 'B3', steps: ['7.2.99'] }] }
  const report = betaReadiness(indexPlan(plan), config)
  assert.equal(report.total, 3)
  assert.equal(report.covered, 1)
  assert.equal(report.complete, 1)
  assert.equal(report.open, 1)
  assert.equal(report.criteria[1].rows.length, 2)
  assert.deepEqual(report.criteria[2].missing, ['7.2.99'])
  assert.equal(report.criteria[0].title, 'sign in')
})
