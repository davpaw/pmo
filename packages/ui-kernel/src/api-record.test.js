import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { renderApiRecord } from './index.js'

// Step 7.10.56: server records render as readable facts and tables, on the response shapes the demo server returns.

const EN = { language: 'en-US', locale: 'en-US', timeZone: 'UTC' }
const ES = { language: 'es-US', locale: 'es-US', timeZone: 'UTC' }
const SCHEDULE = {
  found: true, studentId: 'S1000001', credits: 15, term: 2026, asOf: '2026-10-18',
  meetings: [
    { enrollmentId: 'EN-001371', credits: 3, id: '2026-fall-ENGCMP0203-01', courseId: 'ENGCMP0203', days: 'MWF', start: '09:00', end: '09:50', online: false },
    { enrollmentId: 'EN-001372', credits: 4, id: '2026-fall-CHEM0201-02', courseId: 'CHEM0201', days: 'TR', start: '13:00', end: '14:15', online: true },
  ],
}
const FORECAST = { title: 'Enrollment dashboard', asOf: '2026-10-18', stale: false, rows: [{ term: '2022-fall', metrics: { Headcount: 12340 }, basis: { headcount: 'modeled' } }, { term: '2023-fall', metrics: { Headcount: 340 }, basis: { headcount: 'modeled' } }] }
const render = (value, preferences = EN) => toHtml(renderApiRecord(value, 0, preferences))

test('a record is a labelled facts grid, with labels read as words and no raw key names', () => {
  const out = render(SCHEDULE)
  assert.match(out, /<dl class="api-facts">/)
  for (const label of ['Found', 'Student ID', 'Credits', 'Term', 'As of']) assert.match(out, new RegExp(`<dt>${label}</dt>`), label)
  assert.doesNotMatch(out, /studentId|enrollmentId|asOf/, 'camel-cased keys are not shown')
  assert.doesNotMatch(out, /<dl>/, 'the bare list is gone')
})

test('a list of records is a table with column headers, and a nested record is a titled section', () => {
  const out = render(SCHEDULE)
  assert.match(out, /<table class="data api-table">/)
  for (const header of ['Enrollment ID', 'Credits', 'ID', 'Course ID', 'Days', 'Start', 'End', 'Online']) assert.match(out, new RegExp(`<th scope="col">${header}</th>`), header)
  assert.equal((out.match(/<tr>/g) || []).length, 3, 'one header row and two data rows')
  const forecast = render(FORECAST)
  assert.match(render({ summary: { open: 3 }, name: 'x' }), /<h3>Summary<\/h3>/, 'a nested record is a titled section')
  assert.match(forecast, /<dt>Headcount<\/dt><dd><span class="api-number">12,340<\/span>/, 'a record inside a table cell is a compact facts list')
  assert.match(forecast, /<th scope="col">Term<\/th>/)
  assert.match(forecast, /Headcount/)
})

test('booleans, numbers, dates and identifiers are formatted for the person, in English and Spanish', () => {
  const en = render(SCHEDULE)
  assert.match(en, /<span>Yes<\/span>/); assert.match(en, /<span>No<\/span>/)
  assert.match(en, /<span class="api-number">15<\/span>/)
  assert.match(en, /<span>2026<\/span>/, 'a year or a term is a name, not a quantity: no digit grouping')
  assert.match(en, /Oct 18, 2026/)
  assert.match(en, /<code class="api-id">S1000001<\/code>/)
  assert.match(render(FORECAST), /12,340/, 'a quantity is grouped')
  const es = render(SCHEDULE, ES)
  assert.match(es, /<span>Sí<\/span>/)
  assert.match(es, /18 oct 2026|18 de oct\. de 2026|oct 18, 2026/i)
  assert.match(es, /aria-label="Tabla de registros"/)
  assert.match(render(FORECAST, { ...ES, locale: 'de-DE' }), /12\.340/, 'the number locale follows the person, not the language')
})

test('every value and every key is escaped', () => {
  const out = render({ '<img src=x onerror=alert(1)>': '<script>alert(2)</script>', rows: [{ '<b>k</b>': '"><svg onload=alert(3)>' }], note: '<u>x</u>' })
  assert.doesNotMatch(out, /<img|<script|<svg|<b>|<u>/)
  assert.match(out, /&lt;script&gt;alert\(2\)&lt;\/script&gt;/)
  assert.match(out, /&lt;b&gt;k&lt;\/b&gt;/)
})

test('limits hold: ten columns, a hundred rows with a note, depth, empty values and empty lists', () => {
  const wide = [{ ...Object.fromEntries(Array.from({ length: 14 }, (_, i) => [`col${i}`, i])) }]
  assert.equal((render(wide).match(/<th scope="col">/g) || []).length, 10)
  const long = render(Array.from({ length: 101 }, (_, i) => ({ n: i })))
  assert.match(long, /Showing 100 of 101 items/)
  assert.equal((long.match(/<td>/g) || []).length, 100)
  assert.match(render({ a: { b: { c: { d: { e: { f: { g: { h: 1 } } } } } } } }), /Open the owning record for further detail/)
  assert.match(render({ missing: null, none: [], empty: {} }), /Not provided/)
  assert.match(render([]), /Nothing on file/)
  assert.match(render(null), /Not provided/)
})

test('a table scrolls inside its card and can be reached by keyboard', () => {
  assert.match(render(SCHEDULE), /<div class="api-table-wrap" role="group" aria-label="Table of records" tabindex="0">/)
})

test('a short list of short words reads as one line, and a long list stays a list with its note', () => {
  assert.match(render({ days: ['M', 'W', 'F'] }), /<span class="api-inline">M W F<\/span>/)
  assert.match(render({ rows: [{ days: ['Tu', 'Th'] }] }), /<span class="api-inline">Tu Th<\/span>/)
  assert.match(render({ tags: Array.from({ length: 13 }, (_, i) => `t${i}`) }), /<ul class="api-list">/)
  assert.match(render({ code: 'SOC0436' }), /<code class="api-id">SOC0436<\/code>/)
})
