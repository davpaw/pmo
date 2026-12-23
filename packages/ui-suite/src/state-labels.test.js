import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import atlasData from '../../../src/contracts/module-atlas.generated.json' with { type: 'json' }
import { ATLAS_CELL_STATES } from '../../../src/contracts/module-atlas.js'
import { atlasHostView, cellDrawer, cellState, moduleDrawer, moduleSummary } from '@highered/module-atlas'
import { NO_SCREEN, PLATFORM_STATE_INFO, STATE_INFO, contractScreens, labelOf, screenState } from '@highered/module-atlas/state-labels'
import { suiteModules } from './suite.js'

const DEMO = { mode: 'demo' }
const PLATFORM = { mode: 'platform' }
const BUYER = { 'live-api': 'Live on the platform API', 'pilot-fixture': 'Sample data', 'demo-only': 'Demo only' }
// A recorded journey or exclusion is delivery evidence, not plan detail, so a platform URL keeps it (step 8.1.10).
const RECORDED = ['contextual-journey', 'excluded']
const clock = () => new Date('2026-10-18T14:00:00Z')
const store = () => createHost({ modules: suiteModules, clock, hostViews: [{ ...atlasHostView, keyChallenge: false }] })
const view = (layout, meta) => {
  const host = store()
  host.openHostView('atlas')
  host.setAtlasLayout(layout)
  const state = host.getState()
  return renderAppHtml({ ...state, hostView: 'atlas' }, { ...host.meta, hostViews: [{ ...host.meta.hostViews[0], view: (s) => atlasHostView.view(s, meta) }] })
}

