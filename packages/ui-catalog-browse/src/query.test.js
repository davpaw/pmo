import test from 'node:test'
import assert from 'node:assert/strict'
import { CATALOG_BROWSE_CONTRACT_ID, parseBrowseQuery } from '../../../src/contracts/catalog-browse.js'
import {
  CHIP_FIELDS, STARTERS, allowsBrowsePath, browseFromParams, canGoPrevious, capabilitiesPath, chipsOf, cleanQuery, cursorOf, detailPath, emptyQuery,
  fromSearchParams, initialBrowse, instructorsPath, pageNumber, reduceBrowse, searchPath, toSearchParams,
} from './query.js'

// Step 8.83.4: one query model for the controls, the read paths and the page address; it never keeps what the contract would refuse.
const params = (path) => Object.fromEntries(new URL(path, 'http://x.invalid').searchParams)

test('a query becomes only the contract inputs it names, and the contract accepts every path built from it', () => {
  const { query } = cleanQuery({ q: '  calculus  ', subject: 'MATH', delivery: ['online', 'in_person'], days: 'Tu,Th', timeFrom: '13:00', timeTo: '16:00', timeMatch: 'overlap', sort: 'title', instructor: 'i.I-100', instructorName: 'Jordan Ellis', creditsMin: '3' })
  const path = searchPath(query)
  assert.deepEqual(params(path), { contract: CATALOG_BROWSE_CONTRACT_ID, q: 'calculus', subject: 'MATH', creditsMin: '3', sort: 'title', limit: '20', delivery: 'in_person,online', instructor: 'i.I-100', days: 'Tu,Th', timeFrom: '13:00', timeTo: '16:00', timeMatch: 'overlap', meetings: 'any' })
  assert.equal(parseBrowseQuery(params(path), { unit: 'search' }).ok, true)
  assert.equal(allowsBrowsePath(path), true)
  // A name alone, and the schedule options without a schedule constraint, are never sent.
  assert.ok(!('instructorName' in params(path)))
  assert.deepEqual(params(searchPath(emptyQuery())), { contract: CATALOG_BROWSE_CONTRACT_ID, limit: '20' })
  assert.equal(allowsBrowsePath(searchPath(cleanQuery({ timeMatch: 'overlap', meetings: 'all' }).query)), true, 'unrelated options are dropped, not refused')
})

test('detail, capabilities and instructor paths are valid contract reads and carry the class constraints but not the paging', () => {
  const { query } = cleanQuery({ q: 'x', subject: 'MATH', days: 'Tu', building: 'North Hall', period: 'S27', sort: 'code' })
  const detail = params(detailPath(query, 'MATH0220'))
  assert.deepEqual(detail, { contract: CATALOG_BROWSE_CONTRACT_ID, courseId: 'MATH0220', building: 'North Hall', days: 'Tu', timeMatch: 'within', meetings: 'any', period: 'S27' })
  for (const path of [detailPath(query, 'MATH0220'), capabilitiesPath('S27'), instructorsPath('jor', 'S27'), capabilitiesPath(), instructorsPath()]) assert.equal(allowsBrowsePath(path), true, path)
})

test('only the two catalog read paths with a valid browse query are allowed', () => {
  const good = searchPath(emptyQuery())
  assert.equal(allowsBrowsePath(good), true)
  for (const bad of [
    '/v1/catalog/course-search', '/v1/catalog/course-search?q=x', `/v1/catalog/course-search?contract=other`, '/v1/catalog/course-detail?contract=highered.catalog.browse.v1',
    `${good}&category=x`, `${good}&program=cs`, `${good}&campus=north`, `${good}&seats=1`, `${good}&limit=500`, `${good}&days=Xx`, `${good}&q=<script>`, `${good}&q=a&q=b`,
    '/v1/platform/proposals', '//evil.example/v1/catalog/course-search?contract=highered.catalog.browse.v1', 'https://evil.example/v1/catalog/course-search?contract=highered.catalog.browse.v1', `${good}#frag`, `${good}&cursor=${'x'.repeat(700)}`,
  ]) assert.equal(allowsBrowsePath(bad), false, bad)
})

