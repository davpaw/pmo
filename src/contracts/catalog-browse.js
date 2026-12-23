/**
 * Catalog browse contract (step 8.83.2): the versioned query, capability, result and provenance shapes of read-only
 * discovery over an APPROVED catalog release. Pure functions and tables only (G-001); the owning catalog package builds
 * answers, the platform server wires and authorizes them, and no model, browser or fixture defines authority.
 *
 * Rules the contract fixes:
 *  - The contract extends the existing reads `highered.catalog.course-search` and `highered.catalog.course-detail`. A call
 *    opts in with `contract=highered.catalog.browse.v1`; a call without it is the older read and is unchanged. A browse-only
 *    parameter without the contract name is refused, never ignored.
 *  - Every browse answer (result, detail, facet, section, instructor suggestion, cursor) names ONE approved catalog release
 *    and the exact published snapshot it was read from (`provenance`). Missing, draft, staged, revoked, superseded,
 *    changed or unverifiable provenance is a refusal with a reason, never a partial answer and never another release's data.
 *  - Unsupported or invalid constraints are refused with the field and a code. Nothing is silently dropped.
 *  - All class-level constraints (delivery, building, instructor, days, times, dates) must hold for the SAME section; day,
 *    time and date constraints must also hold for the SAME meeting (or, with `meetings=all`, for every meeting).
 *  - Unknown stays unknown: an arranged, self-paced, unavailable or unresolved schedule never matches a day or time and is
 *    never shown as "no classes"; unknown seats and price are never zero, free or open.
 *  - Descriptions keep their source text. Markdown is rendered only where the source declared `markdown`; an undeclared
 *    format is `unspecified` and is shown as literal plain text. Missing stays missing.
 */

export const CATALOG_BROWSE_CONTRACT_ID = 'highered.catalog.browse.v1'
export const CATALOG_BROWSE_VERSION = '2026-12-22.catalog-browse.v1'
export const CATALOG_BROWSE_WORK_UNITS = Object.freeze({ search: 'highered.catalog.course-search', detail: 'highered.catalog.course-detail' })

export const BROWSE_VIEWS = Object.freeze(['results', 'capabilities', 'instructors'])
export const BROWSE_SORTS = Object.freeze(['relevance', 'code', 'title'])
export const BROWSE_PAGE = Object.freeze({ default: 20, max: 50 })
export const BROWSE_TEXT_MAX = 120
export const TIME_MATCHES = Object.freeze(['within', 'overlap'])
export const MEETING_MATCHES = Object.freeze(['any', 'all'])
export const DAY_CODES = Object.freeze(['M', 'Tu', 'W', 'Th', 'F', 'Sa', 'Su'])
export const DELIVERY_MODES = Object.freeze(['in_person', 'online', 'hybrid', 'offsite'])
export const DESCRIPTION_FORMATS = Object.freeze(['plain_text', 'markdown'])
/** A description whose source did not declare a format. It is shown as literal text and never rendered as Markdown. */
export const DESCRIPTION_FORMAT_UNSPECIFIED = 'unspecified'
export const SCHEDULE_KINDS = Object.freeze(['scheduled', 'arranged', 'self_paced', 'unavailable', 'unresolved'])
export const BROWSE_SNAPSHOT_ENTITIES = Object.freeze(['courses', 'sections', 'terms', 'programs'])
export const BINDING_STATUSES = Object.freeze(['approved', 'superseded', 'revoked'])
export const MAX_DESCRIPTION_LENGTH = 8000

/** Constraints the published data cannot answer. They are listed as unavailable with a reason and refused when asked for. */
export const UNSUPPORTED_CONSTRAINTS = Object.freeze({
  category: 'The published catalog has no source category; a continuing-education category is not an academic department.',
  program: 'Published programs carry no course requirements, so no course can be said to belong to one.',
  creditType: 'The published catalog states credits only; it does not distinguish noncredit, contact hours or CEUs.',
  campus: 'Published sections state a building and room, not a campus; no campus is inferred from a building or subject.',
  seats: 'Seat inventory is read from its owner (registration); the catalog never reports unknown seats as open.',
  price: 'The published catalog states no price or fees; an unknown price is never free.',
})

