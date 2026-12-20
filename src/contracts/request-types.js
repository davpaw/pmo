import { GW_MCP_WORK_UNIT_REGISTRY } from './gw-mcp-work-units.js'

/**
 * The request types a college defines (step 8.10.16), as decided in 8.10.14: what a new request is, and who defines the types.
 *
 * A type is one record: an id, its kind (`ask`, `ticket` or `change`), its words in every language the college supports, and what
 * the kind needs: an ask names the record or feed that answers it (and, when it is a feed, the setup reference name that holds the
 * feed's location or credential); a ticket names the one office that owns it; a change names the governed work unit it drafts.
 * A type is retired, never deleted: it keeps its id and its words, and its id is never reused. The shape is closed and holds no
 * secret: a credential is a setup reference name, never a value. Nothing here sends, stores or answers a request.
 */
export const REQUEST_KINDS = Object.freeze(['ask', 'ticket', 'change'])
export const REQUEST_TYPE_STATUSES = Object.freeze(['active', 'retired'])
export const REQUEST_TYPE_FIELDS = Object.freeze(['id', 'kind', 'status', 'words', 'office', 'source', 'feed', 'retiredAt'])
export const TICKET_WORK_UNIT = 'highered.support.service-ticket'
export const MAX_REQUEST_TYPES = 200
export const DEFAULT_LANGUAGES = Object.freeze(['en-US', 'es-US'])

const ID = /^[a-z][a-z0-9-]{1,39}$/
const OFFICE = ID
const WORK_UNIT = /^highered\.[a-z-]+\.[a-z-]+$/
const SOURCE = /^[a-z][a-z0-9.-]{1,79}$/
const REFERENCE = /^[A-Z][A-Z0-9_]{2,63}$/
const DAY = /^\d{4}-\d{2}-\d{2}$/
const SECRET_LOOKING = /secret|token|password|passwd|api[_-]?key|bearer|:\/\/|[A-Za-z0-9+/_-]{40,}/i

const proposing = (unit) => GW_MCP_WORK_UNIT_REGISTRY.some((item) => item.id === unit && item.effect === 'propose')

/** Problems with one type, as readable strings (empty when it is valid). `languages` are the languages the college supports. */
export const requestTypeProblems = (type, { languages = DEFAULT_LANGUAGES } = {}) => {
  if (!type || typeof type !== 'object' || Array.isArray(type)) return ['A request type is a record.']
  const problems = []
  const label = typeof type.id === 'string' ? type.id : 'a type'
  for (const key of Object.keys(type)) if (!REQUEST_TYPE_FIELDS.includes(key)) problems.push(`${label}: ${key} is not a field of a request type, and no secret or extra data is kept.`)
  if (!ID.test(type.id ?? '')) problems.push(`${label}: the id is lowercase words joined by hyphens.`)
  if (!REQUEST_KINDS.includes(type.kind)) problems.push(`${label}: the kind is ask, ticket or change.`)
  if (!REQUEST_TYPE_STATUSES.includes(type.status ?? 'active')) problems.push(`${label}: the status is active or retired.`)
  for (const language of languages) {
    if (!String(type.words?.[language]?.title ?? '').trim()) problems.push(`${label}: the title is missing in ${language}.`)
    if (type.kind === 'ask' && !String(type.words?.[language]?.example ?? '').trim()) problems.push(`${label}: an ask needs an example in ${language}.`)
  }
  if (type.kind === 'ticket') {
    if (!OFFICE.test(type.office ?? '')) problems.push(`${label}: a ticket names the office that owns it.`)
    if (type.source !== undefined && type.source !== TICKET_WORK_UNIT) problems.push(`${label}: a ticket is created through ${TICKET_WORK_UNIT}.`)
  }
  if (type.kind === 'ask') {
    if (!SOURCE.test(type.source ?? '')) problems.push(`${label}: an ask names the record or feed that answers it.`)
    if (type.feed !== undefined && !REFERENCE.test(type.feed)) problems.push(`${label}: a feed is a setup reference name in capitals, never a value.`)
  }
  if (type.kind === 'change') {
    if (!WORK_UNIT.test(type.source ?? '') || !proposing(type.source)) problems.push(`${label}: a change names a governed work unit that drafts a proposal.`)
  }
  if (type.kind !== 'ask' && type.feed !== undefined) problems.push(`${label}: only an ask has a feed.`)
  if (type.kind !== 'ticket' && type.office !== undefined && !OFFICE.test(type.office)) problems.push(`${label}: the office is lowercase words joined by hyphens.`)
  if (type.status === 'retired' && !DAY.test(type.retiredAt ?? '')) problems.push(`${label}: a retired type records the date it was retired (YYYY-MM-DD).`)
  if (type.status !== 'retired' && type.retiredAt !== undefined) problems.push(`${label}: only a retired type has a retired date.`)
  for (const key of ['id', 'office', 'source', 'feed']) if (typeof type[key] === 'string' && SECRET_LOOKING.test(type[key])) problems.push(`${label}: ${key} looks like a secret or an address; keep only names and references.`)
  return problems
}

/** Problems with the whole list: each type, and that an id is used once across active and retired types (so a retired id is never reused). */
export const requestTypesProblems = (types, { languages = DEFAULT_LANGUAGES } = {}) => {
  if (!Array.isArray(types)) return ['Request types are a list; send an empty list when the college has none.']
  if (types.length > MAX_REQUEST_TYPES) return [`There are more than ${MAX_REQUEST_TYPES} request types.`]
  const problems = types.flatMap((type) => requestTypeProblems(type, { languages }))
  const seen = new Set()
  for (const type of types) {
    if (typeof type?.id !== 'string') continue
    if (seen.has(type.id)) problems.push(`${type.id}: an id is used once; a retired type keeps its id.`)
    seen.add(type.id)
  }
  return problems
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

/**
 * Problems with replacing `previous` by `next`: no type is deleted (retire it instead), a type keeps its kind, and a retired
 * type stays exactly as it was (its id, words and date), so history and the retired id stay intact.
 */
export const requestTypeChangeProblems = (previous, next) => {
  if (!Array.isArray(previous) || previous.length === 0) return []
  const problems = []
  const now = new Map((Array.isArray(next) ? next : []).filter((type) => type && typeof type.id === 'string').map((type) => [type.id, type]))
  for (const before of previous) {
    const after = now.get(before?.id)
    if (!after) { problems.push(`${before?.id}: a type is retired, never deleted.`); continue }
    if (after.kind !== before.kind) problems.push(`${before.id}: a type keeps its kind; retire it and add a new type.`)
    if (before.status === 'retired' && !same(before, after)) problems.push(`${before.id}: a retired type stays as it was and its id is not reused.`)
  }
  return problems
}

/** The types a student is offered: active and valid ones only, in the order the college recorded. A retired type is never offered. */
export const activeRequestTypes = (types, options) => (Array.isArray(types) ? types : []).filter((type) => (type?.status ?? 'active') === 'active' && requestTypeProblems(type, options).length === 0)
