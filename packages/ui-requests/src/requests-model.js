/**
 * The student's Requests screen, as data: the kinds of request a student may start, the draft built from their own words,
 * the checks shown before anything is sent, and the timeline of an open request from the fields the server sends. Nothing
 * here sends or changes a record; the words are in requests-copy.js (G-036).
 */
import { activeRequestTypes } from '../../../src/contracts/request-types.js'

export const NEED_MAX = 280

/**
 * Each kind names the governed work unit it asks for. The units are self-service for a student (registry roles) or already
 * reached by a student screen, so no authority is added here (G-037). `needs` is what the draft asks for when it is missing.
 */
export const KINDS = Object.freeze([
  { id: 'plan', unit: 'highered.academics.academic-plan', words: ['plan', 'major', 'program', 'switch', 'graduate', 'graduation', 'degree', 'carrera', 'programa', 'cambiar de', 'graduar', 'especialidad'] },
  { id: 'course', unit: 'highered.registration.registration-change', needs: 'course', words: ['drop', 'add a class', 'add a course', 'swap', 'withdraw from', 'section', 'class', 'course', 'baja', 'dar de baja', 'agregar', 'clase', 'curso', 'sección'] },
  { id: 'correction', unit: 'highered.records.record-correction', needs: 'detail', words: ['correct', 'wrong', 'mistake', 'error', 'misspelled', 'fix my', 'corregir', 'equivocad', 'incorrecto', 'errónea'] },
  { id: 'record', unit: 'highered.records.record-request', words: ['transcript', 'official record', 'verification letter', 'proof of enrollment', 'certificado', 'expediente oficial', 'constancia', 'certificado de notas'] },
  { id: 'aid', unit: 'highered.student-aid.aid-appeal', words: ['appeal', 'aid', 'scholarship', 'grant', 'apelar', 'ayuda financiera', 'beca'] },
  { id: 'paymentPlan', unit: 'highered.finances.payment-plan', words: ['payment plan', 'installment', 'instalment', 'pay over time', 'plan de pago', 'cuotas', 'pagos'] },
  { id: 'housing', unit: 'highered.housing.housing-preference', words: ['housing', 'dorm', 'residence', 'roommate', 'vivienda', 'residencia', 'compañero de cuarto'] },
  { id: 'appointment', unit: 'highered.support.appointment', words: ['appointment', 'meet with', 'tutor', 'advisor', 'adviser', 'learning center', 'cita', 'asesor', 'reunirme'] },
])

/** The kinds this person may start: a student session. A session with no student role is offered none. */
export const kindsFor = (state) => (state?.actor?.roles?.includes('student') ? KINDS : [])

/**
 * The request types the college recorded (8.10.16), as the Requests screen reads them: `GET /v1/platform/request-types` answering
 * { types: [...] }. Until the platform serves that read the screen keeps today's governed kinds as change types, so nothing a student
 * can start today disappears; once it is read, exactly the college's active types are shown and nothing else. A retired or invalid
 * type is never shown. Only a student sees any.
 */
export const REQUEST_TYPES_RESOURCE_ID = 'request-types'
const languageKey = (state) => state?.preferences?.language ?? 'en-US'
const wordsIn = (type, state, key) => {
  const language = languageKey(state), primary = language.split('-')[0]
  const found = type.words?.[language] ?? Object.entries(type.words ?? {}).find(([tag]) => tag.split('-')[0] === primary)?.[1] ?? type.words?.['en-US']
  return found?.[key] ?? ''
}

/** What the platform returned for the types, or null when it has not been read (or the platform does not serve it yet). */
const readTypes = (state) => {
  const held = state?.resources?.[REQUEST_TYPES_RESOURCE_ID]
  if (!held || !['loaded', 'partial'].includes(held.status)) return null
  const list = held.data?.types ?? held.data?.data?.types
  return Array.isArray(list) ? list : null
}

/** The pills for this student: { id, kind: ask | ticket | change, title, text (what the assistant box is filled with), builtIn }. */
export const pillsFor = (state) => {
  if (!state?.actor?.roles?.includes('student')) return { source: 'none', pills: [] }
  const read = readTypes(state)
  if (!read) return { source: 'built-in', pills: KINDS.map((kind) => ({ id: kind.id, kind: 'change', builtIn: true })) }
  const pills = activeRequestTypes(read).map((type) => {
    const builtIn = type.kind === 'change' ? KINDS.find((kind) => kind.unit === type.source) : null
    return { id: type.id, kind: type.kind, office: type.office, builtIn: Boolean(builtIn), builtInId: builtIn?.id, title: wordsIn(type, state, 'title'), text: type.kind === 'ask' ? wordsIn(type, state, 'example') : wordsIn(type, state, 'title') }
  })
  return { source: 'college', pills }
}

