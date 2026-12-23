import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BROWSE_ONLY_PARAMETERS, BROWSE_PAGE, BROWSE_REFUSALS, CATALOG_BROWSE_CONTRACT_ID, CATALOG_BROWSE_VERSION, UNAVAILABLE_REASONS, UNSUPPORTED_CONSTRAINTS,
  browseCapabilities, browseRefusal, canonicalQuery, classifySchedule, decodeCursor, encodeCursor, isBrowseRefusal, meetingSatisfies, normaliseDescriptionFormat,
  normaliseSourceLanguage, parseBrowseQuery, parseMeetingDayText, refusalForErrors, scheduleSatisfies, searchableText, termWeekdaysInRange, validateBrowseResponse,
  validateBrowseSection, validateCatalogBrowseContract, validateCatalogReleaseBinding, weekdaysWithin,
  ASSIST_REFUSALS, BROWSE_ASSIST_CONTRACT_ID, CLARIFY_REASONS, PATCH_FIELDS, applyQueryPatch, assistRefusal, validateAssistResponse, validateQueryPatch,
} from './catalog-browse.js'

const query = (input, unit) => { const done = parseBrowseQuery({ contract: CATALOG_BROWSE_CONTRACT_ID, ...input }, { unit }); assert.ok(done.ok, JSON.stringify(done.errors)); return done.query }
const refused = (input, unit) => { const done = parseBrowseQuery({ contract: CATALOG_BROWSE_CONTRACT_ID, ...input }, { unit }); assert.equal(done.ok, false); return done.errors }

test('the contract is internally consistent', () => assert.deepEqual(validateCatalogBrowseContract(), []))

test('a query is typed, bounded and normalised; defaults are explicit', () => {
  const parsed = query({ q: '  calculus   2 ', subject: 'math', days: 'Tu,Th', timeFrom: '13:00', limit: '10', delivery: 'online,in_person' })
  assert.equal(parsed.q, 'calculus 2')
  assert.deepEqual(parsed.days, ['Tu', 'Th'])
  assert.deepEqual(parsed.delivery, ['in_person', 'online'])
  assert.equal(parsed.timeFromMinutes, 780)
  assert.equal(parsed.limit, 10)
  assert.equal(parsed.timeMatch, 'within')
  assert.equal(parsed.meetings, 'any')
  assert.equal(query({}).limit, BROWSE_PAGE.default)
  assert.equal(query({}).sort, 'code')
  assert.equal(query({ q: 'art' }).sort, 'relevance')
})

test('invalid and unsupported constraints are refused with their field, never dropped', () => {
  for (const bad of [{ limit: '500' }, { limit: '0' }, { days: 'Funday' }, { timeFrom: '25:00' }, { timeFrom: '9am' }, { dateFrom: '2026-02-30' }, { sort: 'popular' }, { delivery: 'teleport' }, { q: 'x'.repeat(121) }, { creditsMin: '-1' }, { instructor: '<script>' }]) {
    const errors = refused(bad)
    assert.equal(errors[0].field, Object.keys(bad)[0], JSON.stringify(bad))
    assert.equal(errors[0].code, 'QUERY_INVALID')
  }
  for (const field of Object.keys(UNSUPPORTED_CONSTRAINTS)) assert.deepEqual(refused({ [field]: 'x' }).map(({ field: name, code }) => [name, code]), [[field, 'QUERY_UNSUPPORTED']])
  assert.equal(refused({ surprise: '1' })[0].reason, 'unknown_parameter')
  assert.equal(refused({ creditsMin: '5', creditsMax: '3' })[0].reason, 'range_reversed')
  assert.equal(refused({ timeFrom: '15:00', timeTo: '14:00' })[0].reason, 'range_reversed')
  assert.equal(refused({ dateFrom: '2026-09-01', dateTo: '2026-08-01' })[0].reason, 'range_reversed')
  assert.equal(refused({ meetings: 'all' })[0].reason, 'needs_schedule_constraint')
  assert.equal(parseBrowseQuery({ contract: 'something-else' }).ok, false)
  assert.equal(refusalForErrors(refused({ surprise: '1' })).refusal.code, 'QUERY_UNSUPPORTED')
})

