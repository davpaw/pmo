import {
  BROWSE_PAGE, CATALOG_BROWSE_CONTRACT_ID, CATALOG_BROWSE_VERSION, DELIVERY_MODES, DESCRIPTION_FORMAT_UNSPECIFIED, MAX_DESCRIPTION_LENGTH,
  browseCapabilities, browseRefusal, canonicalQuery, classifySchedule, clockText, decodeCursor, encodeCursor, isoDay, normaliseDescriptionFormat,
  normaliseSourceLanguage, parseBrowseQuery, BROWSE_ONLY_PARAMETERS, refusalForErrors, scheduleSatisfies, searchableText, termWeekdaysInRange, CLASS_CONSTRAINTS,
} from '../../../src/contracts/catalog-browse.js'

/**
 * Release-bound catalog browse over published data (step 8.83.2).
 *
 * `buildBrowseIndex` reads the published courses, sections and terms once per dataset version. `browseSearch` and
 * `browseDetail` answer only for a verified binding: the caller (the platform) proves that the approved catalog release is
 * bound to exactly this published snapshot, and every answer carries that provenance. This file never decides whether a
 * release is approved; it only refuses to answer without proof, and refuses to answer from data other than the proof names.
 */

const courseKey = (code) => String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
const words = (text) => String(text ?? '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
const textOf = (value) => { const text = String(value ?? '').trim(); return text || null }
/** An id made only of letters, digits, dot and dash: every other character becomes _ and its code, so two sources never share an id. */
const safeId = (prefix, raw) => `${prefix}.${[...String(raw)].map((char) => (/[A-Za-z0-9.-]/.test(char) ? char : `_${char.codePointAt(0).toString(16)}_`)).join('')}`.slice(0, 80)

export const BROWSE_INDEX_ENTITIES = Object.freeze(['courses', 'sections', 'terms'])

const deliveryOf = (value) => {
  const text = String(value ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_')
  return DELIVERY_MODES.includes(text) ? text : null
}

const instructorOf = (row) => {
  const id = textOf(row.instructor_id), name = textOf(row.instructor_name)
  if (!id && !name) return null
  return id && id.length <= 60 ? { id: safeId('i', id), name, identified: true } : { id: safeId('n', words(name || id)), name, identified: false }
}

/** The indexed form of the published catalog. Built from `source.datasetRows`, at the dataset versions it records. */
export const buildBrowseIndex = (source) => {
  const versions = source.datasetVersion(...BROWSE_INDEX_ENTITIES)
  const terms = new Map(source.datasetRows('terms').map((row) => [String(row.term_code), { code: String(row.term_code), name: textOf(row.name), startDate: isoDay(row.start_date), endDate: isoDay(row.end_date) }]))
  const courses = new Map()
  for (const row of source.datasetRows('courses')) {
    const id = courseKey(row.course_code)
    const text = textOf(row.description)
    const format = text ? normaliseDescriptionFormat(row.description_format) : null
    const credits = Number(row.credits)
    const course = {
      id, code: String(row.course_code), title: String(row.title), subject: row.subject ? String(row.subject).toUpperCase() : null, subjectName: row.subject ? String(row.subject) : null,
      credits: Number.isFinite(credits) ? credits : null,
      description: text ? { text: text.slice(0, MAX_DESCRIPTION_LENGTH), format, language: normaliseSourceLanguage(row.description_language), truncated: text.length > MAX_DESCRIPTION_LENGTH } : null,
      plain: text ? searchableText(text, format) : '',
      sections: [],
    }
    course.fields = words(`${course.code} ${course.id} ${course.title} ${course.subjectName ?? ''}`)
    course.titleWords = words(course.title)
    course.plainWords = words(course.plain)
    courses.set(id, course)
  }
  const instructors = new Map()
  for (const row of source.datasetRows('sections')) {
    const course = courses.get(courseKey(row.course_code))
    if (!course) continue
    if (String(row.status ?? '').toLowerCase() === 'cancelled') { course.cancelled = (course.cancelled || 0) + 1; continue }
    const term = terms.get(String(row.term_code)) || { code: String(row.term_code), name: null, startDate: null, endDate: null }
    const schedule = classifySchedule({ days: row.meeting_days, start: row.start_time, end: row.end_time })
    const instructor = instructorOf(row)
    const building = textOf(row.room_building), room = textOf(row.room_number)
    const section = {
      sectionId: `${row.term_code}-${course.id}-${row.section_code}`, code: String(row.section_code), term,
      schedule: { kind: schedule.kind, meetings: schedule.meetings, raw: { days: textOf(row.meeting_days), start: textOf(row.start_time), end: textOf(row.end_time) } },
      delivery: deliveryOf(row.delivery_mode), deliveryText: textOf(row.delivery_mode),
      location: building || room ? { building, room } : null, instructor,
    }
    course.sections.push(section)
    if (instructor) {
      const held = instructors.get(instructor.id) || { ...instructor, sections: 0, courses: new Set(), terms: new Set(), byTerm: new Map() }
      held.sections += 1; held.courses.add(course.id); held.terms.add(section.term.code)
      const forTerm = held.byTerm.get(section.term.code) || { sections: 0, courses: new Set() }
      forTerm.sections += 1; forTerm.courses.add(course.id); held.byTerm.set(section.term.code, forTerm)
      if (!held.name && instructor.name) held.name = instructor.name
      instructors.set(instructor.id, held)
    }
  }
  const nameCount = new Map()
  for (const item of instructors.values()) if (item.name) nameCount.set(words(item.name), (nameCount.get(words(item.name)) || 0) + 1)
  for (const item of instructors.values()) item.sameNameCount = item.name ? nameCount.get(words(item.name)) : 1
  for (const course of courses.values()) course.sections.sort((a, b) => a.term.code.localeCompare(b.term.code) || a.code.localeCompare(b.code, 'en', { numeric: true }))
  const latest = [...terms.values()].filter((term) => term.startDate).sort((a, b) => b.startDate.localeCompare(a.startDate))[0]?.code ?? null
  return { versions, terms, courses, instructors, latestTerm: latest, has: { sections: courses.size > 0 && [...courses.values()].some((course) => course.sections.length) } }
}

const sectionView = (section, timeZone, matchesQuery) => ({
  sectionId: section.sectionId, code: section.code,
  term: { code: section.term.code, name: section.term.name, startDate: section.term.startDate, endDate: section.term.endDate },
  schedule: {
    kind: section.schedule.kind,
    meetings: section.schedule.meetings.map((meeting) => ({ day: meeting.day, start: clockText(meeting.start), end: clockText(meeting.end) })),
    timeZone: section.schedule.kind === 'scheduled' ? timeZone : null,
    ...(section.schedule.kind === 'unresolved' ? { published: section.schedule.raw, reviewRequired: true } : {}),
  },
  delivery: { id: section.delivery, published: section.deliveryText },
  location: section.location,
  instructor: section.instructor ? { id: section.instructor.id, name: section.instructor.name, identified: section.instructor.identified } : null,
  seats: { known: false, open: null, capacity: null, reason: 'inventory_read_from_registration' },
  price: { known: false, amount: null, currency: null },
  matchesQuery,
})

const periodOf = (index, query, bound) => {
  if (query.period) return index.terms.has(query.period) ? query.period : null
  if (bound?.termCode && index.terms.has(bound.termCode)) return bound.termCode
  return index.latestTerm
}

/** The class-level predicates of a query, all checked against one section. */
const sectionMatches = (section, query, termDaysFor) => {
  if (query.delivery?.length && !query.delivery.includes(section.delivery)) return false
  if (query.building && words(section.location?.building) !== words(query.building)) return false
  if (query.instructor && section.instructor?.id !== query.instructor) return false
  return scheduleSatisfies(section.schedule, query, (query.dateFrom || query.dateTo) ? termDaysFor(section.term) : null)
}

const classQueryActive = (query) => CLASS_CONSTRAINTS.some((name) => query[name] !== undefined)

const provenanceOf = (proof, period, index) => ({
  bindingId: proof.provenance.bindingId, catalogReleaseId: proof.provenance.catalogReleaseId, releaseDecisionId: proof.provenance.releaseDecisionId,
  proposalId: proof.provenance.proposalId ?? null, approvedBy: proof.provenance.approvedBy ?? [], snapshotDigest: proof.provenance.snapshotDigest, snapshot: proof.provenance.snapshot,
  verifiedAt: proof.provenance.verifiedAt, period, timeZone: proof.provenance.timeZone ?? null,
  ...(index.has.sections ? {} : { classes: 'No sections are published in this snapshot.' }),
})

const relevance = (course, query) => {
  const q = words(query.q)
  if (!q) return 0
  const key = courseKey(query.q)
  if (key && course.id === key) return 1000
  if (key && course.id.startsWith(key)) return 800
  if (course.titleWords.startsWith(q)) return 600
  const parts = q.split(' ')
  if (parts.every((part) => course.titleWords.includes(part))) return 400
  if (parts.every((part) => course.fields.includes(part))) return 300
  return 100
}
const matchesText = (course, query) => {
  const parts = words(query.q).split(' ').filter(Boolean)
  return parts.every((part) => course.fields.includes(part) || course.plainWords.includes(part))
}
const byCode = (a, b) => a.code.localeCompare(b.code, 'en', { numeric: true }) || a.id.localeCompare(b.id)

const tally = (map, value) => { if (value) map.set(value, (map.get(value) || 0) + 1) }
const counted = (map, labels = {}) => [...map.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))).map(([value, count]) => ({ value, count, ...(labels[value] ? { label: labels[value] } : {}) }))

