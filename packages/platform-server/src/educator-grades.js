import { createEvent } from '../../../src/contracts/event.js'
import { isInstructorOf, rosterOfClass } from './educator-classes.js'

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

export const createGradeStore = ({ storage, key = GRADES_STORE, audit = null, now = () => new Date().toISOString(), lockOf = () => ({ state: 'open' }) } = {}) => {
  if (!storage) throw new TypeError('createGradeStore needs storage.')
  const load = () => {
    const raw = storage.getItem(key)
    if (raw === null || raw === undefined) return {}
    let parsed
    try { parsed = JSON.parse(raw) } catch { throw new GradeError('The grade store is unreadable. Restore it from backup before starting.', 'GRADE_STORE_CORRUPT') }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new GradeError('The grade store is not in the expected shape.', 'GRADE_STORE_CORRUPT')
    return parsed
  }
  let state = load()

  const record = (type, actorId, classId, payload) => audit?.append({
    event: createEvent({ type, entityRefs: [{ type: 'class', id: classId }], actor: { kind: 'person', id: actorId }, at: now(), payload }),
  })
  const refuse = (actorId, classId, code, message, details) => {
    record('educator.grade.refused', actorId, String(classId).slice(0, 40), { code })
    throw new GradeError(message, code, details)
  }
  const ownClass = (actorId, classId) => {
    if (typeof classId !== 'string' || !isInstructorOf(actorId, classId)) refuse(actorId, classId, 'NOT_YOUR_CLASS', 'That class is not one you teach.')
  }

  return {
    /** A class's grades, its lock state and the summary derived from them. Only for an instructor of that class. */
    read(actorId, classId) {
      ownClass(actorId, classId)
      const { roster } = rosterOfClass(actorId, classId)
      const grades = state[classId] || {}
      const lock = lockOf(classId)
      return { classId, lock: lock.state, summary: gradeSummary(roster, grades), grades: roster.map((student) => ({ studentId: student.id, name: student.name, section: student.section, ...(grades[student.id] ? { grade: grades[student.id].grade, comment: grades[student.id].comment, source: grades[student.id].source, at: grades[student.id].at } : {}) })) }
    },

    /**
     * Write confirmed rows. Every row is checked before any is saved, so a refused batch changes nothing.
     * `entries` is `[{ studentId, grade, comment, confirmed }]`.
     */
    write(actorId, { classId, entries, source = 'educator' } = {}) {
      ownClass(actorId, classId)
      if (!SOURCES.includes(source)) refuse(actorId, classId, 'GRADE_INVALID', 'That grade source is not known.')
      if (lockOf(classId).state !== 'open') refuse(actorId, classId, 'CLASS_LOCKED', 'This gradebook is waiting for the registrar or is final.')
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
      const next = { ...state, [classId]: { ...(state[classId] || {}) } }
      for (const entry of entries) next[classId][entry.studentId] = { grade: entry.grade, comment: String(entry.comment ?? '').trim(), source, enteredBy: actorId, at }
      // Persist first: if the write fails, memory still matches disk and the caller sees the error.
      storage.setItem(key, JSON.stringify(next))
      state = next
      record('educator.grade.written', actorId, classId, { count: entries.length, source, students: entries.map((entry) => entry.studentId) })
      return { classId, written: entries.length, source }
    },
  }
}

/** Read handler for the `class-grades` unit; the signed-in instructor is the actor, never a query field. */
export const createEducatorGradeReadHandlers = (store) => ({
  'highered.records.class-grades': Object.freeze({
    roles: Object.freeze(['educator']),
    run: ({ actor, query = {} }) => {
      const classId = typeof query.classId === 'string' ? query.classId : ''
      try { return { found: true, ...store.read(actor.id, classId), basis: 'synthetic-registrar-fixture' } } catch (error) {
        // Another instructor's class answers like one that does not exist.
        if (error instanceof GradeError && error.code === 'NOT_YOUR_CLASS') return { found: false, message: 'No class with that id is one you teach.' }
        throw error
      }
    },
  }),
})