const BROWSE_PARAMETERS = Object.freeze({
  contract: { kind: 'contract' },
  view: { kind: 'enum', values: BROWSE_VIEWS },
  release: { kind: 'id' },
  courseId: { kind: 'code' },
  period: { kind: 'code' },
  q: { kind: 'text' },
  subject: { kind: 'code' },
  creditsMin: { kind: 'number' },
  creditsMax: { kind: 'number' },
  delivery: { kind: 'list', values: DELIVERY_MODES },
  days: { kind: 'list', values: DAY_CODES },
  timeFrom: { kind: 'clock' },
  timeTo: { kind: 'clock' },
  timeMatch: { kind: 'enum', values: TIME_MATCHES },
  meetings: { kind: 'enum', values: MEETING_MATCHES },
  dateFrom: { kind: 'date' },
  dateTo: { kind: 'date' },
  building: { kind: 'text' },
  instructor: { kind: 'id' },
  sort: { kind: 'enum', values: BROWSE_SORTS },
  limit: { kind: 'integer' },
  cursor: { kind: 'cursor' },
})
export const BROWSE_QUERY_PARAMETERS = Object.freeze(Object.keys(BROWSE_PARAMETERS))
/** Parameters whose presence needs the class (section) data of one period. */
export const CLASS_CONSTRAINTS = Object.freeze(['delivery', 'days', 'timeFrom', 'timeTo', 'dateFrom', 'dateTo', 'building', 'instructor'])
/** Parameters that only mean something to the browse contract; sent without it they are refused. */
export const BROWSE_ONLY_PARAMETERS = Object.freeze(BROWSE_QUERY_PARAMETERS.filter((name) => !['contract', 'q', 'subject', 'courseId'].includes(name)))
/** What each work unit accepts. A parameter outside its list is refused for that read, not ignored. */
const SEARCH_ONLY = ['q', 'subject', 'creditsMin', 'creditsMax', 'sort', 'limit', 'cursor']
export const BROWSE_UNIT_PARAMETERS = Object.freeze({
  search: BROWSE_QUERY_PARAMETERS.filter((name) => name !== 'courseId'),
  detail: BROWSE_QUERY_PARAMETERS.filter((name) => name === 'courseId' || (!SEARCH_ONLY.includes(name) && name !== 'view')),
})

/** Every refusal the contract can produce: its HTTP status and what it means. */
export const BROWSE_REFUSALS = Object.freeze({
  QUERY_INVALID: { status: 400, message: 'A search input is not valid.' },
  QUERY_UNSUPPORTED: { status: 400, message: 'A search input is not supported by the published data or this contract.' },
  CONTRACT_REQUIRED: { status: 400, message: 'These inputs belong to the catalog browse contract; name it with contract=highered.catalog.browse.v1.' },
  CURSOR_INVALID: { status: 400, message: 'The page cursor is not valid for this search.' },
  CURSOR_STALE: { status: 409, message: 'The catalog release or published data changed since this cursor was issued. Start the search again.' },
  RELEASE_MISMATCH: { status: 409, message: 'That is not the approved catalog release this college is browsing.' },
  PERIOD_UNKNOWN: { status: 400, message: 'That academic period is not in the approved catalog release.' },
  TIME_ZONE_NOT_RECORDED: { status: 422, message: 'Class times and dates cannot be matched because the campus time zone is not recorded for this release.' },
  NOT_FOUND: { status: 404, message: 'No course in the approved catalog release matches that code.' },
  BROWSE_UNAVAILABLE: { status: 503, message: 'The approved catalog is not available to browse.' },
})

/** Why browsing is unavailable. Each is a refusal state, and none is ever answered with unverified data. */
export const UNAVAILABLE_REASONS = Object.freeze({
  not_loaded: 'The college has not published a catalog yet.',
  staged_not_published: 'Catalog data is staged and waiting for review; staged data is never shown as approved.',
  release_not_bound: 'Published catalog data exists but no approved catalog release has been bound to it.',
  binding_revoked: 'The approval that bound the catalog release to the published data was revoked.',
  binding_superseded: 'The binding was replaced and the replacement is not available.',
  release_decision_missing: 'The recorded approval of the catalog release cannot be found.',
  snapshot_changed: 'The published data changed after the catalog release was approved for browsing.',
  snapshot_mismatch: 'The published data does not match the evidence recorded when the release was approved.',
  provenance_unverifiable: 'Some published catalog rows cannot be traced to a reviewed, published load.',
  binding_store_unreadable: 'The record of the approved release cannot be read.',
  demonstration_data: 'Demonstration data is never presented as an approved catalog release.',
})

