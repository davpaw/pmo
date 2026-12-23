import { dropPlan, initialAssist, reduceAssist, resetAssist } from './assist.js'
import {
  BROWSE_PAGE, BROWSE_SORTS, CATALOG_BROWSE_CONTRACT_ID, DAY_CODES, DELIVERY_MODES, MEETING_MATCHES, TIME_MATCHES, parseBrowseQuery, parseClockMinutes, isoDay,
} from '../../../src/contracts/catalog-browse.js'

/**
 * The one query model behind the guided controls, the result list, the selected course and the page address (step 8.83.4).
 * It holds only what the person chose; what the catalog answers is the server's (the published browse contract,
 * src/contracts/catalog-browse.js). Nothing here derives a catalog, filters rows or guesses a section: it builds the
 * read paths the server answers and keeps the screen state consistent while those answers arrive.
 */
export const BROWSE_SEARCH_PATH = '/v1/catalog/course-search'
export const BROWSE_DETAIL_PATH = '/v1/catalog/course-detail'
export const COMPARE_LIMIT = 3
export const SORT_CHOICES = BROWSE_SORTS
export { DAY_CODES, DELIVERY_MODES, MEETING_MATCHES, TIME_MATCHES }

/** Time windows the guided control offers. Each is a named, explicit range of campus wall-clock time (the contract fixes the semantics). */
export const TIME_WINDOWS = Object.freeze({
  morning: { timeFrom: '00:00', timeTo: '12:00' },
  afternoon: { timeFrom: '12:00', timeTo: '17:00' },
  evening: { timeFrom: '17:00', timeTo: '23:59' },
})

/** Starter filters shown as buttons; each is a typed patch over the active query, never free text sent to a model. */
export const STARTERS = Object.freeze({
  online: { delivery: ['online'] },
  inPerson: { delivery: ['in_person'] },
  evening: { ...TIME_WINDOWS.evening, timeMatch: 'within' },
  afternoon: { ...TIME_WINDOWS.afternoon, timeMatch: 'within' },
  tuesdayThursday: { days: ['Tu', 'Th'] },
})