test('unsupported and invalid input is dropped and named, never kept', () => {
  const { query, dropped } = cleanQuery({ q: 'ok', subject: '<b>', delivery: ['teleport'], days: ['Xx'], timeFrom: '25:99', dateFrom: '2027-02-30', sort: 'random', creditsMin: '-1', category: 'x', program: 'cs' })
  assert.equal(query.q, 'ok')
  assert.deepEqual(dropped.sort(), ['creditsMin', 'dateFrom', 'days', 'delivery', 'sort', 'subject', 'timeFrom'].sort())
  assert.deepEqual([query.subject, query.delivery, query.days, query.timeFrom, query.sort], ['', [], [], '', ''])
  assert.ok(!('category' in query) && !('program' in query))
})

test('active filters are chips that each clear exactly their own fields', () => {
  const { query } = cleanQuery({ q: 'a', subject: 'MATH', creditsMin: '3', delivery: ['online'], instructor: 'i.1', instructorName: 'Jo', days: ['Tu'], timeFrom: '12:00', timeTo: '17:00', dateFrom: '2027-02-01', meetings: 'all', period: 'S27', building: 'North Hall' })
  const chips = chipsOf(query)
  assert.deepEqual(chips.map((chip) => chip.id), ['q', 'subject', 'credits', 'delivery', 'building', 'instructor', 'days', 'time', 'dates', 'meetings', 'period'])
  for (const chip of chips) assert.deepEqual(chip.fields, CHIP_FIELDS[chip.id])
  let ui = { ...initialBrowse(), query, pages: [{ cursor: 'c1.x', page: 2 }] }
  ui = reduceBrowse(ui, { type: 'remove', fields: CHIP_FIELDS.instructor })
  assert.deepEqual([ui.query.instructor, ui.query.instructorName, ui.query.subject], ['', '', 'MATH'])
  assert.deepEqual(ui.pages, [], 'changing the query starts again from the first page')
  ui = reduceBrowse(ui, { type: 'clear' })
  assert.deepEqual(chipsOf(ui.query), [])
})

test('paging keeps a stable stack: next adds a cursor, previous goes back one page, a restored page can only restart', () => {
  let ui = initialBrowse()
  assert.deepEqual([pageNumber(ui), cursorOf(ui), canGoPrevious(ui)], [1, '', false])
  ui = reduceBrowse(ui, { type: 'next', cursor: 'c1.aaa' })
  assert.deepEqual([pageNumber(ui), cursorOf(ui), canGoPrevious(ui)], [2, 'c1.aaa', true])
  ui = reduceBrowse(ui, { type: 'next', cursor: 'c1.bbb' })
  assert.deepEqual([pageNumber(ui), cursorOf(ui)], [3, 'c1.bbb'])
  ui = reduceBrowse(ui, { type: 'previous' })
  assert.deepEqual([pageNumber(ui), cursorOf(ui)], [2, 'c1.aaa'])
  ui = reduceBrowse(ui, { type: 'previous' })
  assert.deepEqual([pageNumber(ui), cursorOf(ui)], [1, ''])
  const restored = browseFromParams('?q=x&cursor=c1.zzz&page=4')
  assert.deepEqual([pageNumber(restored), canGoPrevious(restored)], [4, false])
  assert.equal(reduceBrowse(restored, { type: 'previous' }), restored)
  assert.deepEqual(reduceBrowse(restored, { type: 'first' }).pages, [])
  assert.deepEqual(reduceBrowse(initialBrowse(), { type: 'next', cursor: '' }).pages, [])
})

test('a new search, sort or filter always returns to the first page and keeps the picked instructor unless another is chosen', () => {
  let ui = reduceBrowse(initialBrowse(), { type: 'search', values: { q: 'calc', instructor: 'i.1', instructorName: 'Jo Ellis', instructorText: 'jo' } })
  ui = reduceBrowse(ui, { type: 'next', cursor: 'c1.aaa' })
  ui = reduceBrowse(ui, { type: 'sort', value: 'title' })
  assert.deepEqual([ui.pages, ui.query.sort, ui.query.instructor, ui.instructorText], [[], 'title', 'i.1', 'jo'])
  ui = reduceBrowse(ui, { type: 'search', values: { q: 'calc', instructor: '' } })
  assert.equal(ui.query.instructor, '')
  assert.equal(reduceBrowse(ui, { type: 'sort', value: 'nonsense' }).query.sort, '')
})