test('a read accepts only its own parameters', () => {
  assert.equal(refused({ courseId: 'MATH0220' }, 'search')[0].reason, 'not_for_this_read')
  assert.equal(refused({ courseId: 'MATH0220', limit: '5' }, 'detail')[0].reason, 'not_for_this_read')
  assert.equal(refused({}, 'detail')[0].reason, 'required')
  assert.deepEqual(query({ courseId: 'MATH0220', period: 'F26', days: 'M' }, 'detail').days, ['M'])
  assert.equal(refused({ q: 'a', days: 'M', view: 'instructors' })[0].reason, 'not_for_view')
  for (const name of BROWSE_ONLY_PARAMETERS) assert.ok(!['contract', 'q', 'subject', 'courseId'].includes(name))
})

test('a cursor carries its binding, snapshot, query and position, and nothing else is trusted', () => {
  const base = query({ q: 'art', limit: '5' })
  const cursor = encodeCursor({ bindingId: 'crb-1', snapshotDigest: 'abc', query: { ...base, cursor: 'ignored' }, offset: 5 })
  assert.deepEqual(decodeCursor(cursor), { bindingId: 'crb-1', snapshotDigest: 'abc', query: canonicalQuery(base), offset: 5 })
  for (const bad of ['', 'c1.', 'c1.@@@', 'c2.e30', 'x', null, `c1.${btoa('{"b":1}')}`, `c1.${btoa(JSON.stringify({ b: 'a', s: 'b', q: 'c', o: -1 }))}`]) assert.equal(decodeCursor(bad), null, String(bad))
  assert.notEqual(canonicalQuery(query({ q: 'art' })), canonicalQuery(query({ q: 'art', subject: 'ART' })))
})

test('refusals have a fixed status and a stated reason, and never carry data', () => {
  const state = browseRefusal('BROWSE_UNAVAILABLE', { reason: 'staged_not_published' })
  assert.equal(isBrowseRefusal(state), true)
  assert.equal(state.refusal.status, 503)
  assert.equal(state.refusal.reasonText, UNAVAILABLE_REASONS.staged_not_published)
  assert.deepEqual(validateBrowseResponse(state), [])
  assert.throws(() => browseRefusal('MADE_UP'))
  assert.throws(() => browseRefusal('BROWSE_UNAVAILABLE', { reason: 'made_up' }))
  assert.ok(validateBrowseResponse({ ...state, results: [] }).length)
  assert.equal(BROWSE_REFUSALS.CURSOR_STALE.status, 409)
})

test('a schedule is only what the source states: arranged, self-paced, unavailable and unresolved stay distinct', () => {
  assert.deepEqual(classifySchedule({ days: 'MWF', start: '9:00', end: '9:50' }).meetings.map((meeting) => meeting.day), ['M', 'W', 'F'])
  assert.equal(classifySchedule({ days: 'Tu/Th', start: '1:15 pm', end: '2:30 pm' }).meetings[0].start, 13 * 60 + 15)
  assert.equal(classifySchedule({ days: 'Arranged' }).kind, 'arranged')
  assert.equal(classifySchedule({ days: 'Self-paced' }).kind, 'self_paced')
  assert.equal(classifySchedule({}).kind, 'unavailable')
  assert.equal(classifySchedule({ days: '', start: '', end: '' }).kind, 'unavailable')
  for (const unresolved of [{ days: 'TBA', start: '9:00', end: '10:00' }, { days: 'MWF' }, { days: 'MWF', start: '10:00', end: '9:00' }, { days: '', start: '9:00', end: '10:00' }, { days: 'M', start: 'noonish', end: '1:00 pm' }]) assert.equal(classifySchedule(unresolved).kind, 'unresolved', JSON.stringify(unresolved))
  assert.equal(parseMeetingDayText('TR').exact, true)
  assert.equal(parseMeetingDayText('MWF TBA').exact, false)
})

