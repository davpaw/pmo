import test from 'node:test'
import assert from 'node:assert/strict'
import { createAdmissionsService, createAdmissionsReadHandlers } from './index.js'
test('handoffs are nameless proposals for admitted applicants, never dispatched integrations', () => {
  const service = createAdmissionsService()
  const before = JSON.stringify(service.tables)
  const rows = service.handoffs()
  assert.ok(rows.length)
  assert.ok(rows.every((row) => service.application(row.applicationId).stage === 'admitted' && row.requiresApproval && row.status === 'proposal'))
  assert.ok(rows.every((row) => row.canvas.status === 'not-dispatched' && row.credentialEvaluation.status === 'not-dispatched'))
  assert.doesNotMatch(JSON.stringify(rows), /"(?:name|email|gpa|token|url)"/)
  assert.deepEqual(service.handoffs({ applicationId: 'missing' }), [])
  rows[0].credentialEvaluation.payload.documentTypes.push('mutated')
  assert.equal(JSON.stringify(service.tables), before)
  assert.equal(service.handoffs({ applicationId: rows[0].applicationId }).length, 1)
  const queue = createAdmissionsReadHandlers(service)['highered.admissions.queue']
  assert.ok(!queue.roles.includes('student'))
  assert.ok(queue.run({ query: { handoffs: true } }).handoffs.length <= 50)
})

test('closed planning gaps leave valid empty design records rather than invented deferrals', async () => {
  const { MODULE_DESIGNS, validateModuleDesigns } = await import('../../../src/contracts/module-designs.js')
  assert.deepEqual(validateModuleDesigns(), [])
  for (const id of ['admissions', 'enrollment']) assert.deepEqual(MODULE_DESIGNS.find((card) => card.moduleId === id).gapRecords, [])
  const designs = structuredClone(MODULE_DESIGNS)
  delete designs.find((card) => card.moduleId === 'admissions').gaps
  assert.ok(validateModuleDesigns({ designs }).some((error) => error.includes('remaining gaps')))
})
