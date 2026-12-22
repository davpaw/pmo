import { decisionTitle } from '@highered/ui-requests'
import { acceptanceText } from './acceptance-copy.js'
import { plainOf } from './schedule-copy.js'
import { formattersFor } from './schedule-model.js'

/**
 * "Where is my request?" (8.30.4). The answer is read from the student's own requests: the demonstration's list, or, connected, the
 * proposals the platform returned for the signed-in student on the Requests read. It says who has each request, when a decision is
 * due and what happens next; it never decides, changes or sends anything, and it never shows a request that is not the student's own
 * (a request marked as someone else's is dropped even if it reached this list). When none matches it says so and offers to start one (G-037).
 */
const say = (state, id, values) => acceptanceText(state, id, values)
const plain = (text) => String(text ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

const HOURS = { h: 3600000, d: 86400000 }
const WAITING = new Set(['pending', 'awaiting_approval'])
const DRAFT = new Set(['drafted', 'policy_checked', 'simulated'])
const stageOf = (status) => (WAITING.has(status) ? 'waiting' : DRAFT.has(status) ? 'draft' : ['approved', 'executed', 'rejected', 'expired', 'withdrawn'].includes(status) ? status : 'unknown')

const heldProposals = (state) => {
  const held = state.resources?.proposals, body = held?.data?.data ?? held?.data
  return Array.isArray(body?.proposals) ? body.proposals : []
}

/** The student's own requests in one shape: { id, title, stage, roles, dueAt, decidedAt, text }. Newest first. */
export const ownRequests = (state) => {
  const connected = Boolean(state.resources)
  const list = connected ? heldProposals(state) : (state.proposals ?? [])
  return list.filter((item) => item && typeof item === 'object' && item.subjectIsYou !== false).map((item) => {
    const due = /^(\d+)([hd])$/.exec(String(item.due ?? ''))
    const requested = Date.parse(item.requestedAt ?? item.createdAt ?? '')
    const dueAt = connected ? (item.expiresAt ?? null) : due && Number.isFinite(requested) ? new Date(requested + Number(due[1]) * HOURS[due[2]]).toISOString() : null
    const roles = connected ? (item.decision?.requiredApprovals ?? []).map((entry) => entry?.role).filter(Boolean) : item.approverRole ? [item.approverRole] : []
    const history = Array.isArray(item.history) ? item.history : []
    const decidedAt = history.slice().reverse().find((entry) => entry?.status === item.status)?.at ?? item.decision?.at ?? null
    const title = connected ? decisionTitle(item) : String(item.title ?? item.id)
    const units = Array.isArray(item.workUnitIds) ? item.workUnitIds.join(' ') : ''
    return { id: String(item.id), title, stage: stageOf(item.status), roles: [...new Set(roles)], dueAt, decidedAt, text: plain(`${title} ${units} ${item.kind ?? ''}`), at: requested }
  }).reverse()
}

// The kinds of request a student names, in both languages, so a Spanish question finds a request whose record is in English.
const TOPICS = Object.freeze([
  /\b(housing|dorm|residence|roommate|vivienda|alojamiento|residencia|compan\w* de cuarto)\b/,
  /\b(program|programa|major|carrera|degree|titulo|graduat\w*|graduar\w*|plan)\b/,
  /\b(course|class|classes|registration|registro|clase|clases|curso|cursos|inscripcion|section)\b/,
  /\b(aid|scholarship|grant|appeal|ayuda|beca|apelacion|apelar)\b/,
  /\b(payment|installment|pago|pagos|cuotas)\b/,
  /\b(transcript|record|records|correction|expediente|certificado|constancia|correccion)\b/,
  /\b(appointment|advisor|tutor|support|cita|asesor|apoyo)\b/,
])
const STOP = new Set(('where is my the a an of to for about on in and or what whats happened with status request requests please tell me do i have it its was are any ' +
  'donde esta estan mi mis la las el los de del un una que paso con estado solicitud solicitudes por favor dime como va van sobre en y o tengo es').split(' '))
const wordsOf = (utterance) => plain(utterance).replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((word) => word.length > 1 && !STOP.has(word))

const matches = (request, words) => {
  const asked = words.join(' ')
  const topics = TOPICS.map((rule, index) => (rule.test(asked) ? index : -1)).filter((index) => index >= 0)
  if (topics.some((index) => TOPICS[index].test(request.text))) return true
  return words.some((word) => word.length >= 4 && new RegExp(`(^|[^\\p{L}])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u').test(request.text))
}

/** The student's own requests that match the words, or all of them when no word names a kind. Open ones come first. */
export const findRequests = (state, utterance) => {
  const words = wordsOf(utterance), all = ownRequests(state)
  const open = (request) => ['waiting', 'draft', 'approved'].includes(request.stage)
  const found = (words.length ? all.filter((request) => matches(request, words)) : all).slice().sort((a, b) => Number(open(b)) - Number(open(a)))
  return { all, found, words }
}

const roleText = (state, role) => say(state, Object.hasOwn(WHO_KNOWN, role) ? `where.role.${role}` : 'where.role.other')
const WHO_KNOWN = Object.freeze(Object.fromEntries(['registrar', 'advisor', 'department-chair', 'aid-director', 'financial_aid_reviewer', 'support-coach', 'housing-coordinator', 'admissions-director', 'executive'].map((role) => [role, true])))
const dateText = (state, iso) => { try { return typeof iso === 'string' && Number.isFinite(Date.parse(iso)) ? plainOf(formattersFor(state).dateTime(iso)) : '' } catch { return '' } }

const MAX_SHOWN = 3
const lineFor = (state, request) => {
  const who = request.roles.length ? plainOf(formattersFor(state).list(request.roles.map((role) => roleText(state, role)))) : ''
  const when = request.stage === 'waiting' ? dateText(state, request.dueAt) : request.stage === 'expired' ? dateText(state, request.dueAt) : dateText(state, request.decidedAt)
  return say(state, `where.${request.stage}`, { title: request.title, hasWho: who ? 1 : 0, who, hasDue: when ? 1 : 0, hasWhen: when ? 1 : 0, when })
}

/** The assistant answer: a proposal to read, never a decision. */
export const whereAnswer = (state, utterance, scopes, at) => {
  const { all, found, words } = findRequests(state, utterance)
  if (!found.length) {
    return {
      kind: 'status', utterance, scopesUsed: scopes, at, title: say(state, 'where.titleNone'),
      lines: [all.length || words.length ? say(state, 'where.noMatch', { words: words.join(' '), count: all.length }) : say(state, 'where.noneAtAll'), say(state, 'where.offer'), say(state, 'where.note')],
      action: { label: say(state, 'where.start'), route: 'requests' },
    }
  }
  const shown = found.slice(0, MAX_SHOWN), more = found.length - shown.length
  return {
    kind: 'status', utterance, scopesUsed: scopes, at, title: say(state, 'where.title'),
    lines: [...shown.map((request) => lineFor(state, request)), ...(more > 0 ? [say(state, 'where.more', { count: more })] : [])],
    note: say(state, 'where.note'), action: { label: say(state, 'where.open'), route: 'requests' },
  }
}
