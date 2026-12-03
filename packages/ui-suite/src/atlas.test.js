import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import atlasData from '../../../src/contracts/module-atlas.generated.json' with { type: 'json' }
import { ATLAS_CELL_STATES } from '../../../src/contracts/module-atlas.js'
import { suiteModules } from './suite.js'
import { ATLAS_VIEW_ID, atlasHostView, cellDrawer, filterAtlas, moduleDrawer } from './atlas.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const suite = () => createHost({ modules: suiteModules, clock, hostViews: [atlasHostView] })
const atlasOf = (store) => { assert.equal(store.openHostView(ATLAS_VIEW_ID).ok, true); return renderAppHtml(store.getState(), store.meta) }
const count = (text, pattern) => (text.match(pattern) || []).length
const DEMO = { mode: 'demo' }
const PLATFORM = { mode: 'platform' }

test('View as lists the atlas first, and choosing a role returns to its landing page with its grants', () => {
  const store = suite()
  const out = renderAppHtml(store.getState(), store.meta)
  const first = out.match(/<select id="role-select"[^>]*>\s*<option value="([^"]+)"[^>]*>([^<]+)</)
  assert.deepEqual([first[1], first[2]], ['view:atlas', 'All roles · Module atlas'])
  const grants = store.meta.grants.registrar
  atlasOf(store)
  assert.equal(store.setRole('registrar').ok, true)
  assert.equal(store.getState().hostView, null)
  assert.equal(store.getState().route, store.meta.roles.find((role) => role.id === 'registrar').landing)
  assert.deepEqual(store.meta.grants.registrar, grants)
})

