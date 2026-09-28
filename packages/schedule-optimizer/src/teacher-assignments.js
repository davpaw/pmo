/**
 * Dean-owned instructional assignments for scheduled sections.
 *
 * This module deliberately assigns a teacher to an already-planned section;
 * it does not modify the teacher's employment record, reserve a room, or
 * publish the section. A teacher receives a schedule only after a dean makes
 * this governed assignment.
 */
export const TEACHING_ASSIGNMENT_STATES = Object.freeze(['assigned', 'withdrawn', 'superseded'])
export const TEACHING_ASSIGNMENT_ROLES = Object.freeze(['lead_instructor', 'co_instructor', 'lab_instructor', 'teaching_assistant'])

const text = (value) => String(value ?? '').trim()
const active = (assignment) => ['assigned'].includes(assignment?.state)
const deanAuthorized = (actor = {}) => {
  const roles = Array.isArray(actor.roles) ? actor.roles : [actor.role]
  return Boolean(text(actor.id)) && roles.some((role) => ['dean', 'associate_dean', 'scheduling_admin'].includes(text(role)))
}

export const validateTeachingAssignment = ({ section, teacher, assignedBy, existingAssignments = [], role = 'lead_instructor' } = {}) => {
  const errors = []
  if (!text(section?.id)) errors.push('section.id is required')
  if (!text(section?.termId)) errors.push('section.termId is required')
  if (!text(section?.slotId)) errors.push('section.slotId is required')
  if (!text(teacher?.id)) errors.push('teacher.id is required')
  if (!deanAuthorized(assignedBy)) errors.push('assignedBy must be an authorized dean or scheduling administrator')
  if (!TEACHING_ASSIGNMENT_ROLES.includes(role)) errors.push('role is invalid')
  if (Array.isArray(teacher?.availableSlotIds) && !teacher.availableSlotIds.includes(section?.slotId)) {
    errors.push('teacher is unavailable for the section slot')
  }
  const teacherAssignments = existingAssignments.filter((assignment) => active(assignment) && assignment.teacherId === teacher?.id && assignment.termId === section?.termId)
  if (teacherAssignments.some((assignment) => assignment.sectionId === section?.id && assignment.role === role)) {
    errors.push('teacher already has this section role')
  }
  if (teacherAssignments.some((assignment) => assignment.slotId === section?.slotId && assignment.sectionId !== section?.id)) {
    errors.push('teacher has a conflicting assigned section in this slot')
  }
  const uniqueSections = new Set(teacherAssignments.map((assignment) => assignment.sectionId))
  if (!uniqueSections.has(section?.id) && Number.isInteger(teacher?.maxSections) && uniqueSections.size >= teacher.maxSections) {
    errors.push('teacher has reached the maximum assigned section load')
  }
  return errors
}

/** Assign a teacher to a planned section; only a dean/scheduling admin can perform this action. */
export const assignTeacherToSection = ({
  section, teacher, assignedBy, existingAssignments = [], role = 'lead_instructor', assignedAt = new Date().toISOString(),
} = {}) => {
  const errors = validateTeachingAssignment({ section, teacher, assignedBy, existingAssignments, role })
  if (errors.length) return { assignment: null, errors }
  return {
    assignment: {
      id: `teaching-assignment-${section.id}-${teacher.id}-${role}`.toLowerCase(),
      sectionId: section.id,
      termId: section.termId,
      slotId: section.slotId,
      roomId: section.roomId || null,
      teacherId: teacher.id,
      role,
      state: 'assigned',
      assignedBy: { id: assignedBy.id, role: Array.isArray(assignedBy.roles) ? assignedBy.roles.find((item) => ['dean', 'associate_dean', 'scheduling_admin'].includes(item)) : assignedBy.role },
      assignedAt,
      policy: 'Only the dean or an authorized scheduling administrator may assign or change a teacher schedule.',
    },
    errors: [],
  }
}

/** Return a teacher-only calendar feed; rosters and peer schedule data stay outside this contract. */
export const buildTeacherSchedule = ({ teacherId, assignments = [], sections = [] } = {}) => {
  const sectionById = new Map(sections.map((section) => [section.id, section]))
  const events = assignments.filter((assignment) => active(assignment) && assignment.teacherId === teacherId)
    .flatMap((assignment) => {
      const section = sectionById.get(assignment.sectionId)
      return section ? [{
        assignmentId: assignment.id, sectionId: section.id, termId: assignment.termId, slotId: assignment.slotId,
        title: section.title || section.courseCode || section.courseId || section.id, roomId: assignment.roomId || section.roomId || null,
        role: assignment.role, state: assignment.state,
      }] : []
    })
    .sort((left, right) => left.slotId.localeCompare(right.slotId) || left.title.localeCompare(right.title))
  return { teacherId: text(teacherId), events, excludedFields: ['student_roster', 'student_contact_details', 'teacher_employment_record'] }
}
