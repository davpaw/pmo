/**
 * Admin-authored fixed schedules for cohort-based programs.
 *
 * Nursing and continuing-education programs often place learners into a
 * prescribed set of sections. This contract lets an authorized administrator
 * author and publish that template, then assign it to eligible learners. The
 * output is intentionally a registration-review handoff; Catalog never claims
 * capacity, enrolls a student, or posts a charge.
 */

export const FIXED_SCHEDULE_PROGRAM_TYPES = Object.freeze(['nursing', 'continuing_education'])
export const FIXED_SCHEDULE_TEMPLATE_STATUSES = Object.freeze(['draft', 'published', 'retired'])
export const FIXED_SCHEDULE_ASSIGNMENT_STATUSES = Object.freeze(['assigned_for_review', 'registration_validated', 'rejected', 'withdrawn'])

const asDate = (value) => value ? new Date(`${String(value).slice(0, 10)}T00:00:00.000Z`) : null
const isValidDate = (value) => value instanceof Date && !Number.isNaN(value.valueOf())
const normalized = (value) => String(value || '').trim().toLowerCase().replace(/[\s-]+/g, '_')
const array = (value) => Array.isArray(value) ? value : []
const stableId = (prefix, values) => `${prefix}-${[...values].join(':').replace(/[^a-zA-Z0-9:_-]/g, '-').toLowerCase()}`

/** Validate a template before its author can publish it. */
export const validateFixedScheduleTemplate = (template = {}) => {
  const errors = []
  if (!template.id) errors.push('id is required')
  if (!template.title) errors.push('title is required')
  if (!FIXED_SCHEDULE_PROGRAM_TYPES.includes(template.programType)) errors.push('programType must be nursing or continuing_education')
  if (!FIXED_SCHEDULE_TEMPLATE_STATUSES.includes(template.status || 'draft')) errors.push('status is invalid')
  if (!template.termId) errors.push('termId is required')
  if (!isValidDate(asDate(template.effectiveFrom))) errors.push('effectiveFrom is required and must be an ISO date')
  if (template.effectiveTo && !isValidDate(asDate(template.effectiveTo))) errors.push('effectiveTo must be an ISO date')
  if (template.effectiveFrom && template.effectiveTo && asDate(template.effectiveFrom) > asDate(template.effectiveTo)) {
    errors.push('effectiveTo must be on or after effectiveFrom')
  }
  if (!Number.isInteger(template.version) || template.version < 1) errors.push('version must be a positive integer')
  if (!array(template.courses).length) errors.push('at least one fixed course is required')
  for (const course of array(template.courses)) {
    if (!course.courseId) errors.push('each fixed course needs courseId')
    if (!course.sectionId) errors.push('each fixed course needs sectionId')
  }
  const sectionIds = array(template.courses).map((course) => course.sectionId)
  if (new Set(sectionIds).size !== sectionIds.length) errors.push('a section can appear only once in a fixed schedule')
  return errors
}

/** Create a normalized, unpublished template for the Catalog Studio admin UI. */
export const createFixedScheduleTemplate = ({
  id,
  title,
  programType,
  termId,
  effectiveFrom,
  effectiveTo,
  audience = {},
  courses = [],
  createdBy,
} = {}) => ({
  id: id || stableId('fixed-schedule', [programType, termId, title || 'draft']),
  title: String(title || '').trim(),
  programType: normalized(programType),
  termId: String(termId || '').trim(),
  effectiveFrom,
  effectiveTo: effectiveTo || null,
  audience: {
    programIds: [...new Set(array(audience.programIds))],
    cohortIds: [...new Set(array(audience.cohortIds))],
    studentTypes: [...new Set(array(audience.studentTypes).map(normalized))],
  },
  courses: array(courses).map((course, index) => ({
    courseId: course.courseId,
    sectionId: course.sectionId,
    sequence: Number.isInteger(course.sequence) ? course.sequence : index + 1,
    credits: Number(course.credits || 0),
  })).sort((left, right) => left.sequence - right.sequence),
  status: 'draft',
  version: 1,
  createdBy: createdBy || null,
})

/** Publishing is a deliberate state transition; the source template is left unchanged. */
export const publishFixedScheduleTemplate = (template = {}, { publishedBy, publishedAt = new Date().toISOString() } = {}) => {
  const candidate = { ...template, status: 'published' }
  const errors = validateFixedScheduleTemplate(candidate)
  if (errors.length) return { template: null, errors }
  return {
    template: {
      ...candidate,
      publishedBy: publishedBy || null,
      publishedAt,
    },
    errors: [],
  }
}

