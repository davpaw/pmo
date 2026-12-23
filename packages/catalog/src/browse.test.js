import test from 'node:test'
import assert from 'node:assert/strict'
import { CATALOG_BROWSE_CONTRACT_ID, validateBrowseResponse } from '../../../src/contracts/catalog-browse.js'
import { createCatalogReadHandlers, createCatalogReadHandlersFromPublished, browseDetail, browseSearch, buildBrowseIndex } from './index.js'

const TERM = { term_code: 'F26', name: 'Fall 2026', start_date: '2026-08-24', end_date: '2026-12-11' }
const SPRING = { term_code: 'S27', name: 'Spring 2027', start_date: '2027-01-11', end_date: '2027-05-01' }
const COURSES = [
  { course_code: 'MATH 0220', title: 'Analytic Geometry and Calculus 1', credits: '4', subject: 'MATH', description: '# Limits\n\nStudy **limits** and derivatives.\n\n- continuity\n- series', description_format: 'markdown', description_language: 'en-US' },
  { course_code: 'MATH 0230', title: 'Calculus 2', credits: '4', subject: 'MATH', description: 'Integration, <b>raw</b> *text* and series.', description_format: '' },
  { course_code: 'ART 100', title: 'Studio Art', credits: '3', subject: 'ART', description: '' },
  { course_code: 'HIST 200', title: 'World History', credits: '3', subject: 'HIST' },
  { course_code: 'CE 900', title: 'Forklift Safety', credits: '0', subject: 'CE', description: 'Hands-on training.' },
]
const section = (course, code, extra) => ({ term_code: 'F26', course_code: course, section_code: code, ...extra })
const SECTIONS = [
  section('MATH 0220', '001', { delivery_mode: 'in_person', meeting_days: 'MW', start_time: '09:00', end_time: '10:15', instructor_id: 'I-100', instructor_name: 'Jordan Ellis', room_building: 'Thackeray', room_number: '110' }),
  // Same course: a Tuesday-afternoon online section taught by someone else. No single section is "Jordan Ellis on Tuesday afternoon".
  section('MATH 0220', '002', { delivery_mode: 'online', meeting_days: 'Tu', start_time: '14:00', end_time: '15:15', instructor_id: 'I-200', instructor_name: 'Sam Rivera' }),
  section('MATH 0220', '003', { delivery_mode: 'in_person', meeting_days: 'Arranged', instructor_id: 'I-100', instructor_name: 'Jordan Ellis' }),
  section('MATH 0220', '004', { status: 'cancelled', delivery_mode: 'online', meeting_days: 'Tu', start_time: '14:00', end_time: '15:15' }),
  section('MATH 0230', '001', { delivery_mode: 'hybrid', meeting_days: 'TuTh', start_time: '12:30', end_time: '13:45', instructor_id: 'I-300', instructor_name: 'Jordan Ellis', room_building: 'Thackeray' }),
  section('MATH 0230', '002', { delivery_mode: 'online', meeting_days: 'TBA', start_time: '09:00', end_time: '10:00', instructor_name: 'Alex Kim' }),
  section('ART 100', '001', { delivery_mode: 'online', meeting_days: 'Self paced', instructor_name: 'Alex Kim' }),
  section('ART 100', '002', { delivery_mode: 'in_person' }),
  section('HIST 200', '001', { delivery_mode: 'in_person', meeting_days: 'F', start_time: '10:00', end_time: '12:30', instructor_id: 'I-400', instructor_name: 'Pat Doe' }),
  { term_code: 'S27', course_code: 'MATH 0220', section_code: '001', delivery_mode: 'in_person', meeting_days: 'MWF', start_time: '08:00', end_time: '08:50', instructor_id: 'I-100', instructor_name: 'Jordan Ellis' },
  { term_code: 'S27', course_code: 'HIST 200', section_code: '001', delivery_mode: 'in_person', meeting_days: 'Su', start_time: '02:30', end_time: '03:30' },
]

