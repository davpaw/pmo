import { createEvent } from '../../../src/contracts/event.js'

/**
 * The registration changes the platform can already see in the college's published records (step 8.23.22; decision in step 8.23.20).
 * When a published import changes a hold or an enrollment, the change is also appended to the ledger as its own event, so the
 * registrar's attention items can be evaluated from events rather than from a screen:
 *
 *   registration.hold_placed    a hold is now active that was not (new, or placed again after it was released)
 *   registration.hold_removed   a hold that was active is now released
 *   registration.course_dropped an enrollment that stood is now dropped (a swap is its own event, enrollment.swapped)
 *   records.grade_amended       a grade that was recorded is now a different one (step 8.23.23); the event never carries either grade
 *   registration.section_cancelled  a section that was published and not cancelled is now cancelled (step 8.23.29); it carries the count of students
 *                                   enrolled in it and no student, so it is about no person
 *
 *   records.transfer_transcript_arrived  a transfer credits row is now awaiting evaluation that was not (step 8.23.30); it carries the count of
 *                                   credits awaiting evaluation for that student, never the sending institution, a course or a credit value
 *   academics.requirement_changed   a requirement that stood in the published program requirements is now different (step 8.23.31); it carries the
 *                                   program code and the count of students in that program, so it is about no person
 *
 * Each event names the person who published the change as its actor, the publication (`import.published`) as its cause, and the
 * dataset version in force as its version. The student is an entity reference, so the event is read only by those who may read that
 * student, in the records workspace (event-read-access.js); the payload holds codes and ids only, never a name, a label, an owner or
 * a free-text note (G-006). A row sent again unchanged is not a change and records nothing. Ids are fixed by publication and record,
 * so a retry cannot duplicate an event.
 */
export const REGISTRATION_EVENT_TYPES = Object.freeze({ holdPlaced: 'registration.hold_placed', holdRemoved: 'registration.hold_removed', courseDropped: 'registration.course_dropped', gradeAmended: 'records.grade_amended', sectionCancelled: 'registration.section_cancelled', transferArrived: 'records.transfer_transcript_arrived', requirementChanged: 'academics.requirement_changed' })
export const REGISTRATION_EVENT_WORKSPACE = 'records'

const code = (value) => String(value ?? '').replace(/[^A-Za-z0-9._\- ]/g, '').trim().slice(0, 40)