const OPEN = new Set(['drafted', 'policy_checked', 'simulated', 'awaiting_approval', 'approved'])
export const isOpen = (proposal) => OPEN.has(proposal?.status)

const COURSE = /\b[A-Za-z]{2,5}\s?\d{3}[A-Za-z]?\b/
// A word counts when it starts a word in the text, so aid is found in "my aid" and not in "paid"; a phrase counts once per word.
const at = (word) => new RegExp(`(^|[^\\p{L}])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u')
const score = (kind, text) => kind.words.reduce((total, word) => total + (at(word).test(text) ? word.split(' ').length : 0), 0)

/** The kind the words most likely mean, or null. A tie goes to the earlier kind in the list. */
export const kindOf = (text, kinds = KINDS) => {
  const lower = String(text ?? '').toLowerCase()
  let best = null, top = 0
  for (const kind of kinds) { const points = score(kind, lower); if (points > top) { best = kind; top = points } }
  return best
}

/**
 * The draft for what the student wrote: the kind, the labelled fields to show, what is missing and what conflicts. The checks
 * use only what this page holds (the student's own requests). Holds and prerequisites are not known here and are said so.
 */
export const draftFrom = (text, proposals, state) => {
  const said = String(text ?? '').trim()
  const kind = kindOf(said, kindsFor(state))
  if (!kind) return { text: said, kind: null, missing: [], conflicts: [] }
  const missing = []
  if (kind.needs === 'course' && !COURSE.test(said)) missing.push('course')
  if (kind.needs === 'detail' && said.split(/\s+/).filter(Boolean).length < 5) missing.push('detail')
  const conflicts = []
  if ((proposals ?? []).some((item) => isOpen(item) && (item.workUnitIds ?? []).includes(kind.unit))) conflicts.push('open')
  return { text: said, kind, missing, conflicts }
}

export const emptyRequestsUi = () => ({ text: '', drafted: false, error: null, notice: null })
export const requestsUiOf = (state) => ({ ...emptyRequestsUi(), ...(state?.viewState?.requestsUi ?? {}) })

/** The words the student typed, checked for what can go to the assistant. */
export const checkNeed = (text) => {
  const said = String(text ?? '').trim()
  if (!said) return { ok: false, code: 'needText' }
  if (said.length > NEED_MAX) return { ok: false, code: 'tooLong' }
  return { ok: true, text: said }
}

/** The reason a decided request carries, from the fields the server sends with the full record. Empty when it has none. */
export const reasonOf = (proposal) => {
  const history = Array.isArray(proposal?.history) ? proposal.history : []
  const refused = [...history].reverse().find((entry) => entry?.status === 'rejected' && typeof entry.detail === 'string' && entry.detail.trim())
  if (refused) return { text: refused.detail.trim(), at: refused.at ?? null }
  const approvals = Array.isArray(proposal?.approvals) ? proposal.approvals : []
  const approved = [...approvals].reverse().find((entry) => typeof entry?.rationale === 'string' && entry.rationale.trim())
  return approved ? { text: approved.rationale.trim(), at: approved.at ?? null } : { text: '', at: null }
}

/** When the request reached its current decided state, if the record says so. */
export const decidedAt = (proposal) => {
  const history = Array.isArray(proposal?.history) ? proposal.history : []
  return [...history].reverse().find((entry) => entry?.status === proposal?.status)?.at ?? null
}

/** The roles asked to decide, and those who approved, from the decision summary and the approvals the server sends. */
export const decidersOf = (proposal) => [...new Set((proposal?.decision?.requiredApprovals ?? []).map((item) => item?.role).filter(Boolean))]
export const approversOf = (proposal) => [...new Set((proposal?.approvals ?? []).map((item) => item?.role).filter(Boolean))]
export const effectsOf = (proposal) => (Array.isArray(proposal?.effects) ? proposal.effects.map((item) => item?.notice).filter((notice) => typeof notice === 'string' && notice.trim()) : [])

const normal = (value) => String(value ?? '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()
/** The ask type whose words the student said (its title or example, ignoring case and punctuation), or null. Anything else goes to the draft. */
export const askTypeFor = (text, state) => {
  const said = normal(text)
  if (!said) return null
  return pillsFor(state).pills.find((pill) => pill.kind === 'ask' && [pill.title, pill.text].some((words) => normal(words) === said)) ?? null
}
