import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { suiteModules } from './suite.js'
import { POPULATION_VIEW_ID, populationHostView } from './population.js'

const suite = () => createHost({ modules: suiteModules, hostViews: [populationHostView] })

test('institution-admin can open the synthetic population host view', () => {
  const store = suite()
  assert.equal(store.openHostView(POPULATION_VIEW_ID).ok, true)
  const out = renderAppHtml(store.getState(), store.meta)
  assert.match(out, /Population tool/)
})

test('population host view target state is available', () => {
  const store = suite()
  assert.equal(store.openHostView(POPULATION_VIEW_ID).ok, true)
  const state = store.getState()
  assert.equal(state.population.manifest.targets.students, 30000)
  assert.equal(state.population.manifest.rows.length, 38000)
  assert.match(renderAppHtml(state, store.meta), /30,000/)
})
