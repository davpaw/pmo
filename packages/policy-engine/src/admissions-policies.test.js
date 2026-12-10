import test from 'node:test'
import assert from 'node:assert/strict'
import { ADMISSIONS_EVALUATION_POLICIES, evaluateAdmissionsPolicies } from './admissions-policies.js'

test('admissions policies produce versioned evidence trace and fail closed on missing evidence', () => {
  assert.equal(ADMISSIONS_EVALUATION_POLICIES.length, 3)
  const complete = evaluateAdmissionsPolicies({ gpa: 3.5, documents: { transcript: true, essay: true, recommendation: true }, school: 'Dietrich School of Arts and Sciences' })
  assert.equal(complete.complete, true)
  assert.equal(complete.decision, 'allow')
  assert.equal(complete.trace.length, 4)
  assert.equal(complete.score, 126)
  const missing = evaluateAdmissionsPolicies({ gpa: 3.5, documents: { transcript: true, essay: false, recommendation: true } })
  assert.equal(missing.complete, false)
  assert.equal(missing.decision, 'require-evidence')
})
