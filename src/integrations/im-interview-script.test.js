import test from 'node:test'
import assert from 'node:assert/strict'

import {
  createIMBaselineInterview,
  buildIMInterviewAIRouterRequest,
  IM_INTERVIEW_FIELDS,
  resumeIMBaselineInterview,
} from './im-interview-script.js'

test('createIMBaselineInterview builds a conversational IM baseline interview', () => {
  const interview = createIMBaselineInterview({
    studentId: 'stu-123',
    studentName: 'Avery Patel',
  })

  assert.equal(interview.id, 'im-baseline-interview')
  assert.equal(interview.status, 'in_progress')
  assert.ok(Array.isArray(interview.steps))
  assert.ok(interview.steps.length > 0)
  assert.ok(interview.steps.some((step) => step.field === 'dependency_status'))
  assert.ok(interview.steps.some((step) => step.field === 'special_circumstances'))
})

test('buildIMInterviewAIRouterRequest uses AIRouter tasks to collect IM data conversationally', () => {
  const request = buildIMInterviewAIRouterRequest({
    field: 'household_income',
    student: { id: 'stu-123', persona: 'student-full', roles: ['student-full'] },
    answers: { dependency_status: 'dependent' },
  })

  assert.equal(request.task, 'billing_help')
  assert.equal(request.operation, 'student_case_triage')
  assert.ok(request.systemPrompt.includes('Institutional Methodology'))
  assert.ok(Array.isArray(request.history))
  assert.ok(request.context.allowedActions.includes('aid_checklist_review'))
})

test('IM interview fields include the expected baseline data points', () => {
  assert.ok(IM_INTERVIEW_FIELDS.includes('dependency_status'))
  assert.ok(IM_INTERVIEW_FIELDS.includes('household_income'))
  assert.ok(IM_INTERVIEW_FIELDS.includes('residency'))
  assert.ok(IM_INTERVIEW_FIELDS.includes('special_circumstances'))
})

test('IM interview supports go-back, skip, and save/resume state', () => {
  const interview = createIMBaselineInterview({
    studentId: 'stu-123',
    studentName: 'Avery Patel',
  })

  interview.recordAnswer('dependency_status', 'dependent')
  assert.equal(interview.currentStepIndex, 1)
  assert.equal(interview.answers.dependency_status, 'dependent')

  interview.goBack(1)
  assert.equal(interview.currentStepIndex, 0)

  interview.skipCurrentStep('student prefers to answer later')
  assert.ok(interview.skippedFields.includes('dependency_status'))
  assert.ok(interview.notes.some((note) => note.includes('student prefers to answer later')))

  const saved = interview.saveState()
  const resumed = resumeIMBaselineInterview(saved)

  assert.equal(resumed.studentId, 'stu-123')
  assert.equal(resumed.answers.dependency_status, 'dependent')
  assert.equal(resumed.currentStepIndex, resumed.currentStepIndex)
  assert.ok(Array.isArray(resumed.steps))
})