const refuseZone = (query, proof) => ((query.timeFrom || query.timeTo || query.dateFrom || query.dateTo) && !proof.provenance.timeZone ? browseRefusal('TIME_ZONE_NOT_RECORDED', { field: query.timeFrom ? 'timeFrom' : query.timeTo ? 'timeTo' : query.dateFrom ? 'dateFrom' : 'dateTo' }) : null)

/**
 * Shared guards. `proof` is the platform's verified binding evidence: { provenance } on success. The index must be the
 * very snapshot the proof names; anything else is refused as a change, never relabelled.
 */
const guard = ({ index, proof, query, source }) => {
  if (!proof?.provenance) return browseRefusal('BROWSE_UNAVAILABLE', { reason: 'release_not_bound' })
  if (source && index.versions !== source.datasetVersion(...BROWSE_INDEX_ENTITIES)) return browseRefusal('BROWSE_UNAVAILABLE', { reason: 'snapshot_changed' })
  if (query.release && query.release !== proof.provenance.catalogReleaseId) return browseRefusal('RELEASE_MISMATCH', { field: 'release' })
  return null
}

export const browseCapabilitiesFor = ({ index, proof, source }) => {
  const refused = guard({ index, proof, query: {}, source })
  if (refused) return refused
  const subjects = new Map(), delivery = new Map(), buildings = new Map()
  for (const course of index.courses.values()) { tally(subjects, course.subject); for (const section of course.sections) { tally(delivery, section.delivery); tally(buildings, section.location?.building) } }
  return {
    available: true, view: 'capabilities', provenance: provenanceOf(proof, periodOf(index, {}, proof.provenance), index),
    ...browseCapabilities({ timeZone: proof.provenance.timeZone ?? null, facets: { subject: [...subjects.keys()].sort(), delivery: DELIVERY_MODES.filter((mode) => delivery.has(mode)), building: [...buildings.keys()].sort() } }),
    periods: [...index.terms.values()].map((term) => ({ code: term.code, name: term.name, startDate: term.startDate, endDate: term.endDate })).sort((a, b) => String(b.startDate).localeCompare(String(a.startDate))),
    description: { formats: ['plain_text', 'markdown', DESCRIPTION_FORMAT_UNSPECIFIED], note: 'Markdown is a declared source format; an undeclared format is literal text.' },
  }
}