export const browseRefusal = (code, { reason = null, field = null, details = null } = {}) => {
  const spec = BROWSE_REFUSALS[code]
  if (!spec) throw new TypeError(`Unknown browse refusal ${code}`)
  if (reason && !Object.hasOwn(UNAVAILABLE_REASONS, reason)) throw new TypeError(`Unknown unavailable reason ${reason}`)
  return {
    contract: CATALOG_BROWSE_CONTRACT_ID, version: CATALOG_BROWSE_VERSION, available: false,
    refusal: { code, status: spec.status, message: spec.message, ...(reason ? { reason, reasonText: UNAVAILABLE_REASONS[reason] } : {}), ...(field ? { field } : {}), ...(details ? { details } : {}) },
  }
}

export const isBrowseRefusal = (value) => Boolean(value && value.contract === CATALOG_BROWSE_CONTRACT_ID && value.available === false && value.refusal?.code)

// ---------------------------------------------------------------------------------------------------------------------
// Dates, clocks and meetings

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/
export const isoDay = (value) => {
  const text = String(value ?? '').trim()
  if (!ISO_DAY.test(text)) return null
  const date = new Date(`${text}T00:00:00Z`)
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text ? null : text
}

/** "9:30", "09:30", "1:15 pm" and "13:15" as minutes after midnight (a wall-clock time at the campus), or null. */
export const parseClockMinutes = (value) => {
  const match = /^\s*(\d{1,2}):(\d{2})\s*(am|pm)?\s*$/i.exec(String(value ?? ''))
  if (!match) return null
  let hours = Number(match[1])
  const minutes = Number(match[2])
  const meridiem = match[3]?.toLowerCase()
  if (minutes > 59 || hours > 23 || (meridiem && (hours < 1 || hours > 12))) return null
  if (meridiem === 'pm' && hours < 12) hours += 12
  if (meridiem === 'am' && hours === 12) hours = 0
  return hours * 60 + minutes
}
export const clockText = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

const DAY_TOKEN = /thursday|thu|th|tuesday|tue|tu|monday|mon|wednesday|wed|friday|fri|saturday|sat|sa|sunday|sun|su|m|t|w|r|f/gi
const dayOfToken = (token) => {
  const lower = token.toLowerCase()
  return lower === 'r' || lower.startsWith('th') ? 'Th'
    : lower === 't' || lower.startsWith('tu') ? 'Tu'
      : lower.startsWith('m') ? 'M'
        : lower.startsWith('w') ? 'W'
          : lower.startsWith('f') ? 'F'
            : lower.startsWith('sa') ? 'Sa' : 'Su'
}
/** Days from "MWF", "Tu/Th", "Mon Wed". `exact` is false when text remained that no day explains (for example "TBA"). */
export const parseMeetingDayText = (value) => {
  const text = String(value ?? '')
  const found = new Set()
  for (const token of text.match(DAY_TOKEN) || []) found.add(dayOfToken(token))
  const leftover = text.replace(DAY_TOKEN, '').replace(/[\s,/&.\-+]/g, '')
  return { days: DAY_CODES.filter((day) => found.has(day)), exact: leftover === '' }
}

/**
 * What a published section says about when it meets. Only text the source actually states becomes a schedule:
 *  scheduled    days and a start before an end, all understood: `meetings` has one meeting per day
 *  arranged     the source says "arranged"
 *  self_paced   the source says "self paced"
 *  unavailable  neither days nor times were published (schedule not provided; not "no classes" and not self-paced)
 *  unresolved   something was published that cannot be understood (TBA, days without times, an end before a start)
 */
