import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultDataset } from '@highered/synthetic-data'
import { createRecruitingService, createRecruitingReadHandlers } from './index.js'
test('territory yield joins applications and offers and excludes orphan and duplicate prospects', () => {
  const dataset = structuredClone(defaultDataset())
  Object.assign(dataset.tables, {
    prospects: [{ id: 'p', territory: '__proto__' }, { id: 'q', territory: 'East' }, { id: 'r', territory: 'East', duplicateOf: 'q' }, { id: 's', territory: 'Empty' }],
    applications: [{ id: 'a', prospectId: 'p', term: '2027', stage: 'admitted' }, { id: 'b', prospectId: 'q', term: '2026', stage: 'admitted' }, { id: 'c', prospectId: 'r', term: '2027' }, { id: 'd', prospectId: 'missing', term: '2027' }],
    offers: [{ applicationId: 'a', status: 'accepted' }, { applicationId: 'b', status: 'declined' }, { applicationId: 'missing', status: 'accepted' }],
  })
  const before = JSON.stringify(dataset)
  const service = createRecruitingService(dataset)
  const rows = service.yieldByTerritory()
  assert.equal(rows.find((r) => r.territory === '__proto__').yieldRate, 1)
  assert.equal(rows.find((r) => r.territory === 'East').prospects, 1)
  assert.equal(rows.find((r) => r.territory === 'East').yieldRate, 0)
  assert.equal(rows.find((r) => r.territory === 'Empty').yieldRate, null)
  assert.equal(service.yieldByTerritory({ term: '2027' }).reduce((n, r) => n + r.applications, 0), 1)
  assert.equal(JSON.stringify(dataset), before)
  const handler = createRecruitingReadHandlers(service)['highered.recruiting.cohort']
  assert.ok(!handler.roles.includes('student'))
  const result = handler.run({ query: { yieldByTerritory: true } })
  assert.deepEqual(result.rows, rows)
  assert.doesNotMatch(JSON.stringify(result), /"(?:prospectId|applicationId|name|email)"/)
})
