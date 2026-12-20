import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { CAPACITY_RESOURCE, capacityOf, renderCapacity } from './capacity-view.js'
import { CAPACITY_MESSAGES } from './capacity-copy.js'
import { renderCommandCenter } from './command-center-view.js'

// Step 8.23.19: the capacity table draws only what the read returned, says which inputs were not available, and never shows zero for them.
const ROWS = [
  { courseId: 'BIO301', sections: 2, seats: 80, enrolled: 2, available: 78, forecastDemand: 99, forecastLow: 90, forecastHigh: 110, gap: -19, graduatingNeed: 19 },
  { courseId: 'CS310', sections: 1, seats: 90, enrolled: 0, available: 90, forecastDemand: 84, forecastLow: 80, forecastHigh: 90, gap: 6, graduatingNeed: 0 },
]
const read = (over = {}) => ({ term: 'F26', inputs: { seats: 'available', forecast: 'available', graduating: 'available' }, forecast: { model: { id: 'demand', version: '3' }, dataAsOf: '2026-10-01' }, forecastErrors: [], total: 2, truncated: false, rows: ROWS, ...over })
const state = (data, language = 'en-US') => ({ role: 'registrar', remote: true, preferences: { language, locale: language, timeZone: 'America/New_York' }, resources: data ? { [CAPACITY_RESOURCE.id]: { status: 'loaded', data } } : {} })
const page = (s) => toHtml(renderCapacity(s))

test('a read with a forecast shows seats, labelled forecast demand, shortage and surplus, and a shortage opens the Scenario gate', () => {
  const out = page(state(read()))
  assert.match(out, /data-capacity-forecast>Forecast by demand 3, with data as of October 1, 2026\./)
  assert.match(out, /data-course="BIO301"[^]*Shortage of 19[^]*data-need>19</); assert.match(out, /data-course="CS310"[^]*Surplus of 6/)
  assert.match(out, /data-course="BIO301"[^]*data-route="scenario-gate"/); assert.doesNotMatch(out.slice(out.indexOf('data-course="CS310"')), /data-route="scenario-gate"/)
  assert.doesNotMatch(out, /data-capacity-need="none"|undefined|\[object Object\]/)
})

test('inputs that were not available are said so and their cells are Not provided, never zero', () => {
  const out = page(state(read({ inputs: { seats: 'available', forecast: 'not_available', graduating: 'not_available' }, forecast: null, rows: ROWS.map((row) => ({ ...row, forecastDemand: null, gap: null, graduatingNeed: null })) })))
  assert.match(out, /data-capacity-forecast="none"[^]*No approved demand forecast/); assert.match(out, /data-capacity-need="none"/)
  assert.match(out, /data-course="BIO301"[^]*data-demand>Not provided[^]*data-need>Not provided/)
  assert.doesNotMatch(out, /Shortage of|Surplus of|data-route="scenario-gate"/)
  assert.match(page(state(read({ inputs: { seats: 'available', forecast: 'refused', graduating: 'available' }, forecast: null, forecastErrors: ['forecast uses prohibited feature sources: race'] }))), /data-capacity-forecast="refused"[^]*was refused \(forecast uses prohibited feature sources: race\)/)
})

test('an unread capacity, no published seats, and a bounded list each say so', () => {
  assert.match(page(state(null)), /data-capacity-state="not-loaded"[^]*has not been read/)
  assert.equal(capacityOf(state(null)), null)
  assert.match(page(state(read({ inputs: { seats: 'not_available', forecast: 'not_available', graduating: 'not_available' }, rows: [], total: 0 }))), /data-capacity-state="no-seats"/)
  assert.match(page(state(read({ truncated: true, total: 40 }))), /2 of 40 courses are shown/)
})

test('it is part of the command center, and Spanish shows it in Spanish with the same catalog keys', () => {
  assert.match(toHtml(renderCommandCenter(state(read()))), /data-command-capacity/)
  const out = page(state(read(), 'es-US'))
  assert.match(out, /Capacidad de los cursos obligatorios/); assert.match(out, /Faltan 19/); assert.match(out, /Sobran 6/); assert.match(out, /Pronóstico de demand 3/)
  assert.deepEqual(Object.keys(CAPACITY_MESSAGES['es-US']).sort(), Object.keys(CAPACITY_MESSAGES['en-US']).sort())
})
