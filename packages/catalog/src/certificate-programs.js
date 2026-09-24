/**
 * Versioned certificate definitions and advisory completion determination.
 *
 * This module can identify a completion candidate from official evidence. It
 * cannot confer a credential, write a transcript, or issue a legal document.
 */

export const CERTIFICATE_REQUIREMENT_TYPES = Object.freeze(['grade_minimum', 'pass', 'attendance_percent', 'assessment_minimum', 'instructor_approval', 'program_gpa_minimum', 'program_attendance_percent'])
export const CERTIFICATE_CANDIDATE_STATES = Object.freeze(['incomplete', 'eligible_for_records_review'])

const clone = (value) => JSON.parse(JSON.stringify(value))
const text = (value) => String(value ?? '').trim()
const unique = (values = []) => [...new Set((Array.isArray(values) ? values : []).map(text).filter(Boolean))]
const number = (value) => Number.isFinite(Number(value)) ? Number(value) : null
const gradePoints = Object.freeze({ A: 4, 'A-': 3.7, 'B+': 3.3, B: 3, 'B-': 2.7, 'C+': 2.3, C: 2, 'C-': 1.7, 'D+': 1.3, D: 1, F: 0 })
const isCompleted = (attempt) => ['completed', 'transfer_completed'].includes(text(attempt?.status).toLowerCase())

export const createCertificateProgram = ({ id, title, catalogReleaseId, effectiveFrom, requirements = [], completionPolicy = {}, version = 1 } = {}) => ({
  id: text(id), title: text(title), type: 'certificate', catalogReleaseId: text(catalogReleaseId), effectiveFrom: text(effectiveFrom),
  version: Number(version), requirements: clone(requirements), completionPolicy: clone(completionPolicy),
})

export const validateCertificateProgram = (program = {}) => {
  const errors = []
  if (!text(program.id) || !text(program.title) || !text(program.catalogReleaseId) || !text(program.effectiveFrom)) errors.push('certificate id, title, catalogReleaseId, and effectiveFrom are required')
  if (!Number.isInteger(program.version) || program.version < 1) errors.push('certificate version must be a positive integer')
  if (!Array.isArray(program.requirements) || !program.requirements.length) errors.push('certificate requirements are required')
  const ids = new Set()
  for (const requirement of program.requirements || []) {
    if (!text(requirement.id) || !text(requirement.label)) errors.push('each certificate requirement needs id and label')
    if (ids.has(requirement.id)) errors.push(`duplicate certificate requirement id: ${requirement.id}`)
    ids.add(requirement.id)
    if (!CERTIFICATE_REQUIREMENT_TYPES.includes(requirement.type)) errors.push(`${requirement.id || 'requirement'} has an invalid type`)
    if (!unique(requirement.courseIds).length) errors.push(`${requirement.id || 'requirement'} requires courseIds`)
    if (requirement.type === 'grade_minimum' && !(text(requirement.minimumGrade).toUpperCase() in gradePoints)) errors.push(`${requirement.id}: minimumGrade is invalid`)
    if (['attendance_percent', 'assessment_minimum', 'program_attendance_percent'].includes(requirement.type) && (number(requirement.minimum) === null || number(requirement.minimum) < 0 || number(requirement.minimum) > 100)) errors.push(`${requirement.id}: minimum must be between zero and 100`)
    if (requirement.type === 'program_gpa_minimum' && (number(requirement.minimum) === null || number(requirement.minimum) < 0 || number(requirement.minimum) > 4)) errors.push(`${requirement.id}: GPA minimum must be between zero and 4`)
  }
  return unique(errors)
}

const courseAttempts = (courseIds, attempts) => (attempts || []).filter((attempt) => isCompleted(attempt) && courseIds.includes(text(attempt.courseId)))
const attendanceFor = (courseIds, attendance) => (attendance || []).filter((item) => item?.verified === true && courseIds.includes(text(item.courseId)))
const assessmentFor = (courseIds, assessments) => (assessments || []).filter((item) => item?.verified === true && courseIds.includes(text(item.courseId)))