test('starter filters are typed patches over the active query', () => {
  let ui = reduceBrowse(initialBrowse(), { type: 'search', values: { q: 'math', subject: 'MATH' } })
  ui = reduceBrowse(ui, { type: 'patch', values: STARTERS.evening })
  assert.deepEqual([ui.query.q, ui.query.subject, ui.query.timeFrom, ui.query.timeTo], ['math', 'MATH', '17:00', '23:59'])
  ui = reduceBrowse(ui, { type: 'patch', values: STARTERS.online })
  assert.deepEqual(ui.query.delivery, ['online'])
})

test('comparison holds at most three courses, and removing, clearing and release changes are explicit', () => {
  const entry = (id) => ({ courseId: id, code: id, releaseKey: 'r1' })
  let ui = initialBrowse()
  for (const id of ['A', 'B', 'C']) ui = reduceBrowse(ui, { type: 'compareToggle', entry: entry(id) })
  assert.equal(ui.compare.length, 3)
  ui = reduceBrowse(ui, { type: 'compareToggle', entry: entry('D') })
  assert.deepEqual([ui.compare.length, ui.notice.id], [3, 'compare.full'])
  ui = reduceBrowse(ui, { type: 'compareToggle', entry: entry('B') })
  assert.deepEqual([ui.compare.map((item) => item.courseId), ui.notice.id], [['A', 'C'], 'compare.removed'])
  ui = reduceBrowse({ ...ui, courseId: 'A', pages: [{ cursor: 'c1.x', page: 2 }] }, { type: 'released', key: 'r2' })
  assert.deepEqual([ui.compare, ui.courseId, ui.pages, ui.seen, ui.notice], [[], '', [], 'r2', { id: 'compare.released', count: 2 }])
})

test('the page address holds only the query, page and course, and what it restores is cleaned', () => {
  const { query } = cleanQuery({ q: 'calc', subject: 'MATH', days: ['Tu', 'Th'], timeFrom: '12:00', timeTo: '17:00', timeMatch: 'overlap', instructor: 'i.1', instructorName: 'Jordan Ellis', sort: 'title' })
  const ui = { ...initialBrowse(), query, courseId: 'MATH0220', pages: [{ cursor: 'c1.abc_-9', page: 3 }] }
  const text = toSearchParams(ui).toString()
  assert.deepEqual(Object.fromEntries(new URLSearchParams(text)), { q: 'calc', subject: 'MATH', instructor: 'i.1', instructorName: 'Jordan Ellis', days: 'Tu,Th', timeFrom: '12:00', timeTo: '17:00', sort: 'title', timeMatch: 'overlap', course: 'MATH0220', cursor: 'c1.abc_-9', page: '3' })
  const back = browseFromParams(text)
  assert.deepEqual([back.query, back.courseId, back.pages], [query, 'MATH0220', [{ cursor: 'c1.abc_-9', page: 3 }]])
  // Nothing about a person, a role or a context can be written to or read from an address.
  assert.ok(![...toSearchParams({ ...ui, learner: 'S-1', role: 'student' }).keys()].some((key) => ['learner', 'role', 'actor', 'audit', 'context'].includes(key)))
  const hostile = fromSearchParams('?q=%3Cscript%3E&subject=%3Cb%3E&course=../x&cursor=evil&days=Xx&delivery=teleport&learner=S-1&timeFrom=99:99&page=-4')
  assert.deepEqual([hostile.query.q, hostile.query.subject, hostile.courseId, hostile.cursor, hostile.query.days, hostile.query.delivery, hostile.query.timeFrom, hostile.page], ['', '', '', '', [], [], '', 1])
  assert.ok(hostile.dropped.includes('q') && hostile.dropped.includes('subject') && hostile.dropped.length >= 5)
})