const source = ({ courses = COURSES, sections = SECTIONS, terms = [TERM, SPRING], version = 1 } = {}) => {
  const tables = { courses, sections, terms, programs: [], enrollments: [] }
  return { datasetRows: (entity) => tables[entity] ?? [], datasetVersion: (...entities) => entities.map(() => version).join('.') }
}
const proof = (overrides = {}) => ({
  ok: true,
  provenance: {
    bindingId: 'crb-1', catalogReleaseId: 'catalog-release-fall-2026', releaseDecisionId: 'catalog-release-decisions-1', proposalId: 'p1', approvedBy: [{ actorId: 'registrar-1', role: 'registrar' }], snapshotDigest: 'digest-1',
    snapshot: Object.fromEntries(['courses', 'sections', 'terms', 'programs'].map((entity) => [entity, { datasetVersion: 1, rowCount: 1, digest: `d-${entity}` }])),
    verifiedAt: '2026-12-22T12:00:00.000Z', timeZone: { zone: 'America/New_York', source: 'Registrar calendar' }, termCode: 'F26', ...overrides,
  },
})
const ask = (input, { src = source(), p = proof() } = {}) => browseSearch({ index: buildBrowseIndex(src), proof: p, input: { contract: CATALOG_BROWSE_CONTRACT_ID, ...input }, source: src })
const detail = (input, { src = source(), p = proof() } = {}) => browseDetail({ index: buildBrowseIndex(src), proof: p, input: { contract: CATALOG_BROWSE_CONTRACT_ID, ...input }, source: src })
const codes = (answer) => answer.results.map((row) => row.code)
const ok = (answer) => { assert.equal(answer.available, true, JSON.stringify(answer.refusal)); assert.deepEqual(validateBrowseResponse(answer), []); return answer }

test('results carry exact totals, the release and snapshot they came from, and stable paging', () => {
  const first = ok(ask({ limit: '2' }))
  assert.deepEqual(codes(first), ['ART 100', 'CE 900'])
  assert.equal(first.page.total, 5)
  assert.equal(first.page.totalIsExact, true)
  assert.equal(first.provenance.catalogReleaseId, 'catalog-release-fall-2026')
  assert.equal(first.provenance.snapshotDigest, 'digest-1')
  assert.equal(first.provenance.period, 'F26', 'the bound release names its period and the answer states it')
  assert.equal(ask({}, { p: proof({ termCode: null }) }).provenance.period, 'S27', 'with no bound period the latest published one is used and stated')
  const second = ok(ask({ limit: '2', cursor: first.page.nextCursor }))
  const third = ok(ask({ limit: '2', cursor: second.page.nextCursor }))
  assert.deepEqual([...codes(first), ...codes(second), ...codes(third)], ['ART 100', 'CE 900', 'HIST 200', 'MATH 0220', 'MATH 0230'])
  assert.equal(third.page.hasMore, false)
  assert.equal(third.page.nextCursor, null)
  assert.equal(ask({ limit: '2' }).results.length, 2)
})

test('descriptions keep their text and declared format; missing stays missing; format is never guessed', () => {
  const math = detail({ courseId: 'MATH0220' })
  assert.equal(math.course.description.text.startsWith('# Limits\n\nStudy **limits**'), true, 'line breaks and Markdown survive')
  assert.equal(math.course.description.format, 'markdown')
  assert.equal(math.course.description.language, 'en-US')
  const calc2 = detail({ courseId: 'MATH0230' })
  assert.equal(calc2.course.description.format, 'unspecified', 'an undeclared format is not Markdown, even if it looks like it')
  assert.equal(calc2.course.description.text.includes('<b>raw</b>'), true, 'source text is kept as written for the reader to escape')
  assert.deepEqual(detail({ courseId: 'ART100' }).course.description, { present: false, text: null, format: null, language: null, source: null })
  assert.equal(detail({ courseId: 'HIST200' }).course.description.present, false)
  const row = ask({ q: 'limits' }).results[0]
  assert.equal(row.description.format, 'markdown')
  assert.equal(row.description.summary.includes('**'), false, 'the summary is plain text')
})

test('search reads code, title, subject and the plain text of descriptions, and ranks code and title first', () => {
  assert.deepEqual(codes(ask({ q: 'calculus' })), ['MATH 0230', 'MATH 0220'], 'relevance is the default order for a text search')
  assert.deepEqual(codes(ask({ q: 'calculus', sort: 'code' })), ['MATH 0220', 'MATH 0230'])
  assert.deepEqual(codes(ask({ q: 'math0230' })), ['MATH 0230'])
  assert.deepEqual(codes(ask({ q: 'derivatives' })), ['MATH 0220'], 'a description word finds the course')
  assert.deepEqual(codes(ask({ q: 'continuity' })), ['MATH 0220'], 'list text inside Markdown is searched')
  assert.deepEqual(codes(ask({ q: 'https' })), [])
  assert.deepEqual(codes(ask({ q: 'safety forklift' })), ['CE 900'])
  const ranked = codes(ask({ q: 'calculus', sort: 'relevance' }))
  assert.equal(ranked[0], 'MATH 0230', 'a title that starts with the words ranks first')
  assert.deepEqual(codes(ask({ subject: 'math' })), ['MATH 0220', 'MATH 0230'])
  assert.deepEqual(codes(ask({ creditsMin: '3', creditsMax: '3' })), ['ART 100', 'HIST 200'])
  assert.deepEqual(codes(ask({ creditsMax: '0' })), ['CE 900'], 'a declared zero is a number, and only that')
  assert.deepEqual(codes(ask({ sort: 'title' })), ['MATH 0220', 'MATH 0230', 'CE 900', 'ART 100', 'HIST 200'])
})

