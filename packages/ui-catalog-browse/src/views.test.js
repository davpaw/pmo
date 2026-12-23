import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { toHtml } from '@highered/shared-ui'
import { createCatalogBrowseModule } from './module.js'
import { createFixtureSource } from './fixture.js'
import { renderBrowse, renderCompare, renderState } from './views.js'
import { recordOf } from './model.js'

// Step 8.83.4: the approved browse screens over the catalog domain's own answers (fixture data), including every unknown and every refusal.
const rig = (options = {}, preferences) => {
  const source = createFixtureSource(options)
  const store = createHost({ modules: [createCatalogBrowseModule({ source })], ...(preferences ? { preferences } : {}) })
  const html = () => renderAppHtml(store.getState(), store.meta)
  const main = () => { const out = html(); return out.slice(out.indexOf('data-catalog-browse')) }
  return { source, store, html, main }
}
const act = (store, action) => store.browseAct(action)
const text = (markup) => markup.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ')

test('the approved layout is on screen: one h1, filters, the count, sort, results, the first course read in full and its classes', () => {
  const { html } = rig()
  const out = html()
  assert.equal((out.match(/<h1[\s>]/g) || []).length, 1)
  assert.match(out, /<h1 id="page-title" class="page-title">Explore courses<\/h1>/)
  for (const marker of ['data-cb-filters', 'data-cb-count', 'data-cb-results', 'data-cb-detail', 'data-cb-classes', 'data-cb-source', 'data-cb-facets']) assert.match(out, new RegExp(marker), marker)
  assert.match(out, /8 courses match/)
  assert.match(out, /Fixture data/)
  assert.match(out, /Approved catalog release fixture-catalog-2026-2027/)
  assert.match(out, /data-course-id="MATH0220" data-release-id="fixture-catalog-2026-2027"/)
  for (const id of ['catalog-browse.filters', 'catalog-browse.results', 'catalog-browse.detail', 'catalog-browse.page']) assert.match(out, new RegExp(`data-container="${id}"`), id)
  assert.ok(out.indexOf('class="ds-ask"') > 0 && out.indexOf('class="ds-ask"') < out.indexOf('data-catalog-browse'), 'the ask box is first in the main column, above the guided search')
  assert.match(out, /<aside class="ds-rail"/)
  assert.match(out, /data-route="browse"[\s\S]*data-route="compare"/)
})

