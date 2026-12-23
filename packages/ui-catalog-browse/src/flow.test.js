import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { catalogBrowseBindings as bindings, createCatalogBrowseModule } from './module.js'
import { createFixtureSource } from './fixture.js'
import { browseOf, payloadOf, readsOf } from './model.js'

globalThis.CSS ??= { escape: (value) => String(value) }
// Step 8.83.4: the standalone page's behaviour end to end: choices, paging, the selected course, comparison and release changes.
const many = Array.from({ length: 45 }, (_, n) => ({ course_code: `BULK ${String(100 + n)}`, title: `Bulk course ${String(n).padStart(2, '0')}`, credits: '3', subject: 'BULK' }))
const rig = (options = {}) => {
  const source = createFixtureSource(options)
  const store = createHost({ modules: [createCatalogBrowseModule({ source })] })
  const click = (name, dataset = {}, extra = {}) => bindings.click[name](store, { dataset, closest: () => null, getAttribute: () => 'false', ownerDocument: { querySelector: () => null }, ...extra }, { focusAfter() {} })
  const results = () => payloadOf(readsOf(store.getState()).results)
  const detail = () => payloadOf(readsOf(store.getState()).detail)
  const html = () => renderAppHtml(store.getState(), store.meta)
  return { source, store, click, results, detail, html, ui: () => browseOf(store.getState()) }
}

test('the first course of the results is read automatically, and choosing another reads that one', () => {
  const { store, detail, click, ui } = rig()
  assert.equal(ui().courseId, 'MATH0220')
  assert.equal(detail().course.code, 'MATH 0220')
  click('cb-select', { id: 'SYNWR101' })
  assert.deepEqual([ui().courseId, detail().course.courseId, detail().classes.total], ['SYNWR101', 'SYNWR101', 2])
  assert.equal(store.browseAct({ type: 'select', courseId: '../x' }).ok, true)
  assert.match(ui().courseId, /^[A-Za-z0-9]+$/, 'an invalid id is never kept; the page falls back to a course it lists')
})

test('a search that excludes the picked course moves the detail to a course the page has, so the two never contradict each other', () => {
  const { store, detail, results, ui } = rig()
  store.browseAct({ type: 'select', courseId: 'SYNCE204' })
  store.browseAct({ type: 'search', values: { q: 'calculus' } })
  assert.deepEqual(results().results.map((row) => row.code), ['MATH 0220', 'MATH 0230'])
  assert.deepEqual([ui().courseId, detail().course.code], ['MATH0220', 'MATH 0220'])
  store.browseAct({ type: 'search', values: { q: 'zzzzzz' } })
  assert.equal(ui().courseId, '')
  assert.equal(results().page.total, 0)
  assert.doesNotMatch(renderAppHtml(store.getState(), store.meta), /data-cb-detail/)
})

test('paging is by release-bound cursors: next, previous, first, and a changed catalog is a stale page with a way back', () => {
  const { store, source, results, ui, html, click } = rig({ extraCourses: many })
  assert.deepEqual([results().page.total, results().results.length, results().page.hasMore], [53, 20, true])
  click('cb-next', { cursor: results().page.nextCursor })
  assert.deepEqual([ui().pages.length, results().page.offset, results().results.length], [1, 20, 20])
  assert.match(html(), /data-cb-page="2"/)
  assert.match(html(), /Showing 21 to 40 of 53/)
  click('cb-next', { cursor: results().page.nextCursor })
  assert.deepEqual([results().page.offset, results().results.length, results().page.hasMore], [40, 13, false])
  click('cb-previous')
  assert.equal(results().page.offset, 20)
  click('cb-previous')
  assert.deepEqual([results().page.offset, ui().pages.length], [0, 0])
  // Totals and order are stable: the same query on the same release gives the same first page.
  const first = results().results.map((row) => row.courseId)
  click('cb-next', { cursor: results().page.nextCursor })
  click('cb-first')
  assert.deepEqual(results().results.map((row) => row.courseId), first)
  // Another publication: the page held belongs to the old release, so the person is returned to the first page of the new one.
  click('cb-next', { cursor: results().page.nextCursor })
  source.republish()
  store.browseAct({ type: 'retry' })
  assert.deepEqual([ui().pages, results().page.offset, results().page.total], [[], 0, 53])
  assert.match(ui().seen, /b{64}$/)
})