test('every class predicate matches the same section, and day, time and date the same meeting', () => {
  // Jordan Ellis teaches MW mornings (001) and, in another course, Tu/Th at 12:30. Sam Rivera teaches the Tuesday-afternoon online section.
  assert.deepEqual(codes(ask({ instructor: 'i.I-100' })), ['MATH 0220'])
  assert.deepEqual(codes(ask({ delivery: 'online', days: 'Tu', timeFrom: '14:00', timeTo: '17:00' })), ['MATH 0220'])
  const wrongSection = ask({ instructor: 'i.I-100', delivery: 'online', days: 'Tu' })
  assert.equal(wrongSection.page.total, 0, 'Jordan teaches no online Tuesday section; Sam does')
  assert.equal(ask({ instructor: 'i.I-100', days: 'M', timeFrom: '09:00', timeTo: '11:00' }).page.total, 1)
  assert.equal(ask({ instructor: 'i.I-100', days: 'M', timeFrom: '13:00' }).page.total, 0, 'afternoon on Monday is not satisfied by a different day')
  const afternoon = ask({ delivery: 'online', days: 'Tu', timeFrom: '14:00', timeTo: '17:00' }).results[0]
  assert.deepEqual(afternoon.classes.shown.map((item) => item.code), ['002'], 'only the qualifying section is shown, the cancelled one is not')
  assert.equal(afternoon.classes.total, 3, 'the course has three classes this period; the cancelled one is counted apart')
  assert.equal(afternoon.classes.otherSections, 2)
  assert.equal(afternoon.classes.excludedCancelled, 1)
  assert.equal(afternoon.classes.shown[0].instructor.name, 'Sam Rivera', 'the instructor shown is the qualifying section’s own')
})

test('arranged, self-paced, unavailable and unresolved schedules never match a day or time and stay distinct', () => {
  const unfiltered = ask({ q: 'art' }).results[0]
  assert.deepEqual(unfiltered.classes.shown.map((item) => item.schedule.kind), ['self_paced', 'unavailable'])
  assert.equal(ask({ q: 'art', days: 'M,Tu,W,Th,F,Sa,Su' }).page.total, 0)
  const calc = detail({ courseId: 'MATH0230' }).classes.items
  assert.equal(calc.find((item) => item.code === '002').schedule.kind, 'unresolved')
  assert.deepEqual(calc.find((item) => item.code === '002').schedule.published, { days: 'TBA', start: '09:00', end: '10:00' })
  assert.equal(calc.find((item) => item.code === '002').schedule.reviewRequired, true)
  assert.equal(detail({ courseId: 'MATH0220' }).classes.items.find((item) => item.code === '003').schedule.kind, 'arranged')
  assert.equal(detail({ courseId: 'MATH0220' }).classes.items.find((item) => item.code === '003').schedule.timeZone, null, 'no zone is claimed for a schedule that has no times')
  assert.equal(ask({ days: 'Tu', timeFrom: '12:00', timeTo: '15:00', q: 'calculus 2' }).page.total, 1)
})

test('same-course sections in one period are listed with a note, not a "no classes" claim, when none are published', () => {
  const none = detail({ courseId: 'CE900' })
  assert.equal(none.classes.total, 0)
  assert.match(none.classes.scheduleNote, /does not mean no class is offered/)
  assert.deepEqual(none.periodsWithClasses, [])
  assert.deepEqual(detail({ courseId: 'HIST200', period: 'S27' }).classes.items.map((item) => item.code), ['001'])
})

test('unknown seats and price are never zero, free or open', () => {
  for (const item of detail({ courseId: 'MATH0220' }).classes.items) {
    assert.deepEqual(item.seats, { known: false, open: null, capacity: null, reason: 'inventory_read_from_registration' })
    assert.deepEqual(item.price, { known: false, amount: null, currency: null })
  }
})