const evaluateRequirement = (requirement, { attempts = [], attendance = [], assessments = [], approvals = [] } = {}) => {
  const courseIds = unique(requirement.courseIds)
  const attemptsForRequirement = courseAttempts(courseIds, attempts)
  const attendanceEvidence = attendanceFor(courseIds, attendance)
  const assessmentEvidence = assessmentFor(courseIds, assessments)
  const approvalEvidence = (approvals || []).filter((item) => item?.approved === true && courseIds.includes(text(item.courseId)))
  if (requirement.type === 'grade_minimum') {
    const minimum = gradePoints[text(requirement.minimumGrade).toUpperCase()]
    const qualifying = courseIds.filter((courseId) => attemptsForRequirement.some((attempt) => gradePoints[text(attempt.grade).toUpperCase()] >= minimum && text(attempt.courseId) === courseId))
    return { requirementId: requirement.id, satisfied: qualifying.length === courseIds.length, evidence: attemptsForRequirement, remainingCourseIds: courseIds.filter((courseId) => !qualifying.includes(courseId)), message: `${requirement.minimumGrade} or higher is required.` }
  }
  if (requirement.type === 'pass') {
    const qualifying = courseIds.filter((courseId) => attemptsForRequirement.some((attempt) => {
      const grade = text(attempt.grade).toUpperCase()
      return text(attempt.courseId) === courseId && (['PASS', 'P'].includes(grade) || (gradePoints[grade] !== undefined && gradePoints[grade] > 0))
    }))
    return { requirementId: requirement.id, satisfied: qualifying.length === courseIds.length, evidence: attemptsForRequirement, remainingCourseIds: courseIds.filter((courseId) => !qualifying.includes(courseId)), message: 'A passing outcome is required.' }
  }
  if (requirement.type === 'attendance_percent') {
    const qualifying = courseIds.filter((courseId) => attendanceEvidence.some((item) => text(item.courseId) === courseId && number(item.attendancePercent) !== null && number(item.attendancePercent) >= number(requirement.minimum)))
    return { requirementId: requirement.id, satisfied: qualifying.length === courseIds.length, evidence: attendanceEvidence, remainingCourseIds: courseIds.filter((courseId) => !qualifying.includes(courseId)), message: `${requirement.minimum}% verified attendance is required.` }
  }
  if (requirement.type === 'assessment_minimum') {
    const qualifying = courseIds.filter((courseId) => assessmentEvidence.some((item) => text(item.courseId) === courseId && number(item.scorePercent) !== null && number(item.scorePercent) >= number(requirement.minimum)))
    return { requirementId: requirement.id, satisfied: qualifying.length === courseIds.length, evidence: assessmentEvidence, remainingCourseIds: courseIds.filter((courseId) => !qualifying.includes(courseId)), message: `${requirement.minimum}% verified assessment score is required.` }
  }
  if (requirement.type === 'program_gpa_minimum') {
    const completed = courseIds.map((courseId) => attemptsForRequirement.find((attempt) => text(attempt.courseId) === courseId && gradePoints[text(attempt.grade).toUpperCase()] !== undefined)).filter(Boolean)
    const gpa = completed.length === courseIds.length ? completed.reduce((sum, attempt) => sum + gradePoints[text(attempt.grade).toUpperCase()], 0) / completed.length : null
    return { requirementId: requirement.id, satisfied: gpa !== null && gpa >= number(requirement.minimum), evidence: completed, remainingCourseIds: courseIds.filter((courseId) => !completed.some((attempt) => text(attempt.courseId) === courseId)), calculatedGpa: gpa, message: `${requirement.minimum} cumulative GPA across the certificate courses is required.` }
  }
  if (requirement.type === 'program_attendance_percent') {
    const completed = courseIds.map((courseId) => attendanceEvidence.find((item) => text(item.courseId) === courseId && number(item.attendancePercent) !== null)).filter(Boolean)
    const attendancePercent = completed.length === courseIds.length ? completed.reduce((sum, item) => sum + number(item.attendancePercent), 0) / completed.length : null
    return { requirementId: requirement.id, satisfied: attendancePercent !== null && attendancePercent >= number(requirement.minimum), evidence: completed, remainingCourseIds: courseIds.filter((courseId) => !completed.some((item) => text(item.courseId) === courseId)), calculatedAttendancePercent: attendancePercent, message: `${requirement.minimum}% cumulative verified attendance across the certificate courses is required.` }
  }
  const qualifying = courseIds.filter((courseId) => approvalEvidence.some((item) => text(item.courseId) === courseId))
  return { requirementId: requirement.id, satisfied: qualifying.length === courseIds.length, evidence: approvalEvidence, remainingCourseIds: courseIds.filter((courseId) => !qualifying.includes(courseId)), message: 'Instructor approval is required.' }
}

/** Build a version-bound completion candidate from authoritative record evidence. */
export const determineCertificateCompletion = ({ program, studentId, attempts = [], attendance = [], assessments = [], approvals = [], determinedAt = new Date().toISOString() } = {}) => {
  const errors = validateCertificateProgram(program)
  if (!text(studentId)) errors.push('studentId is required')
  if (errors.length) return { candidate: null, errors }
  const requirements = program.requirements.map((requirement) => evaluateRequirement(requirement, { attempts, attendance, assessments, approvals }))
  const complete = requirements.every((requirement) => requirement.satisfied)
  return {
    candidate: {
      id: `certificate-candidate-${program.id}-${studentId}-v${program.version}`,
      state: complete ? 'eligible_for_records_review' : 'incomplete', studentId: text(studentId),
      programSnapshot: { id: program.id, title: program.title, version: program.version, catalogReleaseId: program.catalogReleaseId, effectiveFrom: program.effectiveFrom },
      requirements, determinedAt,
      policy: 'This is a Degree Audit completion candidate. Registrar/Records approval is required before transcript posting or legal certificate issuance.',
    },
    errors: [],
  }
}