test('a new search or filter returns to the first page and keeps the sort', () => {
  const { store, results, ui, click } = rig({ extraCourses: many })
  store.browseAct({ type: 'sort', value: 'title' })
  click('cb-next', { cursor: results().page.nextCursor })
  store.browseAct({ type: 'search', values: { subject: 'BULK', sort: undefined } })
  assert.deepEqual([ui().pages, ui().query.sort, results().page.offset, results().page.total], [[], 'title', 0, 45])
  assert.equal(results().results[0].title, 'Bulk course 00')
})

test('comparison: at most three, removable, kept while paging, and emptied when the catalog release changes', () => {
  const { store, source, click, html, ui } = rig()
  const add = (id) => { click('cb-select', { id }); return click('cb-compare', { id }) }
  for (const id of ['MATH0220', 'MATH0230', 'SYNCE161']) add(id)
  assert.deepEqual(ui().compare.map((item) => item.courseId), ['MATH0220', 'MATH0230', 'SYNCE161'])
  assert.deepEqual(ui().compare[0].classes.instructors, ['Jordan Ellis'])
  add('SYNCE204')
  assert.equal(ui().compare.length, 3)
  assert.match(html(), /Compare up to three courses\. Remove one first\./)
  click('cb-select', { id: 'MATH0230' }); click('cb-compare', { id: 'MATH0230' })
  assert.deepEqual(ui().compare.map((item) => item.courseId), ['MATH0220', 'SYNCE161'])
  store.navigate('compare')
  const out = html()
  assert.match(out, /data-cb-compare-count="2" data-cb-compare-limit="3"/)
  assert.match(out, /MATH 0220<\/bdi> · Analytic geometry and calculus I/)
  assert.match(out, /Schedules<\/dt><dd>Scheduled/)
  assert.match(out, /Jordan Ellis/)
  assert.match(out, /Catalog release<\/dt><dd>fixture-catalog-2026-2027/)
  assert.equal((out.match(/<h1[\s>]/g) || []).length, 1)
  click('cb-open', { id: 'SYNCE161' })
  assert.deepEqual([store.getState().route, ui().courseId], ['browse', 'SYNCE161'])
  // A different release: the comparison, the picked course and the page belong to the old one.
  source.republish()
  store.browseAct({ type: 'retry' })
  assert.deepEqual([ui().compare, ui().notice], [[], { id: 'compare.released', count: 2 }])
  assert.match(html(), /2 courses were removed from the comparison because the catalog release changed\./)
  click('cb-compare-clear')
})

test('another role or person starts from nothing: no page, picked course or comparison carries over', () => {
  const { store, click, ui } = rig({ extraCourses: many })
  store.browseAct({ type: 'search', values: { q: 'calculus' } })
  click('cb-select', { id: 'MATH0230' }); click('cb-compare', { id: 'MATH0230' })
  assert.equal(ui().compare.length, 1)
  store.browseAct({ type: 'search', values: { q: 'bulk' } })
  assert.equal(store.setRole('student').ok, true)
  assert.deepEqual([ui().compare, ui().query.q, ui().pages], [[], '', []])
})

test('removing a chip, a starter and clearing all change the same query the form shows', () => {
  const { store, click, results, html, ui } = rig()
  click('cb-starter', { id: 'online' })
  assert.deepEqual([ui().query.delivery, results().results.map((row) => row.code)], [['online'], ['SYN HS 150', 'SYN SEC 100', 'SYN WR 101']])
  assert.match(html(), /<input type="checkbox" name="delivery" value="online" checked>/)
  click('cb-starter', { id: 'evening' })
  assert.deepEqual([ui().query.timeFrom, ui().query.timeTo], ['17:00', '23:59'])
  click('cb-remove', { field: 'time' })
  assert.deepEqual([ui().query.timeFrom, ui().query.delivery], ['', ['online']])
  click('cb-facet', { id: 'subject:WR' })
  assert.equal(ui().query.subject, 'WR')
  click('cb-clear')
  assert.equal(results().page.total, 8)
  assert.equal(store.getState().catalogBrowseFixture, true)
})

test('the instructor chosen is the stable id; the same name with another id is another instructor', () => {
  const { store, results, ui } = rig()
  store.browseAct({ type: 'search', values: { instructor: 'i.I-100', instructorName: 'Jordan Ellis' } })
  assert.deepEqual(results().results.map((row) => row.code), ['MATH 0220', 'SYN WR 101'])
  store.browseAct({ type: 'search', values: { instructor: 'i.I-101', instructorName: 'Jordan Ellis' } })
  assert.deepEqual(results().results.map((row) => row.code), ['SYN WR 101'])
  assert.equal(ui().query.instructorName, 'Jordan Ellis')
  assert.deepEqual(results().results[0].classes.shown.map((section) => section.instructor.id), ['i.I-101'])
})