export const browseSearch = ({ index, proof, input, source }) => {
  const parsed = parseBrowseQuery(input, { unit: 'search' })
  if (!parsed.ok) return refusalForErrors(parsed.errors)
  const query = parsed.query
  const refused = guard({ index, proof, query, source })
  if (refused) return refused
  if (query.view === 'capabilities') return { contract: CATALOG_BROWSE_CONTRACT_ID, version: CATALOG_BROWSE_VERSION, ...browseCapabilitiesFor({ index, proof, source }) }
  const period = periodOf(index, query, proof.provenance)
  if (query.period && !period) return browseRefusal('PERIOD_UNKNOWN', { field: 'period' })
  const zone = refuseZone(query, proof)
  if (zone) return zone
  if (query.view === 'instructors') return instructorSuggestions({ index, proof, query, period })

  let offset = 0
  if (query.cursor) {
    const cursor = decodeCursor(query.cursor)
    if (!cursor) return browseRefusal('CURSOR_INVALID', { field: 'cursor', details: { reason: 'unreadable' } })
    if (cursor.bindingId !== proof.provenance.bindingId || cursor.snapshotDigest !== proof.provenance.snapshotDigest) return browseRefusal('CURSOR_STALE', { field: 'cursor' })
    if (cursor.query !== canonicalQuery({ ...query, cursor: undefined })) return browseRefusal('CURSOR_INVALID', { field: 'cursor', details: { reason: 'query_changed' } })
    offset = cursor.offset
  }

  const termDays = new Map()
  const termDaysFor = (term) => {
    if (!termDays.has(term.code)) termDays.set(term.code, termWeekdaysInRange({ termStart: term.startDate, termEnd: term.endDate, dateFrom: query.dateFrom, dateTo: query.dateTo }))
    return termDays.get(term.code)
  }
  const classActive = classQueryActive(query)
  const matched = []
  for (const course of index.courses.values()) {
    if (query.subject && course.subject !== query.subject.toUpperCase()) continue
    if (query.creditsMin !== undefined && !(course.credits !== null && course.credits >= query.creditsMin)) continue
    if (query.creditsMax !== undefined && !(course.credits !== null && course.credits <= query.creditsMax)) continue
    if (query.q && !matchesText(course, query)) continue
    const inPeriod = course.sections.filter((section) => section.term.code === period)
    const qualifying = classActive ? inPeriod.filter((section) => sectionMatches(section, query, termDaysFor)) : inPeriod
    if (classActive && !qualifying.length) continue
    matched.push({ course, inPeriod, qualifying, score: relevance(course, query) })
  }
  matched.sort((a, b) => (query.sort === 'relevance' ? b.score - a.score : 0)
    || (query.sort === 'title' ? a.course.title.localeCompare(b.course.title, 'en', { sensitivity: 'base' }) : 0) || byCode(a.course, b.course))

  const subjects = new Map(), delivery = new Map(), days = new Map(), buildings = new Map(), credits = new Map()
  for (const item of matched) {
    tally(subjects, item.course.subject); tally(credits, item.course.credits === null ? null : String(item.course.credits))
    const sectionDelivery = new Set(), sectionDays = new Set(), sectionBuildings = new Set()
    for (const section of item.qualifying) { if (section.delivery) sectionDelivery.add(section.delivery); if (section.location?.building) sectionBuildings.add(section.location.building); for (const meeting of section.schedule.meetings) sectionDays.add(meeting.day) }
    sectionDelivery.forEach((value) => tally(delivery, value)); sectionDays.forEach((value) => tally(days, value)); sectionBuildings.forEach((value) => tally(buildings, value))
  }
  const total = matched.length
  const slice = matched.slice(offset, offset + query.limit)
  const nextOffset = offset + slice.length
  const hasMore = nextOffset < total
  const shown = (item) => item.qualifying.slice(0, 5).map((section) => sectionView(section, proof.provenance.timeZone ?? null, true))
  return {
    contract: CATALOG_BROWSE_CONTRACT_ID, version: CATALOG_BROWSE_VERSION, available: true, view: 'results',
    provenance: provenanceOf(proof, period, index),
    query: Object.fromEntries(Object.entries(query).filter(([key]) => key !== 'cursor' && !key.endsWith('Minutes'))),
    page: { limit: query.limit, offset, total, totalIsExact: true, returned: slice.length, hasMore, nextCursor: hasMore ? encodeCursor({ bindingId: proof.provenance.bindingId, snapshotDigest: proof.provenance.snapshotDigest, query: { ...query, cursor: undefined }, offset: nextOffset }) : null },
    results: slice.map((item) => ({
      courseId: item.course.id, code: item.course.code, title: item.course.title, subject: item.course.subject, credits: item.course.credits,
      description: item.course.description ? { present: true, format: item.course.description.format, language: item.course.description.language, summary: item.course.plain.slice(0, 200) } : { present: false, format: null, language: null, summary: null },
      classes: {
        period, total: item.inPeriod.length, matching: item.qualifying.length, otherSections: classActive ? item.inPeriod.length - item.qualifying.length : 0,
        excludedCancelled: item.course.cancelled || 0, shown: shown(item), shownIsPartial: item.qualifying.length > 5,
      },
    })),
    facets: { subject: counted(subjects), credits: counted(credits), delivery: counted(delivery), days: counted(days), building: counted(buildings), unavailable: browseCapabilities().unavailable.map((item) => item.field) },
  }
}

