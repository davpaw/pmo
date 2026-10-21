import test from 'node:test'
import assert from 'node:assert/strict'
import { PORTAL_ACCESS_POLICIES } from '@highered/policy-engine'
import { peopleWorkspaceModel, registrationWorkspaceModel, roleProfiles, securityPolicies, segregationCheck } from './portal-data.js'

test('role profiles come from the policy data and keep their shape', () => {
  assert.deepEqual(Object.keys(roleProfiles), ['guest', 'recruit', 'enrollee', 'student-full', 'student-part', 'staff', 'educator', 'institution-admin'])
  assert.deepEqual(roleProfiles['student-part'], { label: 'Part-time Student', description: 'Flexible learning access and reduced load status', color: 'amber' })
})

test('separation-of-duties statements are the explanations of policies the decision point evaluates', () => {
  const explanations = new Set(PORTAL_ACCESS_POLICIES.map((item) => item.explanation))
  assert.equal(securityPolicies.length, 5)
  for (const line of securityPolicies) assert.ok(explanations.has(line), line)
  assert.ok(securityPolicies.includes('A staff member with a concurrent student role cannot self-approve or edit their own grade record.'))
  assert.ok(peopleWorkspaceModel.controlPoints.every((line) => typeof line === 'string' && line.length > 0))
  assert.ok(peopleWorkspaceModel.controlPoints.some((line) => explanations.has(line)))
  assert.ok(registrationWorkspaceModel.approvalGuardrails.some((line) => explanations.has(line)))
})

test('the segregation check shown on the portal is the decision point verdict', () => {
  assert.equal(segregationCheck, 'Self-grade override blocked')
})