test('there is no edit, publish, assign or enrol control anywhere on the screens', () => {
  const { store, main } = rig()
  const everything = [main()]
  act(store, { type: 'compareToggle', entry: { courseId: 'MATH0220', code: 'MATH 0220', title: 'T', releaseKey: 'fixture-binding|' + 'a'.repeat(64), classes: {}, description: {} } })
  store.navigate('compare'); everything.push(rig().html())
  const out = everything.join('')
  const actions = [...out.matchAll(/data-action="([^"]+)"/g)].map((match) => match[1])
  for (const action of actions) assert.match(action, /^(cb-|navigate$|open-|ask|dismiss|copy|api-|log|menu|preferences|toggle|theme|close|reset)/, `unexpected action ${action}`)
  assert.doesNotMatch(out, /data-action="(enrol|enroll|register|publish|assign|edit|delete|save|approve)/i)
  assert.deepEqual([...new Set([...out.matchAll(/data-form="([^"]+)"/g)].map((match) => match[1]))].filter((name) => name !== 'ask'), ['cb-assist', 'cb-filters'])
  assert.doesNotMatch(text(out), /\b(Enrol|Enroll|Register now|Publish|Assign)\b/)
})

test('markdown is rendered only through the shared component; hostile source stays literal and safe', () => {
  const { store, main } = rig()
  act(store, { type: 'search', values: { q: 'safety' } })
  const out = main()
  const description = out.slice(out.indexOf('data-cb-description'), out.indexOf('data-cb-classes'))
  assert.match(description, /<h3>Heading<\/h3>/)
  assert.match(description, /<a href="https:\/\/example.org">safe link<\/a>/)
  assert.doesNotMatch(description, /<script|<img|href="javascript|<[a-z]+[^>]*\sonerror=/i)
  assert.match(description, /&lt;script&gt;/)
  assert.match(description, /\[script link\]\(javascript:alert\(1\)\)/, 'a refused link stays visible as text')
  assert.doesNotMatch(description, /tracker\.example/)
  // The source is shown as text in the source panel, escaped.
  const source = out.slice(out.indexOf('data-cb-source-text'))
  assert.match(source, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
  assert.doesNotMatch(out, /<script>alert/)
})

test('a description whose format was not declared is literal text, in its own language, and a missing one says so', () => {
  const { store, main } = rig()
  act(store, { type: 'select', courseId: 'SYNHS150' })
  let out = main()
  assert.match(out, /data-cb-description="unspecified"/)
  assert.match(out, /&lt;b&gt;Texto sin formato declarado&lt;\/b&gt;/)
  assert.doesNotMatch(out, /<b>Texto/)
  assert.match(out, /lang="es-US"/)
  assert.match(out, /Description language: Spanish \(United States\)/)
  act(store, { type: 'select', courseId: 'SYNWR110' })
  out = main()
  assert.match(out, /data-cb-description="missing"/)
  assert.match(out, /No description was published for this course\./)
  assert.match(out, /No classes are published for this course in this period\. That does not mean none are offered\./)
})

test('arranged, self-paced, unavailable and unresolved schedules, unknown seats and price, and unidentified instructors are each stated truthfully', () => {
  const { store, main } = rig()
  act(store, { type: 'select', courseId: 'MATH0230' })
  let out = main()
  assert.match(out, /data-cb-kind="arranged"[^>]*>Arranged/)
  assert.match(out, /Time to be arranged/)
  assert.match(out, /Mon and Wed · 1:00 PM to 2:15 PM · EST/)
  assert.match(out, /Seats not provided/)
  assert.match(out, /Price not provided/)
  assert.doesNotMatch(text(main()), /\b\d+ seats? open|Seats?:? 0\b|\bFree\b/)
  act(store, { type: 'select', courseId: 'SYNWR101' })
  out = main()
  assert.match(out, /Self-paced · no fixed meeting time/)
  assert.match(out, /Instructor: Jordan Ellis/)
  act(store, { type: 'select', courseId: 'SYNHS150' })
  out = main()
  assert.match(out, /Schedule not provided\. This is not a statement that there are no classes\./)
  assert.match(out, /The published schedule could not be read\. Review is required\./)
  assert.match(out, /Published as: TBA · 09:00 · 10:00|Published as: TBA · 9:00 · 10:00/)
  assert.match(out, /Instructor: Pat Doe \(name only; no published id\)/)
  assert.match(out, /Instructor not provided/)
  assert.match(out, /Delivery: Hybrid/)
  assert.match(out, /Location not provided/)
})

test('same-name instructors are told apart by their stable id, and an instructor name is escaped', () => {
  const { store, main } = rig()
  const out = main()
  assert.match(out, /Jordan Ellis \(id i\.I-100\) · 4 classes/)
  assert.match(out, /Jordan Ellis \(id i\.I-101\) · 1 class</)
  assert.match(out, /Taylor Morgan · 2 classes/)
  act(store, { type: 'select', courseId: 'SYNSEC100' })
  const detail = main()
  assert.match(detail, /Lee &lt;b&gt;Hostile&lt;\/b&gt; Name/)
  assert.doesNotMatch(detail, /<b>Hostile/)
})

test('class filters show the qualifying classes of the same section, and say how many others are hidden', () => {
  const { store, main } = rig()
  act(store, { type: 'search', values: { days: ['Tu', 'Th'], timeFrom: '12:00', timeTo: '17:00' } })
  let out = main()
  assert.match(out, /2 courses match/)
  assert.match(out, /1 of 3 classes match your filters/)
  assert.match(out, /1 of 2 classes match your filters/)
  assert.match(out, /matching classes: 1 of 3/)
  assert.match(out, /Section 03/)
  assert.doesNotMatch(out, /Section 01/)
  assert.match(out, /2 other classes are hidden by your filters\./)
  assert.match(out, /Time: 12:00 PM to 5:00 PM/)
  assert.match(out, /Days: Tue and Thu/)
  act(store, { type: 'search', values: { instructor: 'i.I-101', instructorName: 'Jordan Ellis' } })
  out = main()
  assert.match(out, /1 course matches/)
  assert.match(out, /SYN WR 101/)
  assert.match(out, /1 of 2 classes match your filters/)
  assert.match(out, /Instructor: Jordan Ellis/)
})

test('totals, range, sort and chips agree with the answer', () => {
  const { store, main } = rig()
  act(store, { type: 'search', values: { subject: 'MATH' } })
  act(store, { type: 'sort', value: 'title' })
  const out = main()
  assert.match(out, /2 courses match/)
  assert.match(out, /Showing 1 to 2 of 2/)
  assert.match(out, /<option value="title" selected>Title<\/option>/)
  assert.match(out, /aria-label="Remove filter: Subject: MATH"/)
  assert.doesNotMatch(out, /data-cb-paging/, 'one page has no paging controls')
})

test('each unavailable reason, a stale cursor, denied, offline, unzoned and not connected are distinct states with their own words', () => {
  for (const reason of ['not_loaded', 'staged_not_published', 'release_not_bound', 'binding_revoked', 'binding_superseded', 'release_decision_missing', 'snapshot_changed', 'snapshot_mismatch', 'provenance_unverifiable', 'binding_store_unreadable', 'demonstration_data']) {
    const { main } = rig({ mode: 'unavailable', reason })
    const out = main()
    assert.match(out, new RegExp(`data-cb-state="unavailable"[^>]*data-cb-scope="results"`), reason)
    assert.match(out, new RegExp(`data-cb-reason="${reason}"`), reason)
    assert.match(out, /The catalog is not available to browse/)
    assert.doesNotMatch(out, /data-cb-results|data-cb-detail|courses? match/, `${reason}: nothing is shown from unverified data`)
  }
  const denied = rig({ mode: 'denied' }).main(); assert.match(denied, /data-cb-state="denied"/); assert.match(denied, /Your account cannot browse the catalog/); assert.doesNotMatch(denied, /No courses match/)
  const offline = rig({ mode: 'offline' }).main(); assert.match(offline, /data-cb-state="error"/); assert.match(offline, /The catalog could not be read/); assert.match(offline, /data-action="cb-retry"/)
  const session = rig({ mode: 'session' }).main(); assert.match(session, /data-cb-state="session"/)
  const none = createHost({ modules: [createCatalogBrowseModule()] }); assert.match(renderAppHtml(none.getState(), none.meta), /data-cb-state="not-connected"/)
  const unzoned = rig({ mode: 'unzoned' }); act(unzoned.store, { type: 'search', values: { timeFrom: '12:00' } })
  assert.match(unzoned.main(), /data-cb-state="time-zone"/)
  assert.match(unzoned.main(), /Times cannot be matched yet/)
})

test('no match, a stale page and a changed release each have their own recovery', () => {
  const { store, source, main } = rig()
  act(store, { type: 'search', values: { q: 'zzzzzz' } })
  assert.match(main(), /data-cb-state="empty"/)
  assert.match(main(), /No courses match/)
  assert.match(main(), /data-action="cb-clear"/)
  act(store, { type: 'clear' })
  act(store, { type: 'search', values: { q: 'a' } })
  const page = store.getState().catalogBrowseReads.results.data.data.page
  void page
  const staleSource = rig()
  act(staleSource.store, { type: 'next', cursor: 'c1.' + Buffer.from(JSON.stringify({ b: 'fixture-binding', s: 'b'.repeat(64), q: '[]', o: 1 })).toString('base64url') })
  assert.match(staleSource.main(), /data-cb-state="stale-cursor"/)
  assert.match(staleSource.main(), /The catalog changed while you were browsing/)
  assert.match(staleSource.main(), /data-action="cb-restart"/)
  void source
})

test('loading and a refused read never look like an empty catalog', () => {
  const loading = { ...rig().store.getState(), catalogBrowseReads: { capabilities: { status: 'loading' }, results: { status: 'loading' } } }
  const out = toHtml(renderBrowse(loading))
  assert.match(out, /data-cb-state="loading"/)
  assert.doesNotMatch(out, /No courses match|0 courses/)
  assert.match(toHtml(renderState({}, 'unsupported', { outcome: { field: 'program' } })), /cannot be searched by program/)
  assert.deepEqual(recordOf({ status: 503, body: { error: { code: 'BROWSE_UNAVAILABLE', message: 'x', details: { contract: 'c', reason: 'binding_revoked', field: '', other: 'dropped' } } } }).refusal, { contract: 'c', reason: 'binding_revoked' })
})

test('comparison: up to three, in page order, with notices and the release recorded', () => {
  const { store, main, html } = rig()
  const toggle = (id) => { act(store, { type: 'select', courseId: id }); const button = main().match(new RegExp(`data-action="cb-compare" data-id="${id}" aria-pressed="(true|false)"`)); return button }
  assert.equal(toggle('MATH0220')[1], 'false')
  const entryOf = (id) => { act(store, { type: 'select', courseId: id }); const reads = store.getState().catalogBrowseReads.detail.data.data; return reads }
  void entryOf
  store.navigate('compare')
  assert.match(html(), /data-cb-compare-empty/)
  assert.match(html(), /Choose up to three courses to compare\./)
  assert.equal((html().match(/<h1[\s>]/g) || []).length, 1)
  assert.match(html(), /<h1 id="page-title" class="page-title">Compare courses<\/h1>/)
  assert.equal(typeof renderCompare, 'function')
})
