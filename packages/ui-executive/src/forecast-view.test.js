import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { forecastModel, renderForecast } from './forecast-view.js'

// Step 7.10.57: the executive forecast is a designed view whose figures are the server's, only formatted.

const BODY = { data: { title: 'Enrollment dashboard', asOf: '2026-10-18', stale: false,
  columns: [{ id: 'headcount', label: 'Headcount', kind: 'metric' }, { id: 'term', label: 'Term', kind: 'dimension' }],
  rows: [
    { dims: { term: '2024-fall' }, values: { headcount: 1368 }, basis: { headcount: 'observed' }, suppressed: {} },
    { dims: { term: '2025-fall' }, values: { headcount: 1380 }, basis: { headcount: 'observed' }, suppressed: {} },
    { dims: { term: '2026-fall' }, values: { headcount: 1449 }, basis: { headcount: 'modeled' }, suppressed: {} },
  ] } }
const EN = { preferences: { language: 'en-US', locale: 'en-US' } }
const ES = { preferences: { language: 'es-US', locale: 'es-US' } }
const WORDS = { basis_observed: 'Observed', basis_modeled: 'Modeled', basis_unknown: 'Basis not stated', asOf: 'As of', stale: 'These figures are out of date.', change: 'Change from', trend: 'Trend', trendLabel: 'Trend of {metric}: from {from} to {to}', tableLabel: 'Enrollment by term', term: 'Term', basis: 'Basis', empty_forecast: 'The server returned no terms.', hidden: 'Hidden' }
const render = (body, state = EN, words = WORDS) => toHtml(renderForecast(body, state, words))

test('the model carries the server\'s numbers unchanged, per term and metric', () => {
  const model = forecastModel(BODY)
  assert.deepEqual(model.rows.map((row) => [row.term, row.cells[0].value, row.cells[0].basis]), [['2024-fall', 1368, 'observed'], ['2025-fall', 1380, 'observed'], ['2026-fall', 1449, 'modeled']])
  assert.deepEqual(model.columns.map((column) => column.id), ['headcount'], 'only metric columns')
})

test('the headline is the latest term with its change from the term before, and every figure on the page is one the server sent', () => {
  const out = render(BODY)
  assert.match(out, /<dd>1,449<\/dd>/); assert.match(out, /Headcount · 2026-fall/)
  assert.match(out, /Change from 2025-fall/); assert.match(out, /\+69/); assert.match(out, /\+5%/)
  assert.match(out, /<svg [^>]*role="img" aria-label="Trend of Headcount: from 1,368 to 1,449"/)
  for (const number of [...out.matchAll(/>\s*([\d,]{3,})\s*</g)].map((match) => Number(match[1].replace(/,/g, '')))) assert.ok([1368, 1380, 1449].includes(number), `${number} is not a server figure`)
  assert.equal((out.match(/<th scope="row">/g) || []).length, 3)
  assert.match(out, /Modeled/); assert.match(out, /Observed/)
})

test('a suppressed or missing figure stays hidden, is never estimated, and does not become the headline', () => {
  const body = structuredClone(BODY)
  body.data.rows[2].suppressed = { headcount: true }
  const out = render(body)
  assert.match(out, /Hidden/); assert.doesNotMatch(out, /1,449/)
  assert.match(out, /Headcount · 2025-fall/, 'the headline falls back to the latest figure the server did show')
  body.data.rows[1].values.headcount = null
  assert.match(render(body), /Headcount · 2024-fall/)
  assert.doesNotMatch(render({ data: { columns: [{ id: 'headcount', kind: 'metric' }], rows: [{ dims: { term: 'F26' }, values: { headcount: 2 }, suppressed: { headcount: true } }] } }), /data-forecast-headline/)
})

test('it reads in Spanish with the person\'s number format, and a stale or empty answer says so', () => {
  const es = { ...WORDS, basis_modeled: 'Modelado', basis_observed: 'Observado', change: 'Cambio desde', hidden: 'Oculto', trendLabel: 'Tendencia de {metric}: de {from} a {to}' }
  const out = render(BODY, { preferences: { language: 'es-US', locale: 'de-DE' } }, es)
  assert.match(out, /1\.449/); assert.match(out, /Modelado/); assert.match(out, /Cambio desde 2025-fall/); assert.match(out, /18\.10\.2026/)
  assert.match(render({ data: { ...BODY.data, stale: true } }), /out of date/)
  assert.match(render({ data: { columns: [], rows: [] } }), /The server returned no terms/)
})

test('every value from the server is escaped', () => {
  const body = structuredClone(BODY)
  body.data.title = '<img src=x onerror=alert(1)>'
  body.data.rows[0].dims.term = '<script>alert(2)</script>'
  body.data.columns[0].label = '"><svg onload=alert(3)>'
  const out = render(body)
  assert.doesNotMatch(out, /<img|<script|<svg onload/)
  assert.match(out, /&lt;script&gt;/)
})

test('terms are shown in calendar order whatever order the server lists them in, and other naming keeps the server\'s order', () => {
  const body = { data: { columns: [{ id: 'headcount', label: 'Headcount', kind: 'metric' }], rows: ['2026-spring', '2025-fall', '2026-fall', '2025-spring'].map((term, index) => ({ dims: { term }, values: { headcount: 100 + index }, basis: { headcount: 'modeled' } })) } }
  assert.deepEqual(forecastModel(body).rows.map((row) => row.term), ['2025-spring', '2025-fall', '2026-spring', '2026-fall'])
  const out = render(body)
  assert.match(out, /Headcount · 2026-fall/); assert.match(out, /Change from 2026-spring/)
  const odd = { data: { columns: body.data.columns, rows: ['Q3', 'Q1', 'Q2'].map((term, index) => ({ dims: { term }, values: { headcount: index }, basis: {} })) } }
  assert.deepEqual(forecastModel(odd).rows.map((row) => row.term), ['Q3', 'Q1', 'Q2'])
})

test('the figure group states its basis and as-of time from the server\'s fields (8.16.2)', () => {
  const out = render(BODY)
  assert.match(out, /data-forecast-basis[^>]*>Basis: Modeled · As of Oct 18, 2026/)
  assert.match(toHtml(renderForecast({ data: { ...BODY.data, asOf: undefined } }, EN, WORDS)), /^(?:(?!data-forecast-basis)[\s\S])*$/, 'no as-of from the server means no invented line')
})