test('time windows: entirely within versus overlapping, with one or both bounds', () => {
  const meeting = { day: 'Tu', start: 12 * 60 + 30, end: 13 * 60 + 45 }
  const within = (from, to) => meetingSatisfies(meeting, { timeFromMinutes: from, timeToMinutes: to, timeMatch: 'within' })
  const overlap = (from, to) => meetingSatisfies(meeting, { timeFromMinutes: from, timeToMinutes: to, timeMatch: 'overlap' })
  assert.equal(within(12 * 60, 17 * 60), true)
  assert.equal(within(13 * 60, 17 * 60), false, 'starts before the window')
  assert.equal(overlap(13 * 60, 17 * 60), true, 'but it overlaps it')
  assert.equal(overlap(13 * 60 + 45, 17 * 60), false, 'touching is not overlapping')
  assert.equal(within(undefined, 13 * 60 + 45), true)
  assert.equal(within(undefined, 13 * 60 + 44), false)
  assert.equal(overlap(undefined, 12 * 60 + 30), false)
  assert.equal(within(12 * 60 + 30, undefined), true)
})

test('all class predicates hold for one meeting: any-meeting versus all-meetings, and days with times', () => {
  const schedule = classifySchedule({ days: 'MW', start: '9:00', end: '10:00' })
  const mixed = { kind: 'scheduled', meetings: [{ day: 'M', start: 540, end: 600 }, { day: 'W', start: 840, end: 900 }] }
  assert.equal(scheduleSatisfies(schedule, { days: ['M'], meetings: 'any', timeMatch: 'within' }), true)
  assert.equal(scheduleSatisfies(schedule, { days: ['M'], meetings: 'all', timeMatch: 'within' }), false, 'the Wednesday meeting is outside the requested days')
  assert.equal(scheduleSatisfies(schedule, { days: ['M', 'W'], meetings: 'all', timeMatch: 'within' }), true)
  // Monday is in the morning, Wednesday in the afternoon: a Monday-afternoon request must not borrow Wednesday's time.
  assert.equal(scheduleSatisfies(mixed, { days: ['M'], timeFromMinutes: 720, timeFrom: '12:00', meetings: 'any', timeMatch: 'within' }), false)
  assert.equal(scheduleSatisfies(mixed, { days: ['W'], timeFromMinutes: 720, timeFrom: '12:00', meetings: 'any', timeMatch: 'within' }), true)
  assert.equal(scheduleSatisfies(mixed, { timeFromMinutes: 720, timeFrom: '12:00', meetings: 'all', timeMatch: 'within' }), false)
})

test('only a scheduled section can satisfy a schedule constraint; no constraint matches everything', () => {
  for (const kind of ['arranged', 'self_paced', 'unavailable', 'unresolved']) {
    assert.equal(scheduleSatisfies({ kind, meetings: [] }, { days: ['M'], meetings: 'any', timeMatch: 'within' }), false, kind)
    assert.equal(scheduleSatisfies({ kind, meetings: [] }, { meetings: 'any', timeMatch: 'within' }), true, `${kind} with no schedule constraint`)
  }
})