test('meetings=all and timeMatch=overlap are explicit semantics', () => {
  assert.equal(ask({ days: 'M', meetings: 'any' }).page.total, 1)
  assert.equal(ask({ days: 'M', meetings: 'all' }).page.total, 0, 'MW meets on Wednesday too')
  assert.equal(ask({ days: 'M,W', meetings: 'all' }).page.total, 1)
  assert.equal(ask({ days: 'Tu', timeFrom: '15:00', timeTo: '18:00', timeMatch: 'within' }).page.total, 0)
  assert.equal(ask({ days: 'Tu', timeFrom: '15:00', timeTo: '18:00', timeMatch: 'overlap' }).page.total, 1)
})

test('date ranges use the period dates; a daylight-saving boundary does not move a Sunday class', () => {
  // US clocks spring forward on Sunday 2027-03-14; the spring HIST class meets Sundays at 02:30, a wall-clock time that does not exist that day.
  const sunday = (extra) => ask({ period: 'S27', days: 'Su', ...extra })
  assert.deepEqual(codes(sunday({ dateFrom: '2027-03-14', dateTo: '2027-03-14' })), ['HIST 200'])
  assert.equal(sunday({ dateFrom: '2027-03-15', dateTo: '2027-03-19' }).page.total, 0, 'a Monday-to-Friday range holds no Sunday meeting')
  assert.equal(sunday({ dateFrom: '2027-05-02' }).page.total, 0, 'a range after the period holds nothing')
  assert.equal(sunday({ dateTo: '2027-01-10' }).page.total, 0, 'a range before the period holds nothing')
  assert.deepEqual(codes(sunday({ timeFrom: '02:00', timeTo: '04:00', dateFrom: '2027-03-14', dateTo: '2027-03-14' })), ['HIST 200'], 'times are compared as published wall-clock times, not shifted by the zone change')
  assert.equal(ask({ period: 'S27', days: 'M', dateFrom: '2027-03-14', dateTo: '2027-03-14' }).page.total, 0)
})

test('period selection is explicit and unknown periods are refused', () => {
  assert.equal(ask({ period: 'S27', q: 'math' }).results[0].classes.shown[0].term.code, 'S27')
  assert.equal(ask({ period: 'X99' }).refusal.code, 'PERIOD_UNKNOWN')
  const bound = ask({ q: 'math' }, { p: proof({ termCode: 'S27' }) })
  assert.equal(bound.provenance.period, 'S27', 'the bound release names its period')
})

test('time windows and dates need the recorded campus time zone; days alone do not', () => {
  const noZone = proof({ timeZone: null })
  assert.equal(ask({ days: 'M' }, { p: noZone }).available, true)
  for (const input of [{ timeFrom: '09:00' }, { timeTo: '10:00' }, { dateFrom: '2026-09-01' }, { dateTo: '2026-10-01' }]) assert.equal(ask(input, { p: noZone }).refusal.code, 'TIME_ZONE_NOT_RECORDED')
  assert.equal(ask({ days: 'M' }).results[0].classes.shown[0].schedule.timeZone.zone ?? ask({ days: 'M' }).results[0].classes.shown[0].schedule.timeZone, 'America/New_York')
})

test('instructor suggestions use stable ids, flag duplicate names and never open private people records', () => {
  const answer = ok({ ...ask({ view: 'instructors', q: 'jordan' }), view: 'instructors', results: undefined })
  assert.deepEqual(answer.instructors.map((item) => [item.id, item.sections, item.ambiguousName, item.identified]), [['i.I-100', 2, true, true], ['i.I-300', 1, true, true]], 'sections are counted in the requested period only')
  const all = ask({ view: 'instructors' }).instructors
  const alex = all.find((item) => item.name === 'Alex Kim')
  assert.equal(alex.identified, false, 'a name without an id is stable but not an identity')
  assert.match(alex.id, /^n\./)
  assert.equal(JSON.stringify(all).includes('@'), false)
  assert.deepEqual(Object.keys(all[0]).sort(), ['ambiguousName', 'courses', 'id', 'identified', 'name', 'period', 'sameNameCount', 'sections'])
  assert.equal(ask({ view: 'instructors', days: 'M' }).refusal.code, 'QUERY_UNSUPPORTED')
  const empty = ask({ view: 'instructors' }, { src: source({ sections: [] }) })
  assert.equal(empty.instructors.length, 0)
  assert.equal(empty.unavailable[0].field, 'instructor')
})

