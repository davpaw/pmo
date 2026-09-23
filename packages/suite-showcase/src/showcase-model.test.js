import test from 'node:test'
import assert from 'node:assert/strict'
import { buildRoleApplicationView, ROLE_APPLICATIONS } from './showcase-model.js'

test('sales showcase ships distinct, decision-first role applications', () => {
  assert.deepEqual(ROLE_APPLICATIONS.map((application) => application.id), ['student-success', 'admissions-yield', 'academic-operations', 'campus-operations'])
  for (const application of ROLE_APPLICATIONS) {
    assert.equal(application.modules.length, 4)
    assert.equal(application.decisions.length, 3)
    assert.match(application.api, /^highered\./)
  }
  assert.equal(buildRoleApplicationView('missing').id, 'student-success')
})
