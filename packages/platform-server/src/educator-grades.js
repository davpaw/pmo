import { createEvent } from '../../../src/contracts/event.js'
import { classById, isInstructorOf, rosterOfClass } from './educator-classes.js'

/**
 * Educator grades, held on the server (step 8.81.8).
 *
 * Owner decision (2026-12-14): grades can come from outside, such as Blackboard, or from the Educator module, so every
 * record carries its `source`. This step writes only the instructor's confirmed entries (`educator`); the LMS import
 * (8.81.10) writes `lms` records through the same rules.
 *
 * Rules the store enforces, never the caller:
 *   - an instructor reads and writes only the classes they teach, and only students on that roster;
 *   - nothing is written unless the row is marked confirmed (G-003);
 *   - a class that is waiting for the registrar, or final, refuses a write; the lock is derived from the registrar's
 *     decision on the finalize and unlock requests, never stored (G-008);
 *   - every write and every refusal is written to the audit trail.
 * A store that cannot be read is an error at startup, never an empty store.
 */
export const GRADES_STORE = 'educator-grades-v1'
export const LETTERS = Object.freeze(['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'D-', 'F', 'P', 'NP', 'I'])
export const SOURCES = Object.freeze(['educator', 'lms'])
export const COMMENT_MAX = 200
export const MAX_ENTRIES = 200
export const COURSE = 'course'
export const MAX_ASSIGNMENTS = 30
export const TITLE_MAX = 80
export const REASON_MIN = 10
export const REASON_MAX = 300
const MAX_CHANGES = 500
const POINTS = Object.freeze({ A: 4, 'A-': 3.7, 'B+': 3.3, B: 3, 'B-': 2.7, 'C+': 2.3, C: 2, 'C-': 1.7, 'D+': 1.3, D: 1, 'D-': 0.7, F: 0 })

export const FINALIZE_UNIT = 'highered.records.grade-finalization'
export const UNLOCK_UNIT = 'highered.records.grade-unlock'

export class GradeError extends Error {
  constructor(message, code = 'GRADE_INVALID', details = undefined) {
    super(message)
    this.name = 'GradeError'
    this.code = code
    this.details = details
  }
}

const PENDING = ['drafted', 'policy_checked', 'simulated', 'awaiting_approval']
const DECIDED = ['approved', 'executed']

/**
 * Where a class stands, from the finalize and unlock requests filed for it and what the registrar decided. The newest
 * request decides: a pending finalize waits; an approved one is final; a declined one leaves the class open. A pending
 * unlock keeps it locked; an approved one reopens it; a declined one leaves it final.
 */
export const gradeLockOf = (proposals = [], classId) => {
  const mine = proposals
    .map((proposal) => ({ proposal, step: (proposal.steps || []).find((item) => [FINALIZE_UNIT, UNLOCK_UNIT].includes(item.workUnitId) && item.payload?.classId === classId) }))
    .filter((item) => item.step)
    .sort((a, b) => String(a.proposal.createdAt).localeCompare(String(b.proposal.createdAt)))
  const latest = mine.at(-1)
  if (!latest) return { state: 'open', requestId: null }
  const finalize = latest.step.workUnitId === FINALIZE_UNIT
  const status = latest.proposal.status
  const decided = DECIDED.includes(status), pending = PENDING.includes(status)
  if (finalize) return { state: decided ? 'final' : pending ? 'pending-finalize' : 'open', requestId: latest.proposal.id }
  return { state: decided ? 'open' : pending ? 'pending-unlock' : 'final', requestId: latest.proposal.id }
}

/** Counts and the average are derived from the stored grades (letter grades only in the average). */
export const gradeSummary = (roster, grades) => {
  const graded = roster.filter((student) => grades[student.id]?.grade)
  const points = graded.map((student) => POINTS[grades[student.id].grade]).filter((value) => typeof value === 'number')
  return {
    total: roster.length, graded: graded.length, missing: roster.filter((student) => !grades[student.id]?.grade).map((student) => student.id),
    average: points.length ? Number((points.reduce((sum, value) => sum + value, 0) / points.length).toFixed(2)) : null,
  }
}

const csvCell = (value) => {
  let text = String(value ?? '')
  // A cell a spreadsheet would run as a formula is kept as text.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

/** A class's stored shape. Records written before assignments existed were one flat course grade per student. */
const emptyClass = () => ({ assignments: [], grades: {}, changes: [] })
const migrate = (stored) => {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) throw new GradeError('The grade store is not in the expected shape.', 'GRADE_STORE_CORRUPT')
  const out = {}
  for (const [classId, value] of Object.entries(stored)) out[classId] = value && typeof value === 'object' && 'grades' in value ? { ...emptyClass(), ...value } : { ...emptyClass(), grades: { [COURSE]: value || {} } }
  return out
}

export const createGradeStore = ({ storage, key = GRADES_STORE, audit = null, now = () => new Date().toISOString(), lockOf = () => ({ state: 'open' }) } = {}) => {
  if (!storage) throw new TypeError('createGradeStore needs storage.')
  const load = () => {
    const raw = storage.getItem(key)
    if (raw === null || raw === undefined) return {}
    let parsed
    try { parsed = JSON.parse(raw) } catch { throw new GradeError('The grade store is unreadable. Restore it from backup before starting.', 'GRADE_STORE_CORRUPT') }
    return migrate(parsed)
  }
  let state = load()

  const record = (type, actorId, classId, payload) => audit?.append({
    event: createEvent({ type, entityRefs: [{ type: 'class', id: classId }], actor: { kind: 'person', id: actorId }, at: now(), payload }),
  })
  const refuse = (actorId, classId, code, message, details) => {
    record('educator.grade.refused', actorId, (String(classId ?? '').slice(0, 40) || 'none'), { code })
    throw new GradeError(message, code, details)
  }
  const ownClass = (actorId, classId) => {
    if (typeof classId !== 'string' || !isInstructorOf(actorId, classId)) refuse(actorId, classId, 'NOT_YOUR_CLASS', 'That class is not one you teach.')
  }
  const classOf = (classId) => state[classId] ?? emptyClass()
  const assignmentsOf = (classId) => [{ id: COURSE, title: 'Course grade' }, ...classOf(classId).assignments.map(({ id, title, code }) => ({ id, title, ...(code ? { code } : {}) }))]
  const assignmentOr = (actorId, classId, assignmentId = COURSE) => {
    if (typeof assignmentId !== 'string' || !assignmentsOf(classId).some((item) => item.id === assignmentId)) refuse(actorId, classId, 'ASSIGNMENT_NOT_FOUND', 'That assignment is not in this class.')
    return assignmentId
  }
  const openOr = (actorId, classId) => {
    if (lockOf(classId).state !== 'open') refuse(actorId, classId, 'CLASS_LOCKED', 'This gradebook is waiting for the registrar or is final.')
  }
  const save = (next) => {
    // Persist first: if the write fails, memory still matches disk and the caller sees the error.
    storage.setItem(key, JSON.stringify(next))
    state = next
  }

  return {
    assignments: (classId) => assignmentsOf(classId),
    /** The current grade for one student and assignment, for an import to compare against. Only for an instructor of that class. */
    gradeOf(actorId, classId, assignmentId, studentId) {
      ownClass(actorId, classId)
      return classOf(classId).grades[assignmentId]?.[studentId]?.grade ?? null
    },
    lockState: (classId) => lockOf(classId).state,

    /**
     * A class's grades for one assignment (the course grade by default), its lock state and the derived summary. Only for an
     * instructor of that class. `section` and `studentId` narrow the rows; the summary always covers the whole class.
     */
    read(actorId, classId, { assignmentId = COURSE, section, studentId } = {}) {
      ownClass(actorId, classId)
      assignmentOr(actorId, classId, assignmentId)
      const { roster } = rosterOfClass(actorId, classId)
      const grades = classOf(classId).grades[assignmentId] || {}
      const shown = roster.filter((student) => (!section || student.section === section) && (!studentId || student.id === studentId))
      return {
        classId, assignmentId, assignments: assignmentsOf(classId), lock: lockOf(classId).state, summary: gradeSummary(roster, grades),
        grades: shown.map((student) => ({ studentId: student.id, name: student.name, section: student.section, ...(grades[student.id] ? { grade: grades[student.id].grade, comment: grades[student.id].comment, source: grades[student.id].source, ...(grades[student.id].via ? { via: grades[student.id].via } : {}), at: grades[student.id].at } : {}) })),
      }
    },

    /** Add an assignment to a class the instructor teaches and that is open. */
    addAssignment(actorId, { classId, title, code = null } = {}) {
      ownClass(actorId, classId)
      openOr(actorId, classId)
      const name = String(title ?? '').trim()
      const current = classOf(classId)
      if (name.length < 1 || name.length > TITLE_MAX) refuse(actorId, classId, 'ASSIGNMENT_INVALID', 'An assignment needs a title of 1 to 80 characters.')
      if (current.assignments.length >= MAX_ASSIGNMENTS) refuse(actorId, classId, 'ASSIGNMENT_INVALID', 'A class can have up to 30 assignments.')
      if ([{ title: 'Course grade' }, ...current.assignments].some((item) => item.title.toLowerCase() === name.toLowerCase())) refuse(actorId, classId, 'ASSIGNMENT_INVALID', 'This class already has an assignment with that title.')
      const lmsCode = code === null ? null : String(code).trim().slice(0, 60)
      if (lmsCode !== null && (lmsCode === '' || lmsCode === COURSE || current.assignments.some((item) => item.code === lmsCode))) refuse(actorId, classId, 'ASSIGNMENT_INVALID', 'That assignment code is empty or already used in this class.')
      const assignment = { id: `a-${current.assignments.length + 1}`, title: name, ...(lmsCode === null ? {} : { code: lmsCode }), createdAt: now() }
      save({ ...state, [classId]: { ...current, assignments: [...current.assignments, assignment] } })
      record('educator.assignment.added', actorId, classId, { assignmentId: assignment.id })
      return { classId, assignment: { id: assignment.id, title: assignment.title } }
    },

    /**
     * Write confirmed rows for one assignment. Every row is checked before any is saved, so a refused batch changes nothing.
     * `entries` is `[{ studentId, grade, comment, confirmed }]`.
     */
    write(actorId, { classId, entries, source = 'educator', assignmentId = COURSE, via = null, importId = null } = {}) {
      ownClass(actorId, classId)
      if (!SOURCES.includes(source)) refuse(actorId, classId, 'GRADE_INVALID', 'That grade source is not known.')
      openOr(actorId, classId)
      assignmentOr(actorId, classId, assignmentId)
      if (!Array.isArray(entries) || entries.length === 0 || entries.length > MAX_ENTRIES) refuse(actorId, classId, 'GRADE_INVALID', 'Send between 1 and 200 rows.')
      const { roster } = rosterOfClass(actorId, classId)
      const known = new Set(roster.map((student) => student.id))
      const seen = new Set()
      for (const entry of entries) {
        if (!entry || typeof entry !== 'object') refuse(actorId, classId, 'GRADE_INVALID', 'A row is not in the expected shape.')
        if (entry.confirmed !== true) refuse(actorId, classId, 'NOT_CONFIRMED', 'Nothing is saved until the instructor confirms each row.')
        if (!known.has(entry.studentId)) refuse(actorId, classId, 'STUDENT_NOT_IN_CLASS', 'A student is not on this roster.')
        if (seen.has(entry.studentId)) refuse(actorId, classId, 'GRADE_INVALID', 'A student appears twice in one batch.')
        seen.add(entry.studentId)
        const comment = String(entry.comment ?? '').trim()
        if (!LETTERS.includes(entry.grade) || comment.length > COMMENT_MAX) refuse(actorId, classId, 'GRADE_INVALID', 'A grade or comment is not allowed.')
      }
      const at = now()
      const current = classOf(classId)
      const forAssignment = { ...(current.grades[assignmentId] || {}) }
      const changes = [...current.changes]
      for (const entry of entries) {
        const before = forAssignment[entry.studentId]?.grade ?? null
        forAssignment[entry.studentId] = { grade: entry.grade, comment: String(entry.comment ?? '').trim(), source, ...(via ? { via } : {}), ...(importId ? { importId } : {}), enteredBy: actorId, at }
        if (before !== entry.grade) changes.push({ at, studentId: entry.studentId, assignmentId, from: before, to: entry.grade, source, ...(via ? { via } : {}) })
      }
      save({ ...state, [classId]: { ...current, grades: { ...current.grades, [assignmentId]: forAssignment }, changes: changes.slice(-MAX_CHANGES) } })
      record('educator.grade.written', actorId, classId, { count: entries.length, source, ...(via ? { via } : {}), ...(importId ? { importId } : {}), assignmentId, students: entries.map((entry) => entry.studentId) })
      return { classId, assignmentId, written: entries.length, source, ...(via ? { via } : {}) }
    },

    /**
     * Export one assignment's grades as CSV. A disclosure of education records: the instructor must give a reason, only their
     * own classes are allowed, and the export is audited with the reason and the number of rows.
     */
    exportCsv(actorId, { classId, assignmentId = COURSE, reason } = {}) {
      ownClass(actorId, classId)
      assignmentOr(actorId, classId, assignmentId)
      const why = String(reason ?? '').trim()
      if (why.length < REASON_MIN || why.length > REASON_MAX) refuse(actorId, classId, 'REASON_REQUIRED', 'Say why you are exporting these grades (10 to 300 characters).')
      const { roster } = rosterOfClass(actorId, classId)
      const grades = classOf(classId).grades[assignmentId] || {}
      const title = assignmentsOf(classId).find((item) => item.id === assignmentId).title
      const rows = roster.map((student) => [student.id, student.name, student.section, title, grades[student.id]?.grade ?? '', grades[student.id]?.comment ?? '', grades[student.id]?.source ?? ''])
      const csv = [['Student ID', 'Student', 'Section', 'Assignment', 'Grade', 'Comment', 'Source'], ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
      record('educator.grade.exported', actorId, classId, { assignmentId, rows: rows.length, reason: why })
      return { classId, assignmentId, filename: `${classId}-${assignmentId}-grades.csv`, rows: rows.length, csv }
    },

    /**
     * What the registrar needs to decide a finalize or unlock request: the class's course-grade summary and each change since
     * the previous decision on the class. Held by class, so it needs no instructor identity.
     */
    decisionSummary(classId, sinceAt = null) {
      const found = classById(classId)
      if (!found) return null
      const current = classOf(classId)
      const changes = current.changes.filter((item) => !sinceAt || item.at >= sinceAt)
      const names = new Map(found.roster.map((student) => [student.id, student.name]))
      return {
        classId, title: found.title, since: sinceAt, summary: gradeSummary(found.roster, current.grades[COURSE] || {}), assignments: assignmentsOf(classId).length - 1,
        changes: changes.map((item) => ({ ...item, student: names.get(item.studentId) ?? item.studentId })),
      }
    },
  }
}

/** Read handler for the `class-grades` unit; the signed-in instructor is the actor, never a query field. */
export const createEducatorGradeReadHandlers = (store) => ({
  'highered.records.class-grades': Object.freeze({
    roles: Object.freeze(['educator']),
    run: ({ actor, query = {} }) => {
      const classId = typeof query.classId === 'string' ? query.classId : ''
      try { return { found: true, ...store.read(actor.id, classId, { assignmentId: query.assignmentId || undefined, section: query.section || undefined, studentId: query.studentId || undefined }), basis: 'synthetic-registrar-fixture' } } catch (error) {
        // Another instructor's class answers like one that does not exist.
        if (error instanceof GradeError && error.code === 'NOT_YOUR_CLASS') return { found: false, message: 'No class with that id is one you teach.' }
        throw error
      }
    },
  }),
})