export const classifySchedule = ({ days, start, end } = {}) => {
  const dayText = String(days ?? '').trim()
  const startText = String(start ?? '').trim()
  const endText = String(end ?? '').trim()
  if (/^(by arrangement|to be arranged|arranged)$/i.test(dayText)) return { kind: 'arranged', meetings: [] }
  if (/^self[- ]?paced$/i.test(dayText)) return { kind: 'self_paced', meetings: [] }
  if (!dayText && !startText && !endText) return { kind: 'unavailable', meetings: [] }
  const parsed = parseMeetingDayText(dayText)
  const from = parseClockMinutes(startText)
  const to = parseClockMinutes(endText)
  if (!dayText || !parsed.exact || !parsed.days.length || from === null || to === null || to <= from) return { kind: 'unresolved', meetings: [] }
  return { kind: 'scheduled', meetings: parsed.days.map((day) => ({ day, start: from, end: to })) }
}

const WEEKDAY_CODES = ['Su', 'M', 'Tu', 'W', 'Th', 'F', 'Sa']
/** The weekday codes that occur on at least one calendar date of [from, to]. Calendar dates carry no zone, so a DST change cannot shift one. */
export const weekdaysWithin = (from, to) => {
  const start = isoDay(from), end = isoDay(to)
  const found = new Set()
  if (!start || !end || start > end) return found
  const cursor = new Date(`${start}T00:00:00Z`)
  const last = new Date(`${end}T00:00:00Z`)
  for (let step = 0; cursor <= last && step < 400 && found.size < 7; step += 1) {
    found.add(WEEKDAY_CODES[cursor.getUTCDay()])
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }
  return found
}
const larger = (a, b) => (a > b ? a : b)
const smaller = (a, b) => (a < b ? a : b)
/** The weekdays on which a section term running termStart..termEnd can meet inside the requested dates; empty when they do not overlap. */
export const termWeekdaysInRange = ({ termStart, termEnd, dateFrom, dateTo }) => {
  const ts = isoDay(termStart), te = isoDay(termEnd)
  if (!ts || !te) return null
  return weekdaysWithin(dateFrom ? larger(ts, dateFrom) : ts, dateTo ? smaller(te, dateTo) : te)
}

/** Whether one meeting satisfies the day, time and date constraints of a query. */
export const meetingSatisfies = (meeting, query, termDays) => {
  if (query.days?.length && !query.days.includes(meeting.day)) return false
  const hasFrom = Number.isInteger(query.timeFromMinutes), hasTo = Number.isInteger(query.timeToMinutes)
  if (hasFrom || hasTo) {
    if (query.timeMatch === 'overlap') {
      if (hasFrom && !(meeting.end > query.timeFromMinutes)) return false
      if (hasTo && !(meeting.start < query.timeToMinutes)) return false
    } else {
      if (hasFrom && !(meeting.start >= query.timeFromMinutes)) return false
      if (hasTo && !(meeting.end <= query.timeToMinutes)) return false
    }
  }
  if (query.dateFrom || query.dateTo) {
    if (!termDays || !termDays.has(meeting.day)) return false
  }
  return true
}

/** Whether a section's schedule satisfies the schedule constraints. Anything but a `scheduled` section never does. */
export const scheduleSatisfies = (schedule, query, termDays) => {
  const needed = Boolean(query.days?.length || query.timeFrom || query.timeTo || query.dateFrom || query.dateTo)
  if (!needed) return true
  if (schedule.kind !== 'scheduled' || !schedule.meetings.length) return false
  return query.meetings === 'all'
    ? schedule.meetings.every((meeting) => meetingSatisfies(meeting, query, termDays))
    : schedule.meetings.some((meeting) => meetingSatisfies(meeting, query, termDays))
}

// ---------------------------------------------------------------------------------------------------------------------
// Descriptions

export const normaliseDescriptionFormat = (value) => {
  const text = String(value ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_')
  if (!text) return DESCRIPTION_FORMAT_UNSPECIFIED
  if (text === 'md' || text === 'markdown') return 'markdown'
  if (text === 'plain' || text === 'text' || text === 'plain_text' || text === 'plaintext') return 'plain_text'
  return DESCRIPTION_FORMAT_UNSPECIFIED
}
/** A BCP 47 style tag (en, en-US, es-419) or null. The source's own statement; never guessed from the text. */
export const normaliseSourceLanguage = (value) => {
  const text = String(value ?? '').trim()
  return /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}$/.test(text) ? text : null
}