/** What a changed row means, as an event type and its payload, or null when it is no change worth recording. */
export const registrationChangeOf = (entity, row, held, { enrolled = () => 0, awaiting = () => 0, inProgram = () => 0 } = {}) => {
  const before = held?.status
  if (entity === 'holds') {
    if (row.status === 'active' && (before === undefined || before === 'released')) return { type: REGISTRATION_EVENT_TYPES.holdPlaced, refs: [{ type: 'hold', id: code(row.hold_code) }], payload: { holdCode: code(row.hold_code), holdType: code(row.hold_type), blocksRegistration: ['yes', 'true'].includes(String(row.blocks_registration).toLowerCase()) } }
    if (row.status === 'released' && before === 'active') return { type: REGISTRATION_EVENT_TYPES.holdRemoved, refs: [{ type: 'hold', id: code(row.hold_code) }], payload: { holdCode: code(row.hold_code), holdType: code(row.hold_type) } }
  }
  if (entity === 'enrollments' && row.status === 'dropped' && before !== undefined && before !== 'dropped') {
    return { type: REGISTRATION_EVENT_TYPES.courseDropped, refs: [{ type: 'section', id: `${code(row.term_code)}-${code(row.course_code)}-${code(row.section_code)}` }], payload: { termCode: code(row.term_code), courseCode: code(row.course_code), sectionCode: code(row.section_code) } }
  }
  // A section the department cancelled after it was published. An empty status is an active section; a section first sent as cancelled was never seen running.
  if (entity === 'sections' && held && String(row.status ?? '').toLowerCase() === 'cancelled' && String(held.status ?? '').toLowerCase() !== 'cancelled') {
    return { type: REGISTRATION_EVENT_TYPES.sectionCancelled, refs: [{ type: 'section', id: `${code(row.term_code)}-${code(row.course_code)}-${code(row.section_code)}` }], aboutNoOne: true, payload: { termCode: code(row.term_code), courseCode: code(row.course_code), sectionCode: code(row.section_code), affectedStudents: enrolled(row) } }
  }
  // A requirement that was published and is now a different one (its kind, the credits or the courses needed). A first load, and a row sent again, record nothing.
  if (entity === 'program_requirements' && held && ['kind', 'credits_needed', 'courses_needed'].some((field) => String(row[field] ?? '') !== String(held[field] ?? ''))) {
    return { type: REGISTRATION_EVENT_TYPES.requirementChanged, refs: [{ type: 'program', id: code(row.program_code) }], aboutNoOne: true, payload: { programCode: code(row.program_code), affectedStudents: inProgram(row) } }
  }
  // A transcript that arrived: credits now awaiting evaluation that were not (a new row, or one that stood with another status).
  if (entity === 'transfer_credits' && String(row.status ?? '').toLowerCase() === 'awaiting' && String(held?.status ?? '').toLowerCase() !== 'awaiting') {
    return { type: REGISTRATION_EVENT_TYPES.transferArrived, refs: [], payload: { awaitingCredits: awaiting(row) } }
  }
  // A grade that was recorded and is now a different one. The event says that it happened and to whom, never what the grade was or became.
  if (entity === 'grades' && held && String(held.grade ?? '') !== '' && String(row.grade ?? '') !== String(held.grade)) {
    return { type: REGISTRATION_EVENT_TYPES.gradeAmended, refs: [{ type: 'course', id: `${code(row.term_code)}-${code(row.course_code)}` }], payload: { termCode: code(row.term_code), courseCode: code(row.course_code), affectedStudents: 1 } }
  }
  return null
}

export const recordRegistrationChanges = ({ audit, actor, batch, rows, standing, cause, datasetVersion, at, enrollmentRows = () => [], transferRows = () => [], studentRows = () => [] }) => {
  if (!['holds', 'enrollments', 'grades', 'sections', 'transfer_credits', 'program_requirements'].includes(batch.entity)) return []
  const written = []
  for (const [index, row] of rows.entries()) {
    const key = [row.student_id ?? row.program_code, ...(batch.entity === 'holds' ? [row.hold_code] : batch.entity === 'grades' ? [row.term_code, row.course_code] : batch.entity === 'transfer_credits' ? [row.transfer_id] : batch.entity === 'program_requirements' ? [row.requirement_code] : [row.term_code, row.course_code, row.section_code])].join('|')
    const enrolled = (section) => enrollmentRows().filter((item) => item.term_code === section.term_code && item.course_code === section.course_code && item.section_code === section.section_code && String(item.status ?? '').toLowerCase() !== 'dropped').length
    const awaiting = (item) => transferRows().filter((other) => other.student_id === item.student_id && String(other.status ?? '').toLowerCase() === 'awaiting').length
    const change = registrationChangeOf(batch.entity, row, standing[index], { enrolled, awaiting, inProgram: (item) => studentRows().filter((other) => other.program_code === item.program_code).length })
    if (!change || (!change.aboutNoOne && !code(row.student_id))) continue
    const payload = { ...change.payload, workspaceId: REGISTRATION_EVENT_WORKSPACE, importId: batch.id, cause: 'import_published' }
    const event = createEvent({
      id: `event-registration-${batch.id}-${change.type.split('.')[1]}-${key.replace(/[^A-Za-z0-9]/g, '_')}`, type: change.type,
      entityRefs: [...(change.aboutNoOne ? [] : [{ type: 'student', id: String(row.student_id) }]), ...change.refs.filter((ref) => ref.id)],
      actor: { kind: 'person', id: actor.id }, at, causedBy: { eventId: cause.id },
      policyVersions: [{ id: `dataset.${batch.entity}`, version: Number.isInteger(datasetVersion) && datasetVersion >= 1 ? datasetVersion : 1 }],
      payload,
    })
    audit.append({ event })
    written.push(event)
  }
  return written
}