test('the matrix shows every module and role, grouped by family, with one button per non-empty cell', () => {
  const out = atlasOf(suite())
  for (const module of atlasData.modules) assert.ok(out.includes(`data-ref="${module.id}"`), module.id)
  for (const role of atlasData.roles) assert.ok(out.includes(`<span class="atlas-vert">${role.label}</span>`), role.id)
  for (const family of atlasData.roleFamilies) assert.ok(out.includes(`scope="colgroup"`) && out.includes(`>${family.label}</th>`), family.id)
  assert.equal(count(out, /data-topic="atlas-cell"/g), atlasData.cells.length)
  assert.equal(count(out, /class="atlas-api atlas-api--/g), atlasData.roles.length, 'one platform API marker per role')
  assert.ok(!/undefined|\[object Object\]|NaN/.test(out))
})

test('each cell is a labelled button with a glyph and a text label for its state', () => {
  const out = atlasOf(suite())
  const labels = new Set(ATLAS_CELL_STATES.map((state) => state.label))
  const cells = [...out.matchAll(/<button type="button" class="atlas-cell"[^>]*aria-label="([^"]+)"[^>]*>/g)]
  assert.equal(cells.length, atlasData.cells.length)
  for (const [, label] of cells) assert.ok(labels.has(label.split(': ').at(-1)), label)
  for (const state of ATLAS_CELL_STATES) assert.ok(out.includes(`atlas-glyph--${state.id}`) || !Object.values(atlasData.plan.states).includes(state.id), state.id)
})

test('the cell panel links each pilot screen and lists demo routes, scope, design intent and steps', () => {
  const store = suite()
  assert.equal(cellDrawer(store.getState(), { ref: 'dorms|housing-coordinator' }, DEMO).title, 'Dorm Management · Housing coordinator')
  const html = renderAppHtml({ ...store.getState(), hostView: 'atlas', drawer: { topic: 'atlas-cell', ref: 'dorms|housing-coordinator' } }, store.meta)
  assert.match(html, /<a href="#\/housing-coordinator\/housing">Housing<\/a>/)
  assert.match(html, /highered:workspace:dorms:propose/)
  assert.match(html, /Primary persona in the Dorm Management design/)
  assert.match(html, /Completed steps \(\d+\)/)
  assert.match(html, /Data source: step 5\.2\.16/)
  const student = renderAppHtml({ ...store.getState(), hostView: 'atlas', drawer: { topic: 'atlas-cell', ref: 'dorms|student' } }, store.meta)
  assert.match(student, /student-full: <code>demo\.html#student\/dorms<\/code>/)
  assert.match(moduleDrawer(store.getState(), { ref: 'dorms' }, DEMO).title, /Dorm Management/)
})

test('with a platform URL the atlas shows screens and access only: no steps, dates, demo routes or API markers', () => {
  const store = suite()
  const view = atlasHostView.view({ ...store.getState() }, { ...store.meta, mode: 'platform' })
  const out = renderAppHtml({ ...store.getState(), hostView: 'atlas' }, { ...store.meta, hostViews: [{ ...store.meta.hostViews[0], view: () => view }] })
  assert.doesNotMatch(out, /\b\d+\.\d+\.\d+\b/, 'no step ids')
  assert.doesNotMatch(out, /demo\.html/)
  assert.doesNotMatch(out, /atlas-api/)
  assert.doesNotMatch(out, /plan steps complete/)
  assert.match(out, /Has a screen/)
  const panel = cellDrawer(store.getState(), { ref: 'dorms|housing-coordinator' }, PLATFORM)
  const panelHtml = renderAppHtml({ ...store.getState(), hostView: 'atlas', drawer: { topic: 'atlas-cell', ref: 'dorms|housing-coordinator' } }, { ...store.meta, mode: 'platform' })
  assert.match(panelHtml, /<a href="#\/housing-coordinator\/housing">Housing<\/a>/)
  assert.doesNotMatch(panelHtml, /Open steps|Completed steps|Demo routes|Data source/)
  assert.ok(panel.title)
  assert.deepEqual(atlasHostView.audience, ['institution-admin'])
})

test('layouts and filters change what is shown', () => {
  const store = suite()
  atlasOf(store)
  assert.equal(store.setAtlasLayout('roles').ok, true)
  let out = renderAppHtml(store.getState(), store.meta)
  assert.equal(count(out, /class="card atlas-card" aria-labelledby="atlas-role-/g), atlasData.roles.length)
  assert.equal(store.setAtlasLayout('modules').ok, true)
  out = renderAppHtml(store.getState(), store.meta)
  assert.equal(count(out, /aria-labelledby="atlas-module-/g), atlasData.modules.length)
  assert.equal(store.setAtlasLayout('nope').ok, false)

  store.setAtlasLayout('matrix')
  store.toggleAtlasState('gap')
  out = renderAppHtml(store.getState(), store.meta)
  assert.equal(count(out, /data-topic="atlas-cell"/g), atlasData.cells.length - atlasData.plan.summary.gap)
  assert.match(out, /data-option="gap" aria-pressed="false"/)
  store.toggleAtlasState('gap')
  store.setAtlasNeedsWork(true)
  out = renderAppHtml(store.getState(), store.meta)
  assert.equal(count(out, /data-topic="atlas-cell"/g), atlasData.cells.length - atlasData.plan.summary['live-api'])

  assert.deepEqual(filterAtlas('housing').roles.map((role) => role.id), ['housing-coordinator'])
  assert.deepEqual(filterAtlas('parking').modules.map((module) => module.id), ['parking'])
  assert.equal(filterAtlas('zzzz').empty, true)
  store.setAtlasNeedsWork(false)
  store.setAtlasQuery('<b>x</b>')
  out = renderAppHtml(store.getState(), store.meta)
  assert.match(out, /Nothing matches “&lt;b&gt;x&lt;\/b&gt;”/)
  assert.doesNotMatch(out, /<b>x<\/b>/)
})

test('the atlas reads only the generated contract and contains no role logic', () => {
  const source = readFileSync(fileURLToPath(new URL('./atlas.js', import.meta.url)), 'utf8')
  const imports = [...source.matchAll(/from\s+'([^']+)'/g)].map((match) => match[1])
  assert.deepEqual(imports.sort(), ['../../../src/contracts/module-atlas.generated.json', '../../../src/contracts/module-atlas.js', '@highered/ui-kernel'])
  assert.doesNotMatch(source, /\.grants\b|setRole|\.can\(|roleOf\(|defineModule/)
  assert.equal(atlasHostView.part.role, undefined)
  const main = readFileSync(fileURLToPath(new URL('./main.js', import.meta.url)), 'utf8')
  assert.match(main, /hostViews: \[atlasHostView\]/)
})
