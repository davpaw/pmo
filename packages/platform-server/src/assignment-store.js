import { createEvent } from '../../../src/contracts/event.js'

/**
 * Assignments: which students a staff member works with. A role that works from a caseload (an advisor, a
 * coach, a clinician) reaches another student's record only while an assignment covers that student.
 * Without an assignment there is no access.
 *
 *   advisee   one named student
 *   program   every student whose published program code is this one (the program comes from the loaded
 *             student data, so a student who changes program changes who can see them)
 *
 * The registrar or an administrator sets and ends assignments, never their own, and each change is in the
 * ledger by ids only. Coverage is evaluated on every request, so ending an assignment or letting it lapse
 * takes effect on the next read. A store that cannot be read is an error at startup, never an empty store:
 * silently forgetting that an assignment was ended would reopen access.
 */
export const ASSIGNMENTS_KEY = 'assignments-v1'
export const MAX_PER_REQUEST = 200
const PERSON = /^[A-Za-z0-9][A-Za-z0-9._:@+-]{0,127}$/
const PROGRAM = /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/

export class AssignmentError extends Error {
  constructor(message, code = 'ASSIGNMENT_INVALID', status = 400) {
    super(message)
    this.name = 'AssignmentError'
    this.code = code
    this.status = status
  }
}

export const createAssignmentStore = ({
  storage, key = ASSIGNMENTS_KEY, audit = null, now = () => new Date().toISOString(), programOf = () => null,
} = {}) => {
  if (!storage) throw new TypeError('createAssignmentStore needs storage.')
  const load = () => {
    const raw = storage.getItem(key)
    if (raw === null || raw === undefined) return []
    let parsed
    try { parsed = JSON.parse(raw) } catch { throw new AssignmentError('The assignment store is unreadable. Restore it from backup before starting.', 'ASSIGNMENT_STORE_CORRUPT', 500) }
    if (!Array.isArray(parsed)) throw new AssignmentError('The assignment store is not in the expected shape.', 'ASSIGNMENT_STORE_CORRUPT', 500)
    return parsed
  }
  let items = load()

  const stamp = () => Date.parse(now())
  const live = (item) => !item.endedAt && (!item.endsAt || Date.parse(item.endsAt) > stamp())
  const persist = (next) => {
    storage.setItem(key, JSON.stringify(next))
    items = next
  }
  const record = (type, actor, payload) => audit?.append({
    event: createEvent({ type, entityRefs: [{ type: 'assignment', id: payload.assignmentId }], actor: { kind: 'person', id: actor.id }, at: now(), payload }),
  })
  const view = (item) => ({ ...item, status: item.endedAt ? 'ended' : live(item) ? 'active' : 'lapsed' })
  const same = (a, b) => a.staffId === b.staffId && a.kind === b.kind && a.studentId === b.studentId && a.programCode === b.programCode

  return {
    list: ({ staffId, studentId } = {}) => items.filter((item) => (!staffId || item.staffId === staffId) && (!studentId || item.studentId === studentId)).map(view),
    counts: () => ({ active: items.filter(live).length, total: items.length }),

    /**
     * Assign a staff member to named students or to a program. Existing live assignments are left as they are.
     * @returns {object[]} the assignments created (not the ones that already held)
     */
    assign({ actor, staffId, studentIds, programCode, endsAt = null } = {}) {
      if (!actor?.id) throw new AssignmentError('An assignment is made by a signed-in person.')
      if (typeof staffId !== 'string' || !PERSON.test(staffId.trim())) throw new AssignmentError('staffId must be the sign-in id of the staff member.')
      const staff = staffId.trim()
      if (staff === actor.id) throw new AssignmentError('You cannot assign yourself; someone else must.', 'SELF_ASSIGNMENT', 403)
      const targets = []
      if (programCode !== undefined) {
        if (typeof programCode !== 'string' || !PROGRAM.test(programCode.trim())) throw new AssignmentError('programCode must be a program code such as CS.')
        targets.push({ kind: 'program', programCode: programCode.trim() })
      }
      if (studentIds !== undefined) {
        if (!Array.isArray(studentIds) || !studentIds.length || studentIds.length > MAX_PER_REQUEST) throw new AssignmentError(`studentIds must name between 1 and ${MAX_PER_REQUEST} students.`)
        for (const id of new Set(studentIds)) {
          if (typeof id !== 'string' || !PERSON.test(id.trim())) throw new AssignmentError('Every student id must be a sign-in id.')
          targets.push({ kind: 'advisee', studentId: id.trim() })
        }
      }
      if (!targets.length) throw new AssignmentError('Name studentIds, a programCode, or both.')
      let until = null
      if (endsAt !== null && endsAt !== undefined) {
        const parsed = typeof endsAt === 'string' ? Date.parse(endsAt) : Number.NaN
        if (!Number.isFinite(parsed) || parsed <= stamp()) throw new AssignmentError('endsAt must be a date in the future.')
        until = new Date(parsed).toISOString()
      }

      const created = []
      let next = items
      for (const target of targets) {
        const candidate = { staffId: staff, studentId: null, programCode: null, ...target }
        if (next.some((item) => live(item) && same(item, candidate))) continue
        created.push({ id: `asg-${String(next.length + 1).padStart(6, '0')}`, ...candidate, endsAt: until, assignedBy: actor.id, assignedAt: now(), endedAt: null, endedBy: null })
        next = [...next, created.at(-1)]
      }
      if (!created.length) return []
      persist(next)
      for (const item of created) record('platform.assignment_added', actor, { assignmentId: item.id, staffId: item.staffId, kind: item.kind, studentId: item.studentId, programCode: item.programCode, endsAt: item.endsAt })
      return created.map(view)
    },

    end(id, actor) {
      const found = items.find((item) => item.id === id)
      if (!found) throw new AssignmentError('No such assignment.', 'ASSIGNMENT_NOT_FOUND', 404)
      if (found.endedAt) return view(found)
      const ended = { ...found, endedAt: now(), endedBy: actor.id }
      persist(items.map((item) => (item === found ? ended : item)))
      record('platform.assignment_ended', actor, { assignmentId: found.id, staffId: found.staffId })
      return view(ended)
    },

    /** Does a current assignment put this student with this staff member? Evaluated on every request. */
    covers(staffId, studentId) {
      const own = items.filter((item) => item.staffId === staffId && live(item))
      if (own.some((item) => item.kind === 'advisee' && item.studentId === studentId)) return { ok: true, assignmentId: own.find((item) => item.kind === 'advisee' && item.studentId === studentId).id }
      const programs = own.filter((item) => item.kind === 'program')
      if (!programs.length) return { ok: false }
      const program = programOf(studentId)
      const match = program ? programs.find((item) => item.programCode === program) : null
      return match ? { ok: true, assignmentId: match.id } : { ok: false }
    },
  }
}