const TEXT = (value, max = 120) => String(value ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
const CODE = /^[A-Za-z0-9][A-Za-z0-9 _.-]{0,39}$/
const ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/
const CLOCK = /^\d{1,2}:\d{2}$/
const NUMBER = /^\d{1,3}(?:\.\d{1,2})?$/

export const emptyQuery = () => ({
  q: '', subject: '', creditsMin: '', creditsMax: '', delivery: [], building: '', instructor: '', instructorName: '', days: [],
  timeFrom: '', timeTo: '', timeMatch: 'within', meetings: 'any', dateFrom: '', dateTo: '', period: '', sort: '',
})

const list = (value, allowed) => {
  const items = Array.isArray(value) ? value : String(value ?? '').split(',')
  const wanted = new Set(items.map((item) => String(item).trim()))
  return allowed.filter((item) => wanted.has(item))
}

/** A query from anything: unknown or invalid fields are dropped and named, never kept. */
export const cleanQuery = (input = {}) => {
  const query = emptyQuery()
  const dropped = []
  const take = (key, ok, fix = (value) => value) => {
    if (input[key] === undefined || input[key] === null || input[key] === '' || (Array.isArray(input[key]) && !input[key].length)) return
    // Markup characters and control characters are refused, not stripped into something else.
    if (typeof input[key] === 'string' && /[\u0000-\u001f<>]/.test(input[key])) { dropped.push(key); return }
    const value = fix(input[key])
    if (ok(value)) query[key] = value
    else dropped.push(key)
  }
  take('q', (value) => value.length > 0, (value) => TEXT(value))
  take('subject', (value) => CODE.test(value), (value) => TEXT(value, 40))
  take('creditsMin', (value) => NUMBER.test(value), (value) => String(value).trim())
  take('creditsMax', (value) => NUMBER.test(value), (value) => String(value).trim())
  take('building', (value) => value.length > 0, (value) => TEXT(value))
  take('instructor', (value) => ID.test(value), (value) => TEXT(value, 80))
  take('instructorName', (value) => value.length > 0, (value) => TEXT(value))
  take('timeFrom', (value) => CLOCK.test(value) && parseClockMinutes(value) !== null, (value) => String(value).trim())
  take('timeTo', (value) => CLOCK.test(value) && parseClockMinutes(value) !== null, (value) => String(value).trim())
  take('dateFrom', (value) => isoDay(value) !== null, (value) => String(value).trim())
  take('dateTo', (value) => isoDay(value) !== null, (value) => String(value).trim())
  take('period', (value) => CODE.test(value), (value) => TEXT(value, 40))
  take('sort', (value) => BROWSE_SORTS.includes(value), (value) => String(value).trim())
  take('timeMatch', (value) => TIME_MATCHES.includes(value), (value) => String(value).trim())
  take('meetings', (value) => MEETING_MATCHES.includes(value), (value) => String(value).trim())
  const delivery = list(input.delivery, DELIVERY_MODES)
  if (delivery.length) query.delivery = delivery
  else if (input.delivery?.length) dropped.push('delivery')
  const days = list(input.days, DAY_CODES)
  if (days.length) query.days = days
  else if (input.days?.length) dropped.push('days')
  // A name without its stable id is not an instructor choice.
  if (!query.instructor) query.instructorName = ''
  return { query, dropped }
}

export const hasScheduleConstraint = (query) => Boolean(query.days.length || query.timeFrom || query.timeTo || query.dateFrom || query.dateTo)
export const hasClassConstraint = (query) => hasScheduleConstraint(query) || Boolean(query.delivery.length || query.building || query.instructor)

/** The inputs of one read, in the contract's names. Empty fields are left out; schedule options travel only with a schedule constraint. */
const paramsOf = (query, { unit, cursor = '', courseId = '' } = {}) => {
  const out = [['contract', CATALOG_BROWSE_CONTRACT_ID]]
  const add = (key, value) => { if (value !== '' && value !== undefined && value !== null && !(Array.isArray(value) && !value.length)) out.push([key, Array.isArray(value) ? value.join(',') : String(value)]) }
  if (unit === 'detail') add('courseId', courseId)
  if (unit === 'search') { add('q', query.q); add('subject', query.subject); add('creditsMin', query.creditsMin); add('creditsMax', query.creditsMax); add('sort', query.sort); add('limit', BROWSE_PAGE.default); add('cursor', cursor) }
  add('delivery', query.delivery); add('building', query.building); add('instructor', query.instructor); add('days', query.days)
  add('timeFrom', query.timeFrom); add('timeTo', query.timeTo); add('dateFrom', query.dateFrom); add('dateTo', query.dateTo)
  if (hasScheduleConstraint(query)) { add('timeMatch', query.timeMatch); add('meetings', query.meetings) }
  add('period', query.period)
  return out
}
const pathOf = (base, params) => `${base}?${new URLSearchParams(params).toString()}`

export const searchPath = (query, cursor = '') => pathOf(BROWSE_SEARCH_PATH, paramsOf(query, { unit: 'search', cursor }))
export const detailPath = (query, courseId) => pathOf(BROWSE_DETAIL_PATH, paramsOf(query, { unit: 'detail', courseId }))
export const capabilitiesPath = (period = '') => pathOf(BROWSE_SEARCH_PATH, [['contract', CATALOG_BROWSE_CONTRACT_ID], ['view', 'capabilities'], ...(period ? [['period', period]] : [])])
export const instructorsPath = (text = '', period = '') => pathOf(BROWSE_SEARCH_PATH, [['contract', CATALOG_BROWSE_CONTRACT_ID], ['view', 'instructors'], ...(text ? [['q', text]] : []), ['limit', BROWSE_PAGE.max], ...(period ? [['period', period]] : [])])
/** The default (empty) read paths, which a host may always call. */
export const DEFAULT_PATHS = Object.freeze({ capabilities: capabilitiesPath(), results: searchPath(emptyQuery()), instructors: instructorsPath() })

/** Whether a path is one of the two catalog reads built from a valid browse query. The contract's own parser decides; nothing else is allowed. */
export const allowsBrowsePath = (path) => {
  let url
  try { url = new URL(String(path), 'http://catalog.invalid') } catch { return false }
  if (url.origin !== 'http://catalog.invalid' || url.hash || ![BROWSE_SEARCH_PATH, BROWSE_DETAIL_PATH].includes(url.pathname) || String(path).length > 1500) return false
  const seen = new Set()
  const input = {}
  for (const [key, value] of url.searchParams) { if (seen.has(key)) return false; seen.add(key); input[key] = value }
  if (input.contract !== CATALOG_BROWSE_CONTRACT_ID) return false
  return parseBrowseQuery(input, { unit: url.pathname === BROWSE_DETAIL_PATH ? 'detail' : 'search' }).ok
}

// ---------------------------------------------------------------------------------------------------------------------
// Screen state

export const initialBrowse = () => ({
  query: emptyQuery(), pages: [], courseId: '', compare: [], filtersOpen: null, advancedOpen: false, draft: null, instructorText: '', notice: null, seen: null, learnerId: '', assist: initialAssist(),
})

const KEEP_BOUND = 40000
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b)
export const pageNumber = (ui) => ui.pages.at(-1)?.page ?? 1
export const cursorOf = (ui) => ui.pages.at(-1)?.cursor ?? ''
/** A page reached by walking forward can go back one page; one restored from an address can only start again from the first. */
export const canGoPrevious = (ui) => ui.pages.length > 1 || (ui.pages.length === 1 && ui.pages[0].page === 2)
export const filterCount = (query) => chipsOf(query).length

