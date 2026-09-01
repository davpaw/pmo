import test from 'node:test'
import assert from 'node:assert/strict'

import { buildStudentAidIntegrationResponse, resolveStudentAidStatus } from './student-aid-integration.js'

test('resolveStudentAidStatus maps student status values to the portal contract states', () => {
  assert.equal(resolveStudentAidStatus({ financialAid: 'Active', activeHolds: 0 }), 'awarded')
  assert.equal(resolveStudentAidStatus({ financialAid: 'Pending', activeHolds: 1 }), 'blocked')
  assert.equal(resolveStudentAidStatus({ financialAid: 'In review', activeHolds: 0 }), 'in_review')
  assert.equal(resolveStudentAidStatus({ financialAid: 'Denied', activeHolds: 0 }), 'rejected')
  assert.equal(resolveStudentAidStatus({ financialAid: 'N/A', activeHolds: 0 }), 'not_started')
})

test('buildStudentAidIntegrationResponse preserves the aid contract payload shape', () => {
  const result = buildStudentAidIntegrationResponse({
    studentId: 'stu-123',
    lifecycleStage: 'enrolled',
    aidStatus: 'awarded',
    awardSummary: 'Awarded $8,500',
    requiredDocuments: ['Tax transcript'],
    activeHolds: [{ id: 'hold-1', type: 'financial', severity: 'medium', isBlocking: true, owner: 'aid' }],
    nextAction: 'Review award details',
  })

  assert.equal(result.studentId, 'stu-123')
  assert.equal(result.aidStatus, 'awarded')
  assert.equal(result.awardSummary, 'Awarded $8,500')
  assert.deepEqual(result.requiredDocuments, ['Tax transcript'])
  assert.equal(result.nextAction, 'Review award details')
})