/**
 * The plain text a search reads from a description. Markdown syntax is removed, raw HTML is dropped, and link and image
 * text is kept without its address. A description that is not declared Markdown is searched as written. Never shown.
 */
export const searchableText = (text, format = DESCRIPTION_FORMAT_UNSPECIFIED) => {
  const source = String(text ?? '')
  if (format !== 'markdown') return source.replace(/\s+/g, ' ').trim()
  return source
    .replace(/```[^\n]*\n?/g, ' ').replace(/~~~[^\n]*\n?/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>\n]*>/g, ' ')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '').replace(/^\s{0,3}>\s?/gm, '').replace(/^\s*[-*+]\s+/gm, '').replace(/^\s*\d+[.)]\s+/gm, '')
    .replace(/^\s*\|?[\s:|-]+\|[\s:|-]*$/gm, ' ').replace(/\|/g, ' ')
    .replace(/[*_`~]+/g, '').replace(/\s+/g, ' ').trim()
}

// ---------------------------------------------------------------------------------------------------------------------
// Query

const NUMBER = /^\d+(?:\.\d+)?$/
const CODE = /^[A-Za-z0-9][A-Za-z0-9 _.-]{0,39}$/
const ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/
const invalid = (errors, field, code = 'QUERY_INVALID', reason = 'invalid') => errors.push({ field, code, reason })

/** The ordered, normalised form of a query, used for cursors. */
export const canonicalQuery = (query) => JSON.stringify(Object.keys(query).sort().filter((key) => key !== 'cursor' && key !== 'view').map((key) => [key, query[key]]))

/**
 * Validate and normalise the inputs of a browse call. Returns the typed query or the refused fields; it never drops a field.
 * @returns {{ ok: true, query: object } | { ok: false, errors: { field: string, code: string, reason: string }[] }}
 */
