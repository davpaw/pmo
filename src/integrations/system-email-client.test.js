import test from 'node:test'
import assert from 'node:assert/strict'

import {
  applyAidDecisionToStudentRecord,
  getSystemEmailRuntimeConfig,
  parseSystemDecisionEmail,
} from './system-email-client.js'

test('getSystemEmailRuntimeConfig wires the installation-time email account into a secure default config', () => {
  const config = getSystemEmailRuntimeConfig({
    env: {
      VITE_SYSTEM_EMAIL_ACCOUNT: 'aid-decisions@campus.example',
      VITE_SYSTEM_EMAIL_ENABLED: 'true',
    },
  })

  assert.equal(config.mailbox, 'aid-decisions@campus.example')
  assert.equal(config.mode, 'live')
  assert.equal(config.enabled, true)
})

test('parseSystemDecisionEmail identifies acceptance and denial decisions from the inbox payload', () => {
  const accepted = parseSystemDecisionEmail({
    from: 'aid-decisions@campus.example',
    subject: 'Aid award decision: accepted',
    body: 'Student ID: stu-123\nAward amount: $8,500.\nCongratulations, your aid package has been approved.',
    studentId: 'stu-123',
  })

  const denied = parseSystemDecisionEmail({
    from: 'aid-decisions@campus.example',
    subject: 'Aid award decision: denied',
    body: 'Student ID: stu-123\nWe are unable to award funding this cycle. Your application was denied for incomplete verification.',
    studentId: 'stu-123',
  })

  assert.equal(accepted.decision, 'accepted')
  assert.equal(accepted.awardAmount, 8500)
  assert.equal(denied.decision, 'denied')
  assert.equal(denied.summary.includes('denied'), true)
})

test('applyAidDecisionToStudentRecord updates the student record and creates the aid portal message payload', () => {
  const result = applyAidDecisionToStudentRecord({
    student: {
      id: 'stu-123',
      name: 'Avery Patel',
      status: {
        financialAid: 'Pending',
        activeHolds: 0,
      },
    },
    inboundEmail: {
      from: 'aid-decisions@campus.example',
      subject: 'Aid award decision: accepted',
      body: 'Student ID: stu-123\nAward amount: $12,500.\nCongratulations, your grant request was approved.',
      studentId: 'stu-123',
    },
  })

  assert.equal(result.applied, true)
  assert.equal(result.updatedStudent.status.financialAid, 'Accepted')
  assert.equal(result.portalMessage.subject.includes('accepted'), true)
  assert.equal(result.portalMessage.unread, 1)
})