test('date ranges use calendar dates, so a daylight-saving change cannot move a weekday', () => {
  // US spring forward 2026-03-08 (a Sunday) and fall back 2026-11-01 (a Sunday).
  assert.deepEqual([...weekdaysWithin('2026-03-08', '2026-03-08')], ['Su'])
  assert.deepEqual([...weekdaysWithin('2026-11-01', '2026-11-01')], ['Su'])
  assert.deepEqual([...weekdaysWithin('2026-03-07', '2026-03-09')].sort(), ['M', 'Sa', 'Su'])
  assert.equal(weekdaysWithin('2026-03-09', '2026-03-08').size, 0)
  const term = { termStart: '2026-01-12', termEnd: '2026-05-01' }
  assert.equal(termWeekdaysInRange({ ...term, dateFrom: '2026-06-01' }).size, 0, 'a range after the term overlaps nothing')
  assert.deepEqual([...termWeekdaysInRange({ ...term, dateFrom: '2026-04-30', dateTo: '2026-06-01' })].sort(), ['F', 'Th'])
  assert.equal(termWeekdaysInRange({ termStart: null, termEnd: '2026-05-01' }), null, 'unknown term dates are unknown, not open')
  const meeting = { day: 'Su', start: 120, end: 180 }
  assert.equal(meetingSatisfies(meeting, { dateFrom: '2026-03-08', dateTo: '2026-03-08', timeMatch: 'within' }, termWeekdaysInRange({ ...term, dateFrom: '2026-03-08', dateTo: '2026-03-08' })), true)
  assert.equal(meetingSatisfies(meeting, { dateFrom: '2026-03-09', dateTo: '2026-03-13', timeMatch: 'within' }, termWeekdaysInRange({ ...term, dateFrom: '2026-03-09', dateTo: '2026-03-13' })), false)
})

test('descriptions keep their source; only a declared format is Markdown, and search sees plain text', () => {
  assert.equal(normaliseDescriptionFormat('Markdown'), 'markdown')
  assert.equal(normaliseDescriptionFormat('plain text'), 'plain_text')
  assert.equal(normaliseDescriptionFormat(''), 'unspecified')
  assert.equal(normaliseDescriptionFormat('html'), 'unspecified')
  assert.equal(normaliseSourceLanguage('es-419'), 'es-419')
  assert.equal(normaliseSourceLanguage('not a tag'), null)
  const markdown = '# Limits\n\nSee **calculus** and [the syllabus](https://example.org/x).\n\n- item one\n\n| a | b |\n|---|---|\n| 1 | 2 |\n<script>alert(1)</script>'
  const plain = searchableText(markdown, 'markdown')
  for (const kept of ['Limits', 'calculus', 'the syllabus', 'item one']) assert.ok(plain.includes(kept), kept)
  for (const gone of ['**', 'https://example.org', '](', '---', '<script>']) assert.ok(!plain.includes(gone), gone)
  assert.equal(searchableText('2 * 3 = 6 and a_b', 'plain_text'), '2 * 3 = 6 and a_b')
  assert.equal(searchableText('**not markdown**', 'unspecified'), '**not markdown**')
})

test('capabilities say what is unavailable and why', () => {
  const caps = browseCapabilities({ timeZone: { zone: 'America/New_York', source: 'registrar' } })
  assert.deepEqual(caps.unavailable.map((item) => item.field).sort(), Object.keys(UNSUPPORTED_CONSTRAINTS).sort())
  assert.ok(caps.unavailable.every((item) => item.reason.length > 10))
  assert.equal(caps.constraints.sameSection, true)
  assert.equal(caps.version, CATALOG_BROWSE_VERSION)
})

test('a section never presents unknown seats or price as a number', () => {
  const section = { sectionId: 'S', schedule: { kind: 'unavailable', meetings: [] }, seats: { known: false, open: null, capacity: null }, price: { known: false, amount: null } }
  assert.deepEqual(validateBrowseSection(section), [])
  assert.ok(validateBrowseSection({ ...section, seats: { known: false, open: 0, capacity: null } }).length)
  assert.ok(validateBrowseSection({ ...section, price: { known: false, amount: 0 } }).length)
  assert.ok(validateBrowseSection({ ...section, schedule: { kind: 'arranged', meetings: [{ day: 'M' }] } }).length)
})

const evidence = () => Object.fromEntries(['courses', 'sections', 'terms', 'programs'].map((entity) => [entity, { datasetVersion: 1, rowCount: 2, digest: 'd', loadIds: ['b1'] }]))
const binding = () => ({ id: 'crb-1', status: 'approved', catalogReleaseId: 'rel-1', releaseDecisionId: 'catalog-release-decisions-1', proposalId: 'p1', approvedBy: [{ actorId: 'registrar-1', role: 'registrar' }], snapshotDigest: 'x', createdBy: 'registrar-1', createdAt: '2026-12-22T00:00:00.000Z', evidence: evidence(), timeZone: null })