/** The fields each removable filter clears. */
export const CHIP_FIELDS = Object.freeze({
  q: ['q'], subject: ['subject'], credits: ['creditsMin', 'creditsMax'], delivery: ['delivery'], building: ['building'], instructor: ['instructor', 'instructorName'],
  days: ['days'], time: ['timeFrom', 'timeTo', 'timeMatch'], dates: ['dateFrom', 'dateTo'], meetings: ['meetings'], period: ['period'],
})
/** The removable chips of an active query, in the order the controls appear. Each names the fields it clears. */
export const chipsOf = (query) => {
  const chips = []
  const add = (id, fields, values = {}) => chips.push({ id, fields: CHIP_FIELDS[id] ?? fields, values })
  if (query.q) add('q', ['q'], { value: query.q })
  if (query.subject) add('subject', ['subject'], { value: query.subject })
  if (query.creditsMin || query.creditsMax) add('credits', ['creditsMin', 'creditsMax'], { min: query.creditsMin, max: query.creditsMax })
  if (query.delivery.length) add('delivery', ['delivery'], { values: query.delivery })
  if (query.building) add('building', ['building'], { value: query.building })
  if (query.instructor) add('instructor', ['instructor', 'instructorName'], { value: query.instructorName || query.instructor })
  if (query.days.length) add('days', ['days'], { values: query.days })
  if (query.timeFrom || query.timeTo) add('time', ['timeFrom', 'timeTo', 'timeMatch'], { from: query.timeFrom, to: query.timeTo, match: query.timeMatch })
  if (query.dateFrom || query.dateTo) add('dates', ['dateFrom', 'dateTo'], { from: query.dateFrom, to: query.dateTo })
  if (query.meetings === 'all' && hasScheduleConstraint(query)) add('meetings', ['meetings'])
  if (query.period) add('period', ['period'], { value: query.period })
  return chips
}

const without = (query, fields) => {
  const next = { ...query }
  const blank = emptyQuery()
  for (const field of fields) next[field] = blank[field]
  return cleanQuery(next).query
}
const changed = (ui, query, extra = {}) => ({ ...ui, query, pages: [], notice: null, draft: null, assist: dropPlan(ui.assist), ...extra })
const draftOf = (ui, values) => (values ? cleanQuery(values).query : ui.draft)