test('the suite page is titled with the 7.10.1 vocabulary: "pilot" is not used for the suite', () => {
  const index = readFileSync(fileURLToPath(new URL('../index.html', import.meta.url)), 'utf8')
  assert.match(index, /<title>HigherEd · Suite<\/title>/)
  assert.doesNotMatch(index, /pilot/i)
  const pkg = JSON.parse(readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8'))
  assert.doesNotMatch(pkg.description, /pilot/i)
  for (const meta of [DEMO, PLATFORM]) for (const layout of ['matrix', 'roles', 'modules', 'screens']) {
    assert.doesNotMatch(view(layout, meta).split('<main')[1].replace(/<[^>]*>/g, ' '), /pilot/i, `${meta.mode} ${layout}`)
  }
})

test('every contract state has a buyer label, and the three buyer states read as specified', () => {
  assert.deepEqual(STATE_INFO.map((state) => state.id), ATLAS_CELL_STATES.map((state) => state.id))
  for (const [id, label] of Object.entries(BUYER)) assert.equal(labelOf(id), label)
  for (const state of STATE_INFO) assert.ok(state.label && !/pilot|fixture/i.test(state.label), state.id)
  assert.deepEqual(PLATFORM_STATE_INFO.map((state) => state.id), ['live-api', 'pilot-fixture', 'demo-only', ...RECORDED, NO_SCREEN.id])
  for (const id of Object.values(atlasData.plan.states)) assert.ok(STATE_INFO.some((state) => state.id === id), id)
})

test('a label always agrees with the contract: cells, screens and modules, in both modes', () => {
  for (const cell of atlasData.cells) {
    const key = `${cell.module}|${cell.role}`
    const contract = atlasData.plan.states[key]
    assert.equal(cellState(key, DEMO), contract, key)
    const platform = cellState(key, PLATFORM)
    if (BUYER[contract] || RECORDED.includes(contract)) assert.equal(platform, contract, `${key} keeps its contract state with a platform URL`)
    else assert.ok(platform === NO_SCREEN.id || platform === null, key)
    // A cell that is not classified as live is never shown as live (and the reverse).
    assert.equal(platform === 'live-api', contract === 'live-api', key)
    // A cell with a screen is live, sample data or demo only; one with no screen never claims a screen state.
    if (cell.pilotPages.length) assert.ok(['live-api', 'pilot-fixture'].includes(contract), `${key} has screens`)
    else assert.ok(!['live-api', 'pilot-fixture'].includes(contract), `${key} has no screen`)
  }
  for (const cell of atlasData.cells) for (const page of cell.pilotPages) assert.equal(screenState(page.href), atlasData.plan.states[`${cell.module}|${cell.role}`], page.href)
  for (const screen of contractScreens()) assert.equal(screenState(screen.href), screen.state, screen.href)
  for (const module of atlasData.modules) {
    const live = atlasData.roles.filter((role) => atlasData.plan.states[`${module.id}|${role.id}`] === 'live-api').length
    const summary = moduleSummary(module.id, PLATFORM)
    assert.equal(summary.includes(BUYER['live-api']), live > 0, module.id)
    if (live) assert.ok(summary.includes(`${BUYER['live-api']} for ${live} ${live === 1 ? 'role' : 'roles'}`), module.id)
  }
})

test('every cell button, panel and module row shows its label as text, from the contract', () => {
  for (const meta of [DEMO, PLATFORM]) {
    const matrix = view('matrix', meta)
    const cells = [...matrix.matchAll(/data-ref="([^"|]+\|[^"]+)"\s*\n?\s*aria-label="[^"]*: ([^"]+)"/g)]
    assert.equal(cells.length, atlasData.cells.length, `${meta.mode}: a labelled button per cell`)
    const info = meta === DEMO ? STATE_INFO : PLATFORM_STATE_INFO
    for (const [, key, label] of cells) assert.equal(label, info.find((state) => state.id === cellState(key, meta)).label, key)
    for (const module of atlasData.modules) assert.ok(matrix.includes(`<small class="atlas-modstate">${moduleSummary(module.id, meta)}</small>`), `${meta.mode} ${module.id}`)
    const host = store()
    const panel = renderAppHtml({ ...host.getState(), hostView: 'atlas', drawer: { topic: 'atlas-module', ref: 'registration' } }, { ...host.meta, mode: meta.mode })
    assert.ok(panel.includes(`<p class="atlas-modstate">${moduleSummary('registration', meta)}</p>`), `${meta.mode} module panel`)
    assert.ok(moduleDrawer(host.getState(), { ref: 'registration' }, meta).title)
  }
})

test('every screen the suite renders is listed with a state label, and the label matches the contract', () => {
  const routes = suiteModules.flatMap((module) => module.routes.map((route) => `#/${module.role.id}/${route.id}`))
  assert.ok(routes.length > 80)
  const known = new Map(contractScreens().map((screen) => [screen.href, screen]))
  assert.deepEqual(routes.filter((href) => !known.has(href)), [], 'a suite screen the contract does not classify')
  assert.deepEqual([...known.keys()].filter((href) => !routes.includes(href)), [], 'a contract screen the suite does not render')
  for (const meta of [DEMO, PLATFORM]) {
    const out = view('screens', meta)
    const info = meta === DEMO ? STATE_INFO : PLATFORM_STATE_INFO
    for (const href of routes) {
      const screen = known.get(href)
      assert.ok(screen.state, `${href} has a state`)
      const label = info.find((state) => state.id === screen.state).label
      assert.ok(out.includes(`<a href="${href}">${screen.label}</a> <span class="atlas-state-text">${label}</span>`), `${meta.mode} ${href}`)
    }
  }
})

test('the cell panel labels each screen it links, and hostile text stays escaped', () => {
  const host = store()
  for (const meta of [DEMO, PLATFORM]) {
    const panel = renderAppHtml({ ...host.getState(), hostView: 'atlas', drawer: { topic: 'atlas-cell', ref: 'dorms|housing-coordinator' } }, { ...host.meta, mode: meta.mode })
    assert.match(panel, /<a href="#\/housing-coordinator\/housing">campus\.route\.housing<\/a> <code>#\/housing-coordinator\/housing<\/code> <span class="atlas-state"><span class="atlas-glyph[^>]*>[^<]+<\/span> (Live on the platform API|Sample data)<\/span>/)
  }
  assert.ok(cellDrawer(host.getState(), { ref: 'dorms|housing-coordinator' }, DEMO).body)
  const hostile = renderAppHtml({ ...host.getState(), hostView: 'atlas', atlas: { ...host.getState().atlas, layout: 'screens', query: '<img src=x onerror=1>' } }, host.meta)
  assert.doesNotMatch(hostile, /<img src=x/)
})

// Step 8.1.10: a recorded journey or exclusion is worded as such in both modes and never counts as a screen.
test('a journey and an exclusion have their own words and glyphs, in both modes, and are not screens', () => {
  assert.equal(labelOf('contextual-journey'), 'No screen, answered by asking')
  assert.equal(labelOf('excluded'), 'No screen, deliberately not offered')
  for (const id of ['contextual-journey', 'excluded']) {
    assert.ok(STATE_INFO.some((state) => state.id === id) && PLATFORM_STATE_INFO.some((state) => state.id === id), id)
    assert.ok(![...contractScreens()].some((screen) => screen.state === id), 'no screen has this state')
  }
  assert.equal(cellState('enrollment|advisor', DEMO), 'contextual-journey')
  assert.equal(cellState('enrollment|advisor', PLATFORM), 'contextual-journey')
  assert.equal(cellState('enrollment|aid', PLATFORM), 'excluded')
  assert.equal(cellState('programs|admin', PLATFORM), 'demo-only')
})