export const parseBrowseQuery = (input = {}, { unit = 'search' } = {}) => {
  const errors = []
  const query = {}
  const allowed = BROWSE_UNIT_PARAMETERS[unit]
  if (!allowed) throw new TypeError(`Unknown browse unit ${unit}`)
  for (const key of Object.keys(input ?? {})) {
    if (Object.hasOwn(BROWSE_PARAMETERS, key) && !allowed.includes(key)) { errors.push({ field: key, code: 'QUERY_UNSUPPORTED', reason: 'not_for_this_read' }); continue }
    if (Object.hasOwn(UNSUPPORTED_CONSTRAINTS, key)) { errors.push({ field: key, code: 'QUERY_UNSUPPORTED', reason: 'unavailable_facet' }); continue }
    if (!Object.hasOwn(BROWSE_PARAMETERS, key)) { errors.push({ field: key, code: 'QUERY_UNSUPPORTED', reason: 'unknown_parameter' }); continue }
    const spec = BROWSE_PARAMETERS[key]
    const raw = input[key]
    if (raw === undefined || raw === null || raw === '') continue
    if (typeof raw !== 'string' && typeof raw !== 'number') { invalid(errors, key, 'QUERY_INVALID', 'not_text'); continue }
    const text = String(raw).trim()
    if (spec.kind === 'contract') { if (text !== CATALOG_BROWSE_CONTRACT_ID) invalid(errors, key, 'QUERY_INVALID', 'unknown_contract'); else query.contract = text }
    else if (spec.kind === 'enum') { if (!spec.values.includes(text)) invalid(errors, key); else query[key] = text }
    else if (spec.kind === 'text') { if (text.length > BROWSE_TEXT_MAX || /[\u0000-\u001f<>]/.test(text)) invalid(errors, key, 'QUERY_INVALID', text.length > BROWSE_TEXT_MAX ? 'too_long' : 'invalid'); else query[key] = text.replace(/\s+/g, ' ') }
    else if (spec.kind === 'code') { if (!CODE.test(text)) invalid(errors, key); else query[key] = text }
    else if (spec.kind === 'id') { if (!ID.test(text)) invalid(errors, key); else query[key] = text }
    else if (spec.kind === 'number') { if (!NUMBER.test(text) || Number(text) > 1000) invalid(errors, key); else query[key] = Number(text) }
    else if (spec.kind === 'integer') { if (!/^\d{1,3}$/.test(text) || Number(text) < 1 || Number(text) > BROWSE_PAGE.max) invalid(errors, key, 'QUERY_INVALID', 'out_of_range'); else query[key] = Number(text) }
    else if (spec.kind === 'clock') { const minutes = parseClockMinutes(text); if (minutes === null || !/^\d{1,2}:\d{2}$/.test(text)) invalid(errors, key); else { query[key] = clockText(minutes); query[`${key}Minutes`] = minutes } }
    else if (spec.kind === 'date') { const day = isoDay(text); if (!day) invalid(errors, key); else query[key] = day }
    else if (spec.kind === 'list') {
      const values = [...new Set(text.split(',').map((item) => item.trim()).filter(Boolean))]
      const bad = values.filter((item) => !spec.values.includes(item))
      if (!values.length || values.length > spec.values.length || bad.length) invalid(errors, key, 'QUERY_INVALID', bad.length ? 'unknown_value' : 'empty')
      else query[key] = spec.values.filter((item) => values.includes(item))
    } else if (spec.kind === 'cursor') { if (text.length > 600) invalid(errors, key, 'CURSOR_INVALID', 'too_long'); else query.cursor = text }
  }
  if (query.creditsMin !== undefined && query.creditsMax !== undefined && query.creditsMin > query.creditsMax) invalid(errors, 'creditsMin', 'QUERY_INVALID', 'range_reversed')
  if (query.dateFrom && query.dateTo && query.dateFrom > query.dateTo) invalid(errors, 'dateFrom', 'QUERY_INVALID', 'range_reversed')
  if (query.timeFromMinutes !== undefined && query.timeToMinutes !== undefined && query.timeFromMinutes >= query.timeToMinutes) invalid(errors, 'timeFrom', 'QUERY_INVALID', 'range_reversed')
  if ((query.timeMatch || query.meetings) && !(query.days || query.timeFrom || query.timeTo || query.dateFrom || query.dateTo)) invalid(errors, query.timeMatch ? 'timeMatch' : 'meetings', 'QUERY_INVALID', 'needs_schedule_constraint')
  if (query.view === 'instructors' && Object.keys(query).some((key) => !['contract', 'view', 'q', 'period', 'release', 'limit'].includes(key))) {
    for (const key of Object.keys(query)) if (!['contract', 'view', 'q', 'period', 'release', 'limit'].includes(key) && !key.endsWith('Minutes')) invalid(errors, key, 'QUERY_UNSUPPORTED', 'not_for_view')
  }
  if (unit === 'detail' && !query.courseId && !errors.some((item) => item.field === 'courseId')) invalid(errors, 'courseId', 'QUERY_INVALID', 'required')
  if (errors.length) return { ok: false, errors }
  const defaults = unit === 'detail' ? { timeMatch: 'within', meetings: 'any' } : { timeMatch: 'within', meetings: 'any', sort: query.q ? 'relevance' : 'code', limit: BROWSE_PAGE.default, view: 'results' }
  return { ok: true, query: { ...defaults, ...stripUndefined(query) } }
}
const stripUndefined = (value) => Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined))

/** The first refusal code for a failed parse, so the platform answers with the most specific status. */
export const refusalForErrors = (errors) => {
  const first = errors.find((item) => item.code === 'CURSOR_INVALID') || errors.find((item) => item.code === 'QUERY_UNSUPPORTED') || errors[0]
  return browseRefusal(first.code, { field: first.field, details: { fields: errors.map(({ field, code, reason }) => ({ field, code, reason })) } })
}

// ---------------------------------------------------------------------------------------------------------------------
// Cursors

const toBase64Url = (text) => {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const fromBase64Url = (text) => {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'))
  return new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)))
}
/** A cursor names the binding and snapshot it was issued for and the exact query; changing any of them makes it stale or invalid. */
export const encodeCursor = ({ bindingId, snapshotDigest, query, offset }) => `c1.${toBase64Url(JSON.stringify({ b: bindingId, s: snapshotDigest, q: canonicalQuery(query), o: offset }))}`
export const decodeCursor = (cursor) => {
  try {
    if (typeof cursor !== 'string' || !cursor.startsWith('c1.')) return null
    const parsed = JSON.parse(fromBase64Url(cursor.slice(3)))
    if (typeof parsed?.b !== 'string' || typeof parsed.s !== 'string' || typeof parsed.q !== 'string' || !Number.isInteger(parsed.o) || parsed.o < 0 || parsed.o > 1_000_000) return null
    return { bindingId: parsed.b, snapshotDigest: parsed.s, query: parsed.q, offset: parsed.o }
  } catch { return null }
}