/** The state after one action. Pure: it reads nothing, and an action it does not know changes nothing. */
export const reduceBrowse = (ui, action) => {
  switch (action.type) {
    case 'search': {
      const { query } = cleanQuery({ ...action.values, sort: action.values.sort ?? ui.query.sort })
      // A picked instructor stays picked unless the person chose another one.
      const keep = action.values.instructor === undefined && ui.query.instructor ? { instructor: ui.query.instructor, instructorName: ui.query.instructorName } : {}
      return changed(ui, cleanQuery({ ...query, ...keep }).query, action.values.instructorText !== undefined ? { instructorText: TEXT(action.values.instructorText, 60) } : {})
    }
    case 'patch': return changed(ui, cleanQuery({ ...ui.query, ...action.values }).query)
    case 'remove': return changed(ui, without(ui.query, action.fields))
    case 'clear': return changed(ui, emptyQuery(), { instructorText: '' })
    case 'sort': return changed(ui, cleanQuery({ ...ui.query, sort: action.value }).query)
    case 'next': return action.cursor ? { ...ui, pages: [...ui.pages, { cursor: String(action.cursor).slice(0, 600), page: pageNumber(ui) + 1 }], notice: null } : ui
    case 'previous': return canGoPrevious(ui) ? { ...ui, pages: ui.pages.slice(0, -1), notice: null } : ui
    case 'first': case 'restart': return { ...ui, pages: [], notice: null }
    case 'select': return { ...ui, courseId: /^[A-Za-z0-9]{1,40}$/.test(String(action.courseId)) ? String(action.courseId) : '', notice: null }
    case 'deselect': return { ...ui, courseId: '' }
    case 'open': return { ...ui, courseId: /^[A-Za-z0-9]{1,40}$/.test(String(action.courseId)) ? String(action.courseId) : '', notice: null }
    // Opening or closing a panel keeps what was typed but not yet searched.
    case 'toggleFilters': return { ...ui, filtersOpen: !action.open, draft: draftOf(ui, action.values) }
    case 'toggleAdvanced': return { ...ui, advancedOpen: !action.open, draft: draftOf(ui, action.values) }
    case 'compareToggle': {
      const entry = action.entry
      if (!entry?.courseId) return ui
      if (ui.compare.some((item) => item.courseId === entry.courseId)) return { ...ui, compare: ui.compare.filter((item) => item.courseId !== entry.courseId), notice: { id: 'compare.removed', code: entry.code } }
      if (ui.compare.length >= COMPARE_LIMIT) return { ...ui, notice: { id: 'compare.full' } }
      const next = [...ui.compare, { ...entry }]
      return JSON.stringify(next).length > KEEP_BOUND ? ui : { ...ui, compare: next, notice: { id: 'compare.added', code: entry.code } }
    }
    case 'compareRemove': return { ...ui, compare: ui.compare.filter((item) => item.courseId !== action.courseId), notice: null }
    case 'compareClear': return { ...ui, compare: [], notice: null }
    // The catalog release or snapshot changed under what the screen holds: the page, the picked course and the comparison belong to the old one.
    case 'released': return { ...ui, pages: [], courseId: '', compare: [], seen: action.key, assist: resetAssist(ui.assist), notice: ui.compare.length ? { id: 'compare.released', count: ui.compare.length } : null }
    case 'assistAsk': case 'assistResult': case 'assistDismiss': case 'assistApply': case 'assistUndo': case 'learner': return reduceAssist(ui, action, cleanQuery)
    case 'seen': return ui.seen === action.key ? ui : { ...ui, seen: action.key }
    case 'dismissNotice': return ui.notice ? { ...ui, notice: null } : ui
    default: return ui
  }
}
export const unchanged = (a, b) => sameJson(a, b)

// ---------------------------------------------------------------------------------------------------------------------
// The page address

/** Non-sensitive query, page and course identifiers only: never a learner, an audit or a context (the plan's URL rule). */
export const toSearchParams = (ui) => {
  const params = new URLSearchParams()
  const q = ui.query
  const put = (key, value) => { if (value !== '' && !(Array.isArray(value) && !value.length)) params.set(key, Array.isArray(value) ? value.join(',') : String(value)) }
  for (const key of ['q', 'subject', 'creditsMin', 'creditsMax', 'delivery', 'building', 'instructor', 'instructorName', 'days', 'timeFrom', 'timeTo', 'dateFrom', 'dateTo', 'period', 'sort']) put(key, q[key])
  if (hasScheduleConstraint(q)) { if (q.timeMatch !== 'within') put('timeMatch', q.timeMatch); if (q.meetings !== 'any') put('meetings', q.meetings) }
  if (ui.courseId) put('course', ui.courseId)
  if (ui.pages.length) { put('cursor', cursorOf(ui)); put('page', pageNumber(ui)) }
  return params
}
export const fromSearchParams = (input) => {
  const params = input instanceof URLSearchParams ? input : new URLSearchParams(String(input ?? '').replace(/^\?/, ''))
  const values = {}
  for (const key of ['q', 'subject', 'creditsMin', 'creditsMax', 'delivery', 'building', 'instructor', 'instructorName', 'days', 'timeFrom', 'timeTo', 'dateFrom', 'dateTo', 'period', 'sort', 'timeMatch', 'meetings']) if (params.has(key)) values[key] = params.get(key)
  const { query, dropped } = cleanQuery(values)
  const course = /^[A-Za-z0-9]{1,40}$/.test(params.get('course') ?? '') ? params.get('course') : ''
  const cursor = (params.get('cursor') ?? '').length <= 600 && /^c1\.[A-Za-z0-9_-]+$/.test(params.get('cursor') ?? '') ? params.get('cursor') : ''
  const page = Number(params.get('page'))
  return { query, courseId: course, cursor, page: cursor && Number.isInteger(page) && page > 1 && page < 10000 ? page : cursor ? 2 : 1, dropped }
}
/** The browse state a page address stands for. A restored page has no earlier cursors, so "previous" is not offered until it is walked forward again. */
export const browseFromParams = (input) => {
  const parsed = fromSearchParams(input)
  return { ...initialBrowse(), query: parsed.query, courseId: parsed.courseId, pages: parsed.cursor ? [{ cursor: parsed.cursor, page: parsed.page }] : [], droppedFromAddress: parsed.dropped }
}