const instructorSuggestions = ({ index, proof, query, period }) => {
  const needle = words(query.q)
  const rows = [...index.instructors.values()]
    .filter((item) => (!period || item.terms.has(period)) && (!needle || words(item.name).includes(needle)))
    .sort((a, b) => String(a.name).localeCompare(String(b.name)) || a.id.localeCompare(b.id))
  const slice = rows.slice(0, query.limit)
  return {
    contract: CATALOG_BROWSE_CONTRACT_ID, version: CATALOG_BROWSE_VERSION, available: true, view: 'instructors',
    provenance: provenanceOf(proof, period, index),
    page: { limit: query.limit, offset: 0, total: rows.length, totalIsExact: true, returned: slice.length, hasMore: rows.length > slice.length, nextCursor: null },
    instructors: slice.map((item) => ({
      id: item.id, name: item.name, identified: item.identified, period, sections: period ? item.byTerm.get(period)?.sections ?? 0 : item.sections, courses: period ? item.byTerm.get(period)?.courses.size ?? 0 : item.courses.size,
      ambiguousName: item.sameNameCount > 1, sameNameCount: item.sameNameCount,
    })),
    unavailable: instructorsUnavailable(index),
  }
}
const instructorsUnavailable = (index) => (index.instructors.size ? [] : [{ field: 'instructor', reason: 'No published section names an instructor.' }])

