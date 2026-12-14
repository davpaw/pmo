// The Support screen's rules, with no markup: the support types, a suggestion from the student's own words, the checks on a
// request, and the support requests among the student's requests. The suggestion is a draft the student can change; nothing
// is sent until they confirm, and no time is ever invented here (8.27.9).
export const SUPPORT_TYPES = Object.freeze(['advising', 'learning-center', 'tutoring'])
export const SUPPORT_UNIT = 'highered.support.appointment'
export const NEED_MAX = 500
export const emptySupportUi = () => ({ need: '', type: null, share: true, suggestion: null, confirm: false, errors: {}, notice: null })

// Words that point to a support type, in the languages the product ships in. A word list is a hint, never a decision.
const HINTS = Object.freeze({
  advising: ['advis', 'major', 'program', 'degree', 'graduat', 'requirement', 'course plan', 'drop a class', 'asesor', 'carrera', 'especialidad', 'graduar', 'requisito', 'plan de estudios'],
  'learning-center': ['study', 'writing', 'essay', 'paper', 'exam', 'test prep', 'time management', 'notes', 'estudi', 'escribir', 'ensayo', 'examen', 'tiempo', 'apuntes'],
  tutoring: ['tutor', 'failing', 'calculus', 'chemistry', 'physics', 'statistics', 'algebra', 'homework', 'struggling', 'reprobando', 'cálculo', 'calculo', 'química', 'quimica', 'física', 'fisica', 'estadística', 'tarea'],
})

/** The support type whose words appear most in the text, or null when none appear or two tie. */
export const suggestType = (text) => {
  const lower = String(text ?? '').toLowerCase()
  const scores = SUPPORT_TYPES.map((type) => [type, HINTS[type].filter((word) => lower.includes(word)).length]).sort((a, b) => b[1] - a[1])
  return scores[0][1] > 0 && scores[0][1] > scores[1][1] ? scores[0][0] : null
}

/** The request as it would be sent, or the first problem as a code the copy knows. */
export const checkSupport = ({ type, need, share }) => {
  if (!SUPPORT_TYPES.includes(type)) return { ok: false, code: 'needType' }
  const text = String(need ?? '').trim()
  if (text.length > NEED_MAX) return { ok: false, code: 'needTooLong' }
  return { ok: true, payload: { supportType: type, shareNeed: share === true && text.length > 0, ...(share === true && text ? { need: text } : {}) }, text }
}

const proposalsOf = (state) => { const held = state.resources?.proposals; const body = held?.data?.data ?? held?.data; return Array.isArray(body?.proposals) ? body.proposals : [] }
const STATUSES = ['awaiting_approval', 'approved', 'rejected', 'executed', 'expired']

/** The student's open and past support requests, newest first. Connected: the proposals the server holds; demo: the local list. */
export const supportRequestsOf = (state) => (state.resources
  ? proposalsOf(state).filter((item) => Array.isArray(item.workUnitIds) && item.workUnitIds.includes(SUPPORT_UNIT)).map((item) => ({ id: String(item.id), status: STATUSES.includes(item.status) ? item.status : 'other', at: item.createdAt ?? null }))
  : (state.supportRequests ?? []))
  .slice().sort((a, b) => String(b.at).localeCompare(String(a.at)))

export const casesOf = (state) => {
  const held = state.resources?.['highered.support.case-status'], body = held?.data?.data ?? held?.data
  return body?.found === true && Array.isArray(body.cases) ? body.cases.map((item) => ({ id: String(item.id), category: String(item.category ?? ''), status: String(item.status ?? ''), owner: String(item.owner ?? '') })) : []
}