// ---------------------------------------------------------------------------------------------------------------------
// Capabilities and shapes

/** What a binding's published data supports. Facets the data cannot answer are stated, with a reason, never omitted. */
export const browseCapabilities = ({ timeZone = null, facets = {} } = {}) => ({
  contract: CATALOG_BROWSE_CONTRACT_ID, version: CATALOG_BROWSE_VERSION,
  page: { default: BROWSE_PAGE.default, max: BROWSE_PAGE.max, order: ['stable code and id tie-break'], cursor: 'release-and-snapshot-bound' },
  sorts: BROWSE_SORTS,
  searchable: ['code', 'title', 'subject', 'description'],
  constraints: {
    course: ['q', 'subject', 'creditsMin', 'creditsMax'],
    class: ['delivery', 'building', 'instructor', 'days', 'timeFrom', 'timeTo', 'dateFrom', 'dateTo'],
    sameSection: true,
    timeMatch: TIME_MATCHES, meetings: MEETING_MATCHES,
    scheduleBasis: 'Times are wall-clock times in the recorded campus time zone; dates are calendar dates of the academic period.',
    dateBasis: 'term',
  },
  timeZone,
  scheduleKinds: SCHEDULE_KINDS,
  unavailable: Object.entries(UNSUPPORTED_CONSTRAINTS).map(([field, reason]) => ({ field, reason })),
  facets,
})

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

export const validateBrowseProvenance = (provenance) => {
  const errors = []
  if (!isObject(provenance)) return ['provenance is required']
  for (const key of ['bindingId', 'catalogReleaseId', 'releaseDecisionId', 'snapshotDigest', 'verifiedAt']) if (typeof provenance[key] !== 'string' || !provenance[key]) errors.push(`provenance.${key} is required`)
  if (!isObject(provenance.snapshot)) errors.push('provenance.snapshot is required')
  else for (const entity of BROWSE_SNAPSHOT_ENTITIES) {
    const item = provenance.snapshot[entity]
    if (!isObject(item) || !Number.isInteger(item.datasetVersion) || !Number.isInteger(item.rowCount) || typeof item.digest !== 'string') errors.push(`provenance.snapshot.${entity} needs datasetVersion, rowCount and digest`)
  }
  return errors
}

/** Check a browse answer for the fields every consumer relies on. Used by tests and by scripts/validate-catalog-browse.mjs. */
export const validateBrowseResponse = (response) => {
  const errors = []
  if (!isObject(response)) return ['response must be an object']
  if (response.contract !== CATALOG_BROWSE_CONTRACT_ID) errors.push('contract id is missing')
  if (response.version !== CATALOG_BROWSE_VERSION) errors.push('contract version is missing')
  if (response.available === false) {
    if (!BROWSE_REFUSALS[response.refusal?.code]) errors.push('a refusal needs a known code')
    else if (response.refusal.status !== BROWSE_REFUSALS[response.refusal.code].status) errors.push('refusal status differs from the contract')
    if (response.refusal?.reason && !Object.hasOwn(UNAVAILABLE_REASONS, response.refusal.reason)) errors.push('refusal reason is unknown')
    if (response.results || response.course) errors.push('a refusal carries no data')
    return errors
  }
  if (response.available !== true) errors.push('available must be true or false')
  errors.push(...validateBrowseProvenance(response.provenance))
  if (response.view === 'results') {
    if (!Array.isArray(response.results)) errors.push('results must be a list')
    if (!isObject(response.page) || !Number.isInteger(response.page.total) || response.page.totalIsExact !== true) errors.push('page needs an exact total')
    if (response.page && response.page.limit > BROWSE_PAGE.max) errors.push('page limit exceeds the contract maximum')
    for (const row of response.results || []) {
      if (!row.courseId || !row.code) errors.push('a result needs courseId and code')
      for (const section of row.classes?.shown || []) errors.push(...validateBrowseSection(section))
    }
  }
  return errors
}