export const browseDetail = ({ index, proof, input, source }) => {
  const parsed = parseBrowseQuery(input, { unit: 'detail' })
  if (!parsed.ok) return refusalForErrors(parsed.errors)
  const query = parsed.query
  const refused = guard({ index, proof, query, source })
  if (refused) return refused
  const period = periodOf(index, query, proof.provenance)
  if (query.period && !period) return browseRefusal('PERIOD_UNKNOWN', { field: 'period' })
  const zone = refuseZone(query, proof)
  if (zone) return zone
  const course = index.courses.get(courseKey(query.courseId))
  if (!course) return browseRefusal('NOT_FOUND', { field: 'courseId' })
  const termDays = new Map()
  const termDaysFor = (term) => {
    if (!termDays.has(term.code)) termDays.set(term.code, termWeekdaysInRange({ termStart: term.startDate, termEnd: term.endDate, dateFrom: query.dateFrom, dateTo: query.dateTo }))
    return termDays.get(term.code)
  }
  const classActive = classQueryActive(query)
  const inPeriod = course.sections.filter((section) => section.term.code === period)
  const items = inPeriod.map((section) => ({ section, matches: !classActive || sectionMatches(section, query, termDaysFor) }))
  const shown = classActive ? items.filter((item) => item.matches) : items
  return {
    contract: CATALOG_BROWSE_CONTRACT_ID, version: CATALOG_BROWSE_VERSION, available: true, view: 'detail',
    provenance: provenanceOf(proof, period, index),
    course: {
      courseId: course.id, code: course.code, title: course.title, subject: course.subject, credits: course.credits,
      description: course.description ? { present: true, ...course.description, source: 'published_catalog_release' } : { present: false, text: null, format: null, language: null, source: null },
    },
    classes: {
      period, total: inPeriod.length, matching: shown.length, otherSections: inPeriod.length - shown.length, excludedCancelled: course.cancelled || 0,
      scheduleNote: inPeriod.length ? null : 'No class is published for this course in this period; that does not mean no class is offered.',
      items: shown.map((item) => sectionView(item.section, proof.provenance.timeZone ?? null, item.matches)),
    },
    periodsWithClasses: [...new Set(course.sections.map((section) => section.term.code))].sort(),
  }
}

/**
 * Which read a call is. `browse` names the contract; `legacy` is the older read, unchanged; a browse-only input without the
 * contract is refused (never ignored).
 */
export const browseRequestKind = (query = {}) => {
  if (query.contract !== undefined) return { kind: 'browse' }
  const stray = BROWSE_ONLY_PARAMETERS.find((name) => query[name] !== undefined)
  return stray ? { kind: 'refused', refusal: browseRefusal('CONTRACT_REQUIRED', { field: stray }) } : { kind: 'legacy' }
}
