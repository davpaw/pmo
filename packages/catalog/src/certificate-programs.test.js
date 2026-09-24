import assert from 'node:assert/strict'
import test from 'node:test'

import { createCertificateProgram, determineCertificateCompletion, validateCertificateProgram } from './certificate-programs.js'

const program = () => createCertificateProgram({
  id: 'certificate-community-data', title: 'Community Data Certificate', catalogReleaseId: 'catalog-2026-fall', effectiveFrom: '2026-08-01', version: 3,
  requirements: [
    { id: 'data-grade', label: 'Data Foundations', type: 'grade_minimum', courseIds: ['CE-DATA-101'], minimumGrade: 'B' },
    { id: 'ethics-attendance', label: 'Data Ethics attendance', type: 'attendance_percent', courseIds: ['CE-DATA-102'], minimum: 80 },
  ],
})

test('certificate candidate combines verified grade and attendance success criteria', () => {
  const certificate = program()
  assert.deepEqual(validateCertificateProgram(certificate), [])
  const result = determineCertificateCompletion({
    program: certificate, studentId: 'learner-1', determinedAt: '2026-12-18T16:00:00Z',
    attempts: [{ courseId: 'CE-DATA-101', grade: 'B', status: 'completed' }],
    attendance: [{ courseId: 'CE-DATA-102', attendancePercent: 84, verified: true }],
  })
  assert.equal(result.candidate.state, 'eligible_for_records_review')
  assert.match(result.candidate.policy, /Registrar\/Records approval/)
})

test('unverified or insufficient attendance does not make a credential candidate eligible', () => {
  const result = determineCertificateCompletion({
    program: program(), studentId: 'learner-1',
    attempts: [{ courseId: 'CE-DATA-101', grade: 'A', status: 'completed' }],
    attendance: [{ courseId: 'CE-DATA-102', attendancePercent: 79, verified: true }],
  })
  assert.equal(result.candidate.state, 'incomplete')
  assert.equal(result.candidate.requirements.find((item) => item.requirementId === 'ethics-attendance').satisfied, false)
})

test('certificate policy can use a program-level attendance target rather than a per-class target', () => {
  const rolledUp = createCertificateProgram({
    id: 'certificate-weekend-leadership', title: 'Weekend Leadership Certificate', catalogReleaseId: 'catalog-2026-fall', effectiveFrom: '2026-08-01',
    requirements: [{ id: 'program-attendance', label: 'Program attendance', type: 'program_attendance_percent', courseIds: ['CE-LEAD-101', 'CE-LEAD-102'], minimum: 80 }],
  })
  const result = determineCertificateCompletion({
    program: rolledUp, studentId: 'learner-2',
    attendance: [{ courseId: 'CE-LEAD-101', attendancePercent: 75, verified: true }, { courseId: 'CE-LEAD-102', attendancePercent: 90, verified: true }],
  })
  assert.equal(result.candidate.state, 'eligible_for_records_review')
  assert.equal(result.candidate.requirements[0].calculatedAttendancePercent, 82.5)
})