export const validateBrowseSection = (section) => {
  const errors = []
  if (!section?.sectionId) errors.push('a section needs sectionId')
  if (!SCHEDULE_KINDS.includes(section?.schedule?.kind)) errors.push('a section schedule needs a known kind')
  if (section?.schedule?.kind !== 'scheduled' && section?.schedule?.meetings?.length) errors.push('only a scheduled section has meetings')
  const seats = section?.seats
  if (!seats || typeof seats.known !== 'boolean') errors.push('a section needs a seats statement')
  else if (!seats.known && (seats.open !== null || seats.capacity !== null)) errors.push('unknown seats must not carry a number')
  if (section?.price?.known !== false && section?.price?.known !== true) errors.push('a section needs a price statement')
  else if (!section.price.known && section.price.amount !== null) errors.push('an unknown price must not carry an amount')
  return errors
}

/**
 * A binding is the auditable link from an approved catalog release to the exact published snapshot browse reads.
 * It is created only by the platform server from a recorded release approval and the live evidence, never from a request body.
 */
export const validateCatalogReleaseBinding = (binding) => {
  const errors = []
  if (!isObject(binding)) return ['binding must be an object']
  for (const key of ['id', 'catalogReleaseId', 'releaseDecisionId', 'proposalId', 'snapshotDigest', 'createdBy', 'createdAt']) if (typeof binding[key] !== 'string' || !binding[key]) errors.push(`binding.${key} is required`)
  if (!BINDING_STATUSES.includes(binding.status)) errors.push('binding.status is invalid')
  if (!Array.isArray(binding.approvedBy) || !binding.approvedBy.length) errors.push('binding.approvedBy must name the approvers of the release')
  if (!isObject(binding.evidence)) errors.push('binding.evidence is required')
  else for (const entity of BROWSE_SNAPSHOT_ENTITIES) {
    const item = binding.evidence[entity]
    if (!isObject(item) || !Number.isInteger(item.datasetVersion) || !Number.isInteger(item.rowCount) || typeof item.digest !== 'string' || !Array.isArray(item.loadIds)) errors.push(`binding.evidence.${entity} needs datasetVersion, rowCount, digest and loadIds`)
  }
  if (binding.status === 'revoked' && (!binding.revokedBy || !binding.revokedAt || !binding.revokedReason)) errors.push('a revoked binding needs revokedBy, revokedAt and revokedReason')
  if (binding.status === 'superseded' && !binding.supersededBy) errors.push('a superseded binding needs supersededBy')
  if (binding.timeZone !== null && binding.timeZone !== undefined && typeof binding.timeZone?.zone !== 'string') errors.push('binding.timeZone must be { zone, source } or null')
  return errors
}

/** The contract itself must be consistent; run by the validator script. */
export const validateCatalogBrowseContract = () => {
  const errors = []
  for (const [code, spec] of Object.entries(BROWSE_REFUSALS)) if (!Number.isInteger(spec.status) || !spec.message) errors.push(`refusal ${code} needs a status and message`)
  for (const reason of Object.keys(UNAVAILABLE_REASONS)) if (!/^[a-z_]+$/.test(reason)) errors.push(`reason ${reason} is not well formed`)
  for (const name of BROWSE_ONLY_PARAMETERS) if (!Object.hasOwn(BROWSE_PARAMETERS, name)) errors.push(`browse-only parameter ${name} is not declared`)
  for (const field of Object.keys(UNSUPPORTED_CONSTRAINTS)) if (Object.hasOwn(BROWSE_PARAMETERS, field)) errors.push(`${field} is both supported and unsupported`)
  if (BROWSE_PAGE.default > BROWSE_PAGE.max) errors.push('default page size exceeds the maximum')
  for (const unit of Object.values(CATALOG_BROWSE_WORK_UNITS)) if (!/^highered\.catalog\.[a-z-]+$/.test(unit)) errors.push(`${unit} is not a catalog work unit id`)
  const caps = browseCapabilities()
  for (const field of CLASS_CONSTRAINTS) if (!caps.constraints.class.includes(field)) errors.push(`capabilities omit ${field}`)
  return errors
}
