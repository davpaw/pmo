import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import atlasData from '../../../src/contracts/module-atlas.generated.json' with { type: 'json' }
import { STATE_INFO } from '@highered/module-atlas/state-labels'
import { suiteModules } from './suite.js'
import { ATLAS_VIEW_ID, atlasHostView, cellDrawer, draftStep, filterAtlas, moduleDrawer, packageDrawer, packageGroups, planCommand, shellQuote } from '@highered/module-atlas'

const clock = () => new Date('2026-10-18T14:00:00Z')
const suite = () => createHost({ modules: suiteModules, clock, hostViews: [{ ...atlasHostView, keyChallenge: false }] })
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
  const labels = new Set(STATE_INFO.map((state) => state.label))
  const cells = [...out.matchAll(/<button type="button" class="atlas-cell"[^>]*aria-label="([^"]+)"[^>]*>/g)]
  assert.equal(cells.length, atlasData.cells.length)
  for (const [, label] of cells) assert.ok(labels.has(label.split(': ').at(-1)), label)
  for (const state of STATE_INFO) assert.ok(out.includes(`atlas-glyph--${state.id}`) || !Object.values(atlasData.plan.states).includes(state.id), state.id)
})

test('the cell panel links each pilot screen and lists demo routes, scope, design intent and steps', () => {
  const store = suite()
  assert.equal(cellDrawer(store.getState(), { ref: 'dorms|housing-coordinator' }, DEMO).title, 'Dorm Management · Housing coordinator')
  const html = renderAppHtml({ ...store.getState(), hostView: 'atlas', drawer: { topic: 'atlas-cell', ref: 'dorms|housing-coordinator' } }, store.meta)
  assert.match(html, /<a href="#\/housing-coordinator\/housing">campus\.route\.housing<\/a>/)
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
  assert.match(out, /Live on the platform API/)
  assert.doesNotMatch(out, /work planned|no work planned/, 'plan detail stays out of platform mode')
  const panel = cellDrawer(store.getState(), { ref: 'dorms|housing-coordinator' }, PLATFORM)
  const panelHtml = renderAppHtml({ ...store.getState(), hostView: 'atlas', drawer: { topic: 'atlas-cell', ref: 'dorms|housing-coordinator' } }, { ...store.meta, mode: 'platform' })
  assert.match(panelHtml, /<a href="#\/housing-coordinator\/housing">campus\.route\.housing<\/a>/)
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
  const source = readFileSync(fileURLToPath(import.meta.resolve('@highered/module-atlas/atlas')), 'utf8')
  const imports = [...source.matchAll(/from\s+'([^']+)'/g)].map((match) => match[1])
  assert.deepEqual(imports.sort(), ['../../../src/contracts/module-atlas.generated.json', './state-labels.js', '@highered/ui-kernel'])
  assert.doesNotMatch(source, /\.grants\b|setRole|\.can\(|roleOf\(|defineModule/)
  assert.equal(atlasHostView.part.role, undefined)
  const main = readFileSync(fileURLToPath(new URL('./main.js', import.meta.url)), 'utf8')
  assert.match(main, /hostViews: \[atlasHostView, populationHostView\]/)
})

// ---- Packages and Plan UI work (step 8.1.2) -----------------------------------------------------------------------

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url))
const HOSTILE = `It's <img src=x onerror=alert(1)> "q" $(touch /tmp/atlas-pwned) \`touch /tmp/atlas-pwned\` ; touch /tmp/atlas-pwned`
const drawerHtml = (store, ref, meta = store.meta) => renderAppHtml({ ...store.getState(), hostView: 'atlas', drawer: { topic: 'atlas-package', ref } }, meta)
const runShell = (command) => execFileSync('sh', ['-c', command], { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

test('the Packages layout lists every package grouped by kind, each with its UI epic, step counts and Plan UI work', () => {
  const store = suite()
  atlasOf(store)
  assert.equal(store.setAtlasLayout('packages').ok, true)
  const out = renderAppHtml(store.getState(), store.meta)
  assert.match(out, /data-action="atlas-layout" data-mode="packages" aria-pressed="true"/)
  assert.equal(count(out, /aria-labelledby="atlas-pkg-/g), atlasData.packages.length)
  for (const pkg of atlasData.packages) {
    assert.ok(out.includes(`data-topic="atlas-package" data-ref="${pkg.id}"`), pkg.id)
    assert.ok(out.includes(`Epic ${pkg.uiEpic.id} · `), pkg.id)
  }
  assert.equal(count(out, /aria-labelledby="atlas-kind-/g), new Set(atlasData.packages.map((pkg) => pkg.kind)).size)
  assert.deepEqual(packageGroups('ui-suite').flatMap((group) => group.packages.map((pkg) => pkg.id)), ['ui-suite'])
  assert.ok(!/undefined|\[object Object\]|NaN/.test(out))
})

test('a package can be chosen from the module panel: it lists the packages that serve the module', () => {
  const store = suite()
  const out = renderAppHtml({ ...store.getState(), hostView: 'atlas', drawer: { topic: 'atlas-module', ref: 'registration' } }, store.meta)
  for (const id of atlasData.modules.find((module) => module.id === 'registration').packages) assert.ok(out.includes(`data-topic="atlas-package" data-ref="${id}"`), id)
})

test('the Plan UI work panel shows the epic and its steps with status and completion date', () => {
  const store = suite()
  const pkg = atlasData.packages.find((item) => item.id === 'ui-suite')
  assert.equal(packageDrawer(store.getState(), { ref: 'ui-suite' }, DEMO).title, 'Plan UI work · ui-suite')
  const out = drawerHtml(store, 'ui-suite')
  assert.ok(out.includes(`Epic <strong>${pkg.uiEpic.id}</strong>`))
  for (const step of atlasData.plan.packages['ui-suite']) {
    assert.ok(out.includes(`<strong>${step.id}</strong>`), step.id)
    if (step.completedAt) assert.ok(out.includes(`${step.status} ${step.completedAt.slice(0, 10)}`), step.id)
  }
  assert.match(out, /Fill in the title, the summary and at least one acceptance line/)
  assert.doesNotMatch(out, /atlas-plan-command/)
})

test('the form builds a step with the package, kind build, a UI tag, effort, risk, value and acceptance', () => {
  const store = suite()
  assert.equal(store.setAtlasPlanField('ui-suite', 'type', 'ui-development').ok, true)
  assert.equal(store.setAtlasPlanField('ui-suite', 'title', 'Add a packages filter').ok, true)
  assert.equal(store.setAtlasPlanField('ui-suite', 'summary', 'Filter the Packages layout by kind.').ok, true)
  assert.equal(store.setAtlasPlanField('ui-suite', 'size', 'XS').ok, true)
  assert.equal(store.setAtlasPlanField('ui-suite', 'acceptance', 'One\n\n  Two  ').ok, true)
  assert.equal(store.setAtlasPlanField('ui-suite', 'size', 'XXL').ok, false)
  assert.equal(store.setAtlasPlanField('ui-suite', 'type', 'rewrite').ok, false)
  assert.equal(store.setAtlasPlanField('ui-suite', 'status', 'complete').ok, false)
  assert.equal(store.setAtlasPlanField('nope', 'title', 'x').ok, false)
  const step = draftStep(store.getState().atlas.draft)
  assert.deepEqual(step, {
    title: 'Add a packages filter', summary: 'Filter the Packages layout by kind.', kind: 'build', modules: ['ui-suite'], dependsOn: [],
    effort: { size: 'XS' }, risk: step.risk, value: step.value, tags: ['ui', 'ui-development'], onboarding: 'none', acceptance: ['One', 'Two'],
  })
  assert.equal(step.risk.level, 'low')
  assert.ok(step.risk.notes && step.value.why && step.value.score === 3)
  assert.equal(draftStep({ pkg: 'ui-suite', title: 'x', summary: 'y', acceptance: '   ' }), null)
  // Choosing another package starts a fresh draft.
  store.setAtlasPlanField('ui-kernel', 'title', 'Other')
  assert.equal(store.getState().atlas.draft.pkg, 'ui-kernel')
  assert.equal(store.getState().atlas.draft.summary, '')
  const out = drawerHtml(store, 'ui-kernel')
  assert.match(out, /Fill in the title/)
})

test('the generated command and the downloaded file pass pmo plan add --dry-run, and hostile text is escaped and quoted', () => {
  const store = suite()
  const pkg = atlasData.packages.find((item) => item.id === 'ui-suite')
  store.setAtlasPlanField(pkg.id, 'title', HOSTILE)
  store.setAtlasPlanField(pkg.id, 'summary', `${HOSTILE} $HOME`)
  store.setAtlasPlanField(pkg.id, 'acceptance', `${HOSTILE}\nA second line's check`)
  const step = draftStep(store.getState().atlas.draft)
  const command = planCommand(pkg.uiEpic.id, step)
  assert.ok(command.startsWith(`npm run pmo -- plan add --epic ${pkg.uiEpic.id} --json '`))

  // In the page: escaped (G-010), never live markup.
  const out = drawerHtml(store, pkg.id)
  assert.doesNotMatch(out, /<img src=x/)
  assert.match(out, /&lt;img src=x onerror=alert\(1\)&gt;/)
  assert.match(out, /id="atlas-plan-command"/)
  const href = out.match(/href="(data:application\/json;charset=utf-8,[^"]+)" download="([^"]+)"/)
  assert.ok(href, 'a .json download link')
  assert.equal(href[2], `${pkg.uiEpic.id}-ui-suite-ui-step.json`)

  // In a shell: one argument, nothing runs, and pmo accepts it.
  assert.equal(runShell(`printf %s ${shellQuote(HOSTILE)}`), HOSTILE)
  try { unlinkSync('/tmp/atlas-pwned') } catch {}
  const result = runShell(`${command} --dry-run`)
  assert.match(result, new RegExp(`ok: ${pkg.uiEpic.id.replace('.', '\\.')}\\.\\d+ would be added to epic ${pkg.uiEpic.id.replace('.', '\\.')}\\. Nothing was written\\.`))
  assert.equal(existsSync('/tmp/atlas-pwned'), false, 'the command substitution did not run')

  // The downloaded file.
  const dir = mkdtempSync(join(tmpdir(), 'atlas-step-'))
  const file = join(dir, 'step.json')
  const attr = href[1].replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
  writeFileSync(file, decodeURIComponent(attr.slice('data:application/json;charset=utf-8,'.length)))
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), step)
  assert.match(runShell(`npm run pmo -- plan add --epic ${pkg.uiEpic.id} --file ${shellQuote(file)} --dry-run`), /Nothing was written/)
})

test('with a platform URL there is no Packages layout and no Plan UI work panel', () => {
  const store = suite()
  const meta = { ...store.meta, mode: 'platform' }
  const view = atlasHostView.view({ ...store.getState(), atlas: { ...store.getState().atlas, layout: 'packages' } }, meta)
  const out = renderAppHtml({ ...store.getState(), hostView: 'atlas' }, { ...store.meta, hostViews: [{ ...store.meta.hostViews[0], view: () => view }] })
  assert.doesNotMatch(out, /data-mode="packages"/)
  assert.doesNotMatch(out, /atlas-package|Plan UI work/)
  assert.match(out, /class="atlas-matrix"/)
  const panel = packageDrawer(store.getState(), { ref: 'ui-suite' }, PLATFORM)
  assert.doesNotMatch(renderAppHtml({ ...store.getState(), hostView: 'atlas', drawer: { topic: 'atlas-package', ref: 'ui-suite' } }, meta), /atlas-plan|npm run pmo/)
  assert.match(panel.title, /ui-suite/)
  assert.doesNotMatch(renderAppHtml({ ...store.getState(), hostView: 'atlas', drawer: { topic: 'atlas-module', ref: 'registration' } }, meta), /atlas-package/)
})

test('the actual suite Atlas destination uses the same key challenge and cannot reuse a passwordless session', async () => {
  let keySession = false
  const store = createHost({ modules: suiteModules, hostViews: [atlasHostView], platform: { url: 'https://college.example', fetchImpl: async (url, options) => {
    if (new URL(url).pathname === '/v1/platform/atlas/session') {
      if (options.method === 'POST') { keySession = true; return { status: 200, json: async () => ({ authenticated: true }) } }
      return { status: keySession ? 200 : 401, json: async () => keySession ? { authentication: 'atlas-key', actor: { id: 'suite-admin', roles: ['institution-admin'] } } : { error: { code: 'ATLAS_KEY_REQUIRED' } } }
    }
    return { status: 200, json: async () => ({ actor: { id: 'suite-admin', roles: ['institution-admin'] } }) }
  } } })
  await store.ready
  const opening = store.openHostView('atlas')
  assert.match(renderAppHtml(store.getState(), store.meta), /type="password"/)
  assert.doesNotMatch(renderAppHtml(store.getState(), store.meta), /Your account needs you to sign in again|atlas-matrix/)
  await opening
  assert.equal(store.getState().hostView, null)
  await store.signInAtlasKey('synthetic-ui-test-credential-is-not-a-real-key')
  assert.equal(store.getState().hostView, 'atlas')
  assert.match(renderAppHtml(store.getState(), store.meta), /atlas-matrix/)
})