test('a release binding needs its approval, evidence and, when closed, who closed it and why', () => {
  assert.deepEqual(validateCatalogReleaseBinding(binding()), [])
  assert.ok(validateCatalogReleaseBinding({ ...binding(), approvedBy: [] }).length)
  assert.ok(validateCatalogReleaseBinding({ ...binding(), evidence: { courses: evidence().courses } }).length)
  assert.ok(validateCatalogReleaseBinding({ ...binding(), status: 'revoked' }).length)
  assert.deepEqual(validateCatalogReleaseBinding({ ...binding(), status: 'revoked', revokedBy: 'a', revokedAt: 'now', revokedReason: 'why' }), [])
  assert.ok(validateCatalogReleaseBinding({ ...binding(), status: 'superseded' }).length)
  assert.ok(validateCatalogReleaseBinding({ ...binding(), timeZone: 'America/New_York' }).length)
})

test('a successful answer must carry its provenance and an exact total', () => {
  const provenance = { bindingId: 'crb-1', catalogReleaseId: 'rel-1', releaseDecisionId: 'd', snapshotDigest: 'x', verifiedAt: 'now', snapshot: Object.fromEntries(['courses', 'sections', 'terms', 'programs'].map((entity) => [entity, { datasetVersion: 1, rowCount: 1, digest: 'd' }])) }
  const ok = { contract: CATALOG_BROWSE_CONTRACT_ID, version: CATALOG_BROWSE_VERSION, available: true, view: 'results', provenance, page: { limit: 20, total: 0, totalIsExact: true }, results: [] }
  assert.deepEqual(validateBrowseResponse(ok), [])
  assert.ok(validateBrowseResponse({ ...ok, provenance: undefined }).length)
  assert.ok(validateBrowseResponse({ ...ok, page: { limit: 20, total: 3, totalIsExact: false } }).length)
  assert.ok(validateBrowseResponse({ ...ok, page: { limit: 51, total: 0, totalIsExact: true } }).length)
})


// ---------------------------------------------------------------------------------------------------------------------
// Governed conversational query patches (step 8.83.5)

const BASE = { q: '', subject: '', delivery: [], days: [], timeFrom: '', timeTo: '', timeMatch: 'within', meetings: 'any', instructor: '', instructorName: '' }

test('a patch changes only allowlisted fields and each value passes the browse read\'s own rules', () => {
  const done = validateQueryPatch([
    { op: 'set', field: 'timeFrom', value: '12:00' }, { op: 'set', field: 'timeTo', value: '17:00' },
    { op: 'add', field: 'days', value: ['Tu', 'Th'] }, { op: 'set', field: 'delivery', value: 'online' },
  ], { query: BASE })
  assert.deepEqual(done.unsupported, [])
  assert.deepEqual(done.query.days, ['Tu', 'Th'])
  assert.equal(done.query.timeFrom, '12:00')
  assert.equal(done.changes.length, 4)
  assert.deepEqual(done.changes[2].before, {})
  assert.deepEqual(done.changes[2].after, { days: ['Tu', 'Th'] })
  for (const field of PATCH_FIELDS) assert.ok(['q', 'subject', 'creditsMin', 'creditsMax', 'delivery', 'building', 'instructor', 'days', 'timeFrom', 'timeTo', 'timeMatch', 'meetings', 'dateFrom', 'dateTo', 'sort'].includes(field))
})

