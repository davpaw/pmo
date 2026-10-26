import test from 'node:test'
import assert from 'node:assert/strict'
import { createAdmissionsService, createAdmissionsReadHandlers } from './index.js'

test('admissions requirements disclose the configured criteria without changing file access', () => {
  const service = createAdmissionsService(undefined, { criteria: { minGpa: 3.4 } })
  const run = createAdmissionsReadHandlers(service)['highered.admissions.requirements']
  assert.deepEqual(run({ subject: 'nobody' }).decisionCriteria, { minGpa: 3.4 })
  assert.deepEqual(run({ subject: 'nobody' }).received, [])
  assert.throws(() => createAdmissionsService(undefined, { criteria: { minGpa: 5 } }))
})