export const isFixedScheduleEffective = (template = {}, at = new Date()) => {
  const quoteDate = at instanceof Date ? at : asDate(at)
  const from = asDate(template.effectiveFrom)
  const to = asDate(template.effectiveTo)
  return Boolean(isValidDate(quoteDate) && isValidDate(from) && quoteDate >= from && (!to || quoteDate <= to))
}

/** Check template audience selection without reading or retaining finance data. */
export const isStudentEligibleForFixedSchedule = (template = {}, student = {}) => {
  const program = student.academicProfile?.programId || student.academicProfile?.program || student.programId || ''
  const studentType = normalized(student.studentType || student.status?.studentType)
  const cohortIds = new Set(array(student.academicProfile?.cohortIds || student.cohortIds))
  const audience = template.audience || {}
  const programMatchesAudience = !array(audience.programIds).length || array(audience.programIds).includes(program)

  // Institutions commonly call this academic path "BSN" rather than
  // "Nursing". An explicitly targeted program ID is therefore authoritative.
  if (template.programType === 'nursing' && !normalized(program).includes('nursing') && !programMatchesAudience) return false
  if (template.programType === 'continuing_education' && studentType !== 'continuing_education') return false
  if (!programMatchesAudience) return false
  if (array(audience.studentTypes).length && !array(audience.studentTypes).map(normalized).includes(studentType)) return false
  if (array(audience.cohortIds).length && !array(audience.cohortIds).some((cohortId) => cohortIds.has(cohortId))) return false
  return true
}

/** List only templates that an admin can meaningfully assign for the selected learner and term. */
export const getAssignableFixedSchedules = ({ templates = [], student = {}, termId, at = new Date() } = {}) =>
  templates.filter((template) => template.status === 'published'
    && (!termId || template.termId === termId)
    && isFixedScheduleEffective(template, at)
    && isStudentEligibleForFixedSchedule(template, student))

/**
 * Create an immutable assignment snapshot. Duplicate assignments are refused;
 * edits should create a later assignment/history record rather than mutating
 * the original admin decision.
 */
export const assignFixedScheduleToStudent = ({
  template,
  student,
  assignedBy,
  assignedAt = new Date().toISOString(),
  existingAssignments = [],
} = {}) => {
  const errors = []
  if (!template) errors.push('template is required')
  if (!student?.id) errors.push('student.id is required')
  if (template && template.status !== 'published') errors.push('only published templates can be assigned')
  if (template && !isFixedScheduleEffective(template, assignedAt)) errors.push('template is not effective on assignment date')
  if (template && student && !isStudentEligibleForFixedSchedule(template, student)) errors.push('student is not eligible for this fixed schedule')
  if (template && student?.id && existingAssignments.some((assignment) => assignment.studentId === student.id
    && assignment.templateId === template.id && assignment.termId === template.termId && assignment.status !== 'withdrawn')) {
    errors.push('student already has an active assignment for this fixed schedule and term')
  }
  if (errors.length) return { assignment: null, errors }

  const assignment = {
    id: stableId('fixed-assignment', [student.id, template.id, template.termId, template.version]),
    studentId: student.id,
    templateId: template.id,
    templateVersion: template.version,
    termId: template.termId,
    programType: template.programType,
    courseSections: template.courses.map((course) => ({ ...course })),
    assignedBy: assignedBy || null,
    assignedAt,
    status: 'assigned_for_review',
    handoff: {
      owner: '@highered/student-registration',
      requiredChecks: ['student eligibility', 'prerequisites', 'time conflicts', 'section capacity', 'holds'],
      action: 'registration_validation',
    },
  }
  return { assignment, errors: [] }
}

/** Minimal admin UI contract: choose a template, review eligible learners, assign. */
export const buildFixedScheduleAdminView = ({ templates = [], selectedTemplateId, eligibleStudents = [] } = {}) => {
  const selectedTemplate = templates.find((template) => template.id === selectedTemplateId) || templates[0] || null
  return {
    title: 'Fixed schedules',
    selectedTemplate: selectedTemplate && {
      id: selectedTemplate.id,
      title: selectedTemplate.title,
      programType: selectedTemplate.programType,
      termId: selectedTemplate.termId,
      courseCount: selectedTemplate.courses?.length || 0,
      status: selectedTemplate.status,
    },
    eligibleStudentCount: eligibleStudents.length,
    controls: [
      { id: 'create_fixed_schedule', label: 'Create fixed schedule' },
      { id: 'assign_fixed_schedule', label: 'Assign to eligible students', disabled: !selectedTemplate || selectedTemplate.status !== 'published' },
    ],
    excludedActions: ['reserve_seat', 'submit_registration', 'bill_student', 'collect_payment'],
  }
}
