import assert from 'node:assert/strict'
import test from 'node:test'
import { COMPLIANCE_PUBLISHED_ENTITIES, attestationsFromPublished, complianceTablesFromPublished, createComplianceReadHandlersFromPublished, obligationsFromPublished } from './index.js'

const source = (data) => ({ datasetRows: (entity) => data[entity] || [] })
const DATA = {
  compliance_obligations: [
    { obligation_id: 'OB-1', name: 'FERPA training', regulation: 'FERPA', cadence: 'annual', owner_id: 'E9', due_date: '2026-12-01', status: 'Current' },
    { obligation_id: 'OB-2', name: 'Safety drill', due_date: '2026-09-01', status: 'Overdue' },
  ],
  compliance_attestations: [
    { obligation_id: 'OB-1', staff_id: 'E1', status: 'Complete', completed_date: '2026-10-01' },
    { obligation_id: 'OB-1', staff_id: 'E2', status: 'Pending' },
  ],
}
const ADMIN = { roles: ['institution-admin'] }

test('published obligations and attestations are read in the shape the service uses', () => {
  assert.deepEqual(obligationsFromPublished(source(DATA))[1], { id: 'OB-2', name: 'Safety drill', regulation: null, cadence: null, ownerId: null, status: 'overdue', dueAt: '2026-09-01T00:00:00.000Z' })
  assert.deepEqual(attestationsFromPublished(source(DATA))[0], { staffId: 'E1', obligationId: 'OB-1', status: 'complete' })
  assert.equal(complianceTablesFromPublished(source({})), null)
  assert.deepEqual(COMPLIANCE_PUBLISHED_ENTITIES, ['compliance_obligations', 'compliance_attestations'])
})

test('a person sees their own published obligations, and completion counts the published attestations only', () => {
  const handlers = createComplianceReadHandlersFromPublished(source(DATA))
  const mine = handlers['highered.compliance.obligation']({ actor: { id: 'E2' }, subject: 'E2' })
  assert.deepEqual(mine.obligations.map((row) => [row.obligationId, row.name, row.outstanding]), [['OB-1', 'FERPA training', true]])
  const completion = handlers['highered.compliance.obligation']({ actor: ADMIN, subject: 'E2', query: { view: 'completion' } })
  assert.deepEqual(completion.obligations.map((row) => [row.obligationId, row.assigned, row.complete, row.outstanding]), [['OB-1', 2, 1, 1], ['OB-2', 0, 0, 0]])
  assert.equal(handlers['highered.compliance.obligation']({ actor: { id: 'E7' }, subject: 'E7' }).found, false, 'no demonstration attestation shows up for a person the college did not assign')
})

test('only obligations published still means no demonstration attestations', () => {
  const handlers = createComplianceReadHandlersFromPublished(source({ compliance_obligations: DATA.compliance_obligations }))
  const completion = handlers['highered.compliance.obligation']({ actor: ADMIN, subject: 'x', query: { view: 'completion' } })
  assert.equal(completion.obligations.reduce((sum, row) => sum + row.assigned, 0), 0)
})

test('with nothing published the reads are the demonstration data, or "not loaded" when it is off', () => {
  const demo = createComplianceReadHandlersFromPublished(source({}))
  assert.equal(demo['highered.compliance.obligation']({ actor: ADMIN, subject: 'x', query: { view: 'completion' } }).found, true)
  const off = createComplianceReadHandlersFromPublished(source({}), { demonstration: false })
  assert.deepEqual(off['highered.compliance.obligation']({ actor: ADMIN, subject: 'E1' }), { found: false, notLoaded: true, message: 'Compliance obligations are not loaded yet.' })
  assert.equal(typeof off['highered.compliance.policy'], 'function')
  assert.equal(off['highered.compliance.policy']({ query: {} }).notLoaded, undefined, 'policy is the product’s own, not the college’s data')
})
