/**
 * Gradebook rules for the Educator module (step 8.81.3). Pure functions: counts and the average are derived from the
 * stored grades, never typed (G-008), and the lock state is derived from the registrar's decisions on the requests.
 */
export const LETTER_POINTS = Object.freeze({ A: 4.0, 'A-': 3.7, 'B+': 3.3, B: 3.0, 'B-': 2.7, 'C+': 2.3, C: 2.0, 'C-': 1.7, 'D+': 1.3, D: 1.0, 'D-': 0.7, F: 0.0 })
export const GRADES = Object.freeze([...Object.keys(LETTER_POINTS), 'P', 'NP', 'I'])
export const COMMENT_MAX = 200
export const REASON_MIN = 3
export const REASON_MAX = 300

export const validGrade = (value) => GRADES.includes(value)

/** Graded count, class average (letter grades only; P, NP and I are not averaged) and the students with no grade. */
export const summaryOf = (roster, grades) => {
  const graded = roster.filter((student) => grades[student.id]?.grade)
  const points = graded.map((student) => LETTER_POINTS[grades[student.id].grade]).filter((value) => typeof value === 'number')
  return {
    total: roster.length, graded: graded.length, missing: roster.filter((student) => !grades[student.id]?.grade).map((student) => student.name),
    average: points.length ? Number((points.reduce((sum, value) => sum + value, 0) / points.length).toFixed(2)) : null,
  }
}

/**
 * Where a class's gradebook stands. `requests` is the class's finalize and unlock requests, oldest first, each
 * `{ kind: 'finalize' | 'unlock', proposalId }`; `proposals` are the registrar's decisions. The newest request decides:
 * a pending finalize is `pending-finalize`, an approved one `final`, a declined one `open`; a pending unlock keeps the
 * book `pending-unlock` (still locked), an approved one reopens it and a declined one leaves it `final`.
 */
export const lockOf = (requests = [], proposals = []) => {
  const latest = requests.at(-1)
  if (!latest) return { state: 'open', reason: null }
  const proposal = proposals.find((item) => item.id === latest.proposalId)
  const status = proposal?.status ?? 'pending'
  const reason = proposal?.decision?.reason ?? null
  if (latest.kind === 'finalize') return { state: status === 'approved' ? 'final' : status === 'pending' ? 'pending-finalize' : 'open', reason }
  return { state: status === 'approved' ? 'open' : status === 'pending' ? 'pending-unlock' : 'final', reason }
}

export const isLocked = (state) => state !== 'open'