test('an unknown field, an unavailable facet, a personal predicate and a bad value are named as not applied, never applied or dropped', () => {
  const done = validateQueryPatch([
    { op: 'set', field: 'delivery', value: 'online' },
    { op: 'set', field: 'role', value: 'registrar' },
    { op: 'set', field: 'program', value: 'BIO' },
    { op: 'set', field: 'seats', value: 'open' },
    { op: 'set', field: 'scope', value: 'my-major' },
    { op: 'set', field: 'timeFrom', value: '25:99' },
    { op: 'add', field: 'q', value: 'x' },
    'not an operation',
  ], { query: BASE })
  assert.deepEqual(done.query.delivery, ['online'], 'the supported part is applied')
  assert.deepEqual(done.ops.map((op) => op.field), ['delivery'])
  const byField = Object.fromEntries(done.unsupported.map((item) => [item.field, item]))
  assert.equal(byField.role.reason, 'unknown_field')
  assert.equal(byField.program.reason, 'program')
  assert.equal(byField.seats.reason, 'seats')
  assert.equal(byField['my-major'].reason, 'course_set_unavailable')
  assert.equal(byField.timeFrom.reason, 'invalid_value')
  assert.equal(done.unsupported.length, 7)
  assert.equal(applyQueryPatch(BASE, [{ op: 'set', field: 'program', value: 'BIO' }]), null)
})

test('removal by field or by chip group, a value of a list and clear all', () => {
  const have = { ...BASE, days: ['Tu', 'Th'], timeFrom: '12:00', timeTo: '17:00', instructor: 'I-1', instructorName: 'Jordan Ellis', delivery: ['online', 'hybrid'] }
  assert.deepEqual(validateQueryPatch([{ op: 'remove', field: 'instructor' }], { query: have }).query.instructor, '')
  assert.equal(validateQueryPatch([{ op: 'remove', field: 'instructor' }], { query: have }).query.instructorName, '')
  const time = validateQueryPatch([{ op: 'remove', field: 'time' }], { query: have }).query
  assert.deepEqual([time.timeFrom, time.timeTo, time.timeMatch], ['', '', 'within'])
  assert.deepEqual(validateQueryPatch([{ op: 'remove', field: 'days', value: 'Th' }], { query: have }).query.days, ['Tu'])
  assert.deepEqual(validateQueryPatch([{ op: 'remove', field: 'delivery', value: 'online' }], { query: have }).query.delivery, ['hybrid'])
  const cleared = validateQueryPatch([{ op: 'clear' }], { query: have })
  assert.deepEqual([cleared.query.days, cleared.query.instructor, cleared.query.timeFrom], [[], '', ''])
})

test('the patch bound: too many operations are refused, not truncated silently', () => {
  const many = Array.from({ length: 13 }, () => ({ op: 'set', field: 'q', value: 'a' }))
  const done = validateQueryPatch(many, { query: BASE })
  assert.equal(done.ops.length, 12)
  assert.equal(done.unsupported[0].reason, 'too_many_operations')
})

test('assist answers are checked: a proposal names its scope and sources, an answer its citations, a clarification a known reason', () => {
  const good = { contract: BROWSE_ASSIST_CONTRACT_ID, version: 'v', kind: 'proposal', changes: [], unsupported: [], query: {}, scope: { releaseKey: 'b|s', baseQuery: '{}' }, sources: [{ type: 'catalog-release' }] }
  assert.deepEqual(validateAssistResponse(good), [])
  assert.ok(validateAssistResponse({ ...good, sources: [] }).length)
  assert.ok(validateAssistResponse({ ...good, scope: {} }).length)
  assert.ok(validateAssistResponse({ ...good, kind: 'answer', citations: [] }).length)
  assert.ok(validateAssistResponse({ ...good, kind: 'clarify', clarify: { reason: 'because' } }).length)
  assert.deepEqual(validateAssistResponse({ ...good, kind: 'clarify', clarify: { reason: Object.keys(CLARIFY_REASONS)[0] } }), [])
  assert.deepEqual(validateAssistResponse(assistRefusal('ACTION_NOT_PERMITTED')), [])
  assert.throws(() => assistRefusal('NOPE'))
  assert.ok(Object.keys(ASSIST_REFUSALS).length >= 7)
})