test('capabilities state facets and what the published data cannot answer', () => {
  const caps = ask({ view: 'capabilities' })
  assert.equal(caps.available, true)
  assert.deepEqual(caps.unavailable.map((item) => item.field).sort(), ['campus', 'category', 'creditType', 'price', 'program', 'seats'])
  assert.deepEqual(caps.facets.subject, ['ART', 'CE', 'HIST', 'MATH'])
  assert.deepEqual(caps.facets.delivery, ['in_person', 'online', 'hybrid'])
  assert.deepEqual(caps.periods.map((term) => term.code), ['S27', 'F26'])
  assert.equal(caps.timeZone.zone, 'America/New_York')
})

test('unsupported and invalid constraints are refused, not ignored', () => {
  for (const [input, code] of [[{ campus: 'Main' }, 'QUERY_UNSUPPORTED'], [{ program: 'Nursing' }, 'QUERY_UNSUPPORTED'], [{ seats: 'open' }, 'QUERY_UNSUPPORTED'], [{ limit: '9999' }, 'QUERY_INVALID'], [{ days: 'Moonday' }, 'QUERY_INVALID'], [{ release: 'another-release' }, 'RELEASE_MISMATCH']]) {
    const answer = ask(input)
    assert.equal(answer.available, false)
    assert.equal(answer.refusal.code, code, JSON.stringify(input))
    assert.equal(answer.results, undefined)
  }
  assert.equal(ask({ release: 'catalog-release-fall-2026' }).available, true)
  assert.equal(detail({ courseId: 'NOPE999' }).refusal.code, 'NOT_FOUND')
  assert.equal(detail({ courseId: 'MATH0220', limit: '5' }).refusal.code, 'QUERY_UNSUPPORTED')
})

test('facets are counts over the matching courses, with unavailable facets named', () => {
  const answer = ask({})
  assert.deepEqual(answer.facets.subject.map((item) => [item.value, item.count]), [['MATH', 2], ['ART', 1], ['CE', 1], ['HIST', 1]])
  assert.deepEqual(answer.facets.delivery.map((item) => item.value).sort(), ['hybrid', 'in_person', 'online'])
  assert.ok(answer.facets.unavailable.includes('campus'))
  const narrowed = ask({ days: 'Tu' })
  assert.deepEqual(narrowed.facets.days.map((item) => item.value).sort(), ['Th', 'Tu'], 'days of the qualifying sections only; the MW section does not qualify')
})

test('a cursor from another snapshot or binding is stale; another query or a forged cursor is invalid', () => {
  const first = ok(ask({ limit: '2' }))
  const later = proof({ snapshotDigest: 'digest-2' })
  assert.equal(ask({ limit: '2', cursor: first.page.nextCursor }, { p: later }).refusal.code, 'CURSOR_STALE')
  assert.equal(ask({ limit: '2', cursor: first.page.nextCursor }, { p: proof({ bindingId: 'crb-2' }) }).refusal.code, 'CURSOR_STALE')
  const changed = ask({ limit: '2', q: 'math', cursor: first.page.nextCursor })
  assert.equal(changed.refusal.code, 'CURSOR_INVALID')
  assert.equal(changed.refusal.details.reason, 'query_changed')
  assert.equal(ask({ cursor: 'c1.garbage' }).refusal.code, 'CURSOR_INVALID')
  assert.equal(ask({ limit: '2', cursor: first.page.nextCursor }).available, true)
})

test('no proof, no answer; the index must be the snapshot the proof names', () => {
  const src = source()
  const index = buildBrowseIndex(src)
  assert.equal(browseSearch({ index, proof: null, input: { contract: CATALOG_BROWSE_CONTRACT_ID }, source: src }).refusal.reason, 'release_not_bound')
  assert.equal(browseSearch({ index, proof: { ok: true }, input: { contract: CATALOG_BROWSE_CONTRACT_ID }, source: src }).refusal.reason, 'release_not_bound')
  const moved = source({ version: 2 })
  const refused = browseSearch({ index, proof: proof(), input: { contract: CATALOG_BROWSE_CONTRACT_ID }, source: moved })
  assert.equal(refused.refusal.reason, 'snapshot_changed', 'rows read at one version are never relabelled as another')
  assert.equal(browseDetail({ index, proof: proof(), input: { contract: CATALOG_BROWSE_CONTRACT_ID, courseId: 'MATH0220' }, source: moved }).refusal.reason, 'snapshot_changed')
})

