import assert from 'node:assert/strict'
import test from 'node:test'
import { PROVOST_AREAS, PROVOST_MESSAGES, connectedForecastFigure, provostHomeModel, renderProvostHome } from './provost-home.js'
import { toHtml } from '@highered/shared-ui'

const state = (language = 'en') => ({ preferences: { language, locale: language === 'es' ? 'es-US' : 'en-US' } })

test('nine strategic areas; only predictive and scenario are connected', () => {
  const model = provostHomeModel({ forecast: 1200 })
  assert.equal(model.length, 9)
  assert.deepEqual(model.filter((a) => a.connected).map((a) => a.id), ['predictive', 'scenario'])
  assert.equal(PROVOST_AREAS.length, 9)
})

test('a figure not supplied is not loaded, never zero', () => {
  const out = toHtml(renderProvostHome(state(), { forecast: null }))
  assert.match(out, /not loaded/)
  assert.doesNotMatch(out, /Expected fall enrollment: 0/)
  assert.equal(connectedForecastFigure({ rows: [] }), null)
  assert.equal(connectedForecastFigure({ rows: [{ cells: [{ id: 'enrollment', value: null }] }] }), null)
})

test('the home has the principle, the not-connected areas and no registrar transaction', () => {
  const out = toHtml(renderProvostHome(state(), { forecast: 1234 }))
  assert.match(out, /Provost governs the academic model/)
  assert.equal((out.match(/Not connected/g) || []).length, 7)
  assert.match(out, /1,234/)
  assert.doesNotMatch(out, /data-action|<form/)
})

test('Spanish carries the same keys and renders', () => {
  assert.deepEqual(Object.keys(PROVOST_MESSAGES['es-US']).sort(), Object.keys(PROVOST_MESSAGES['en-US']).sort())
  assert.match(toHtml(renderProvostHome(state('es'), { forecast: 1234 })), /Espacio de trabajo del Provost/)
})