test('the published handlers: older calls are unchanged, browse needs a verifying binding, browse-only inputs need the contract', () => {
  const src = source()
  const verifying = { verify: () => proof() }
  const handlers = createCatalogReadHandlersFromPublished(src, { bindings: verifying })
  const legacy = handlers['highered.catalog.course-search']({ query: { q: 'calculus' } })
  assert.equal(legacy.release, null)
  assert.equal(legacy.total, 2)
  assert.deepEqual(Object.keys(legacy.rows[0]).sort(), ['code', 'credits', 'id', 'level', 'subject', 'subjectName', 'title'], 'a list row carries no description')
  const legacyDetail = handlers['highered.catalog.course-detail']({ query: { courseId: 'MATH 0220' } })
  assert.equal(legacyDetail.found, true)
  assert.equal(legacyDetail.sectionsThisTerm, 1, 'the older read still counts the latest published term’s sections, as before')
  assert.equal(legacyDetail.description.startsWith('# Limits'), true)
  assert.equal(legacyDetail.descriptionFormat, 'markdown')
  assert.equal(handlers['highered.catalog.course-detail']({ query: { courseId: 'ART100' } }).description, null)
  assert.equal(handlers['highered.catalog.course-search']({ query: { days: 'M' } }).refusal.code, 'CONTRACT_REQUIRED')
  assert.equal(handlers['highered.catalog.course-detail']({ query: { courseId: 'MATH0220', period: 'F26' } }).refusal.code, 'CONTRACT_REQUIRED')
  assert.equal(handlers['highered.catalog.course-search']({ query: { contract: CATALOG_BROWSE_CONTRACT_ID } }).available, true)

  const unbound = createCatalogReadHandlersFromPublished(src)
  assert.equal(unbound['highered.catalog.course-search']({ query: { contract: CATALOG_BROWSE_CONTRACT_ID } }).refusal.reason, 'release_not_bound')
  assert.equal(unbound['highered.catalog.course-search']({ query: { q: 'calculus' } }).total, 2, 'the older read does not depend on a binding')
  const refusing = createCatalogReadHandlersFromPublished(src, { bindings: { verify: () => ({ ok: false, reason: 'binding_revoked' }) } })
  assert.equal(refusing['highered.catalog.course-detail']({ query: { contract: CATALOG_BROWSE_CONTRACT_ID, courseId: 'MATH0220' } }).refusal.reason, 'binding_revoked')
  assert.equal(refusing['highered.catalog.course-search']({ query: { q: 'calculus' } }).total, 2)
})

test('demonstration data is never an approved release; its older reads are unchanged', () => {
  const demo = createCatalogReadHandlers()
  const refused = demo['highered.catalog.course-search']({ query: { contract: CATALOG_BROWSE_CONTRACT_ID } })
  assert.equal(refused.refusal.reason, 'demonstration_data')
  assert.equal(demo['highered.catalog.course-detail']({ query: { contract: CATALOG_BROWSE_CONTRACT_ID, courseId: 'MATH0220' } }).refusal.reason, 'demonstration_data')
  assert.equal(demo['highered.catalog.course-search']({ query: { days: 'M' } }).refusal.code, 'CONTRACT_REQUIRED')
  assert.ok(demo['highered.catalog.course-search']({ query: { q: 'calculus' } }).total > 0)
  assert.equal(createCatalogReadHandlersFromPublished(null)['highered.catalog.course-search']({ query: { contract: CATALOG_BROWSE_CONTRACT_ID } }).refusal.reason, 'demonstration_data')
})

test('a large catalog pages without loss or repetition', () => {
  const courses = Array.from({ length: 130 }, (_, n) => ({ course_code: `BIO ${String(n).padStart(3, '0')}`, title: `Biology ${n}`, credits: '3', subject: 'BIO' }))
  const src = source({ courses, sections: [] })
  const seen = []
  let cursor
  for (let page = 0; page < 10; page += 1) {
    const answer = ok(ask({ limit: '50', ...(cursor ? { cursor } : {}) }, { src }))
    assert.equal(answer.page.total, 130)
    seen.push(...codes(answer))
    cursor = answer.page.nextCursor
    if (!cursor) break
  }
  assert.equal(seen.length, 130)
  assert.equal(new Set(seen).size, 130)
  assert.deepEqual(seen, [...seen].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })))
})
