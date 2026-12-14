import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ATLAS_CELL_STATES, ATLAS_COVERAGE, CROSS_MODULE, ROUTE_MODULES, UI_RENDERING_PACKAGES, atlasCellState, atlasCoverageErrors, atlasMappingErrors, atlasPackageErrors, atlasRoleIds, isLocalOnlyPackage, CROSS_PACKAGE_UI_EPICS } from '../src/contracts/module-atlas.js'
import { ATLAS_PATH, atlasDrift, buildAtlas, expandedPlanText } from '../scripts/build-module-atlas.mjs'
import { suiteModules } from '../packages/ui-suite/src/suite.js'
import { READ_ONLY_ROLES } from '../packages/platform-server/src/auth.js'

const root = fileURLToPath(new URL('..', import.meta.url))
// The plan with archived steps in full: the snapshot is computed from this, so archiving does not move it.
const readPlan = () => JSON.parse(expandedPlanText())
const committed = JSON.parse(readFileSync(ATLAS_PATH, 'utf8'))
let built

before(async () => {
  built = await buildAtlas()
})

// A valid baseline input for the mapping validator, so each negative test changes one thing.
const baseline = () => ({
  moduleIds: ['registration', 'records'],
  suiteRoutes: Object.fromEntries(Object.entries(ROUTE_MODULES).map(([role, routes]) => [role, Object.keys(routes)])),
  directoryRoles: Object.keys(ROUTE_MODULES),
  designPersonas: ['registrar'],
  platformRoles: ['registrar'],
  pilotPlatformRoles: {},
  demoRoles: ['guest', 'recruit', 'enrollee', 'student-full', 'student-part', 'staff', 'educator', 'institution-admin'],
  demoModuleIds: ['registration', 'records'],
})
const onlyNew = (input) => {
  const before = new Set(atlasMappingErrors(baseline()))
  return atlasMappingErrors(input).filter((error) => !before.has(error))
}

test('the real registries resolve with no mapping problems', () => {
  assert.deepEqual(built.errors, [])
})

test('an unclassified suite route fails', () => {
  const input = baseline()
  input.suiteRoutes = { ...input.suiteRoutes, registrar: [...input.suiteRoutes.registrar, 'new-page'] }
  assert.deepEqual(onlyNew(input), ['route registrar/new-page is not classified'])
})

test('a suite role with no route table fails', () => {
  const input = baseline()
  input.suiteRoutes = { ...input.suiteRoutes, 'new-role': ['home'] }
  assert.ok(onlyNew(input).includes('suite role new-role has no route table'))
})

test('an unmapped design persona, platform role or demo role fails', () => {
  const input = baseline()
  input.designPersonas = [...input.designPersonas, 'mystery-designer']
  input.platformRoles = [...input.platformRoles, 'mystery-platform']
  input.demoRoles = [...input.demoRoles, 'mystery-demo']
  assert.deepEqual(onlyNew(input).sort(), [
    'demo role mystery-demo does not resolve to an atlas role',
    'design persona mystery-designer does not resolve to an atlas role',
    'platform role mystery-platform does not resolve to an atlas role',
  ])
})

test('a platform alias that repeats PILOT_PLATFORM_ROLES fails', () => {
  const input = baseline()
  input.platformRoles = [...input.platformRoles, 'advisor']
  input.pilotPlatformRoles = { advisor: ['advisor'] }
  assert.ok(onlyNew(input).includes('platform alias advisor -> advisor repeats PILOT_PLATFORM_ROLES'))
})

test('every suite route appears exactly once, in a cell or as a cross-module route', () => {
  const placed = [...built.atlas.cells.flatMap((cell) => cell.pilotPages.map((page) => page.href)), ...built.atlas.crossModuleRoutes.map((route) => route.href)]
  const expected = suiteModules.flatMap((module) => module.routes.map((route) => `#/${module.role.id}/${route.id}`))
  assert.deepEqual([...placed].sort(), [...expected].sort())
  for (const route of built.atlas.crossModuleRoutes) assert.equal(ROUTE_MODULES[route.role][route.id], CROSS_MODULE)
})

test('every canonical role and designed module is present once', () => {
  assert.deepEqual(built.atlas.roles.map((role) => role.id), atlasRoleIds())
  assert.equal(new Set(built.atlas.modules.map((module) => module.id)).size, built.atlas.modules.length)
  for (const module of built.atlas.modules) assert.ok(module.label, `${module.id} has a label`)
  for (const role of built.atlas.roles.filter((item) => item.inPilot)) assert.ok(role.pilotPackage, `${role.id} has a pilot package`)
})

test('each cell records screens, demo routes, scope, design intent and one of five states', () => {
  const states = new Set(ATLAS_CELL_STATES.map((state) => state.id))
  const roles = Object.fromEntries(built.atlas.roles.map((role) => [role.id, role]))
  for (const cell of built.atlas.cells) {
    const key = `${cell.module}|${cell.role}`
    assert.ok(states.has(built.atlas.plan.states[key]), `${key} has a known state`)
    for (const page of cell.pilotPages) assert.match(page.href, new RegExp(`^#/${cell.role}/[a-z0-9-]+$`))
    for (const route of cell.demoRoutes) assert.match(route.href, /^demo\.html#[a-z-]+\/[a-z-]+$/)
    assert.ok([null, 'read', 'propose'].includes(cell.access), `${key} access`)
    assert.ok([null, 'primary', 'also'].includes(cell.designed), `${key} designed`)
    // A role whose only platform roles are read-only never gets propose.
    const platform = roles[cell.role].platformRoles
    if (platform.length && platform.every((role) => READ_ONLY_ROLES.includes(role))) assert.notEqual(cell.access, 'propose', `${key} is read-only`)
  }
  assert.equal(Object.keys(built.atlas.plan.states).length, built.atlas.cells.length)
  assert.equal(Object.values(built.atlas.plan.summary).reduce((sum, count) => sum + count, 0), built.atlas.cells.length)
})

test('the proxy reads and never proposes', () => {
  const proxy = built.atlas.cells.filter((cell) => cell.role === 'proxy')
  assert.ok(proxy.length > 0)
  for (const cell of proxy) assert.notEqual(cell.access, 'propose', cell.module)
})

test('cell state follows the documented order', () => {
  assert.equal(atlasCellState({ hasScreen: true, apiComplete: true }), 'live-api')
  assert.equal(atlasCellState({ hasScreen: true, apiComplete: false, demo: true }), 'pilot-fixture')
  assert.equal(atlasCellState({ hasScreen: false, demo: true, access: 'propose' }), 'demo-only')
  assert.equal(atlasCellState({ access: 'read', openSteps: 2 }), 'no-screen-open-work')
  assert.equal(atlasCellState({ designed: 'also', openSteps: 0 }), 'gap')
  assert.equal(atlasCellState({}), null)
  // A recorded journey or exclusion is not a screen: it never outranks a screen or a demo, and an uncovered cell is unchanged.
  assert.equal(atlasCellState({ access: 'read', openSteps: 0, coverage: 'journey' }), 'contextual-journey')
  assert.equal(atlasCellState({ access: 'read', openSteps: 0, coverage: 'exclusion' }), 'excluded')
  assert.equal(atlasCellState({ access: 'read', openSteps: 0, coverage: 'handoff' }), 'excluded')
  assert.equal(atlasCellState({ demo: true, access: 'read', coverage: 'exclusion' }), 'demo-only')
  assert.equal(atlasCellState({ hasScreen: true, apiComplete: false, coverage: 'journey' }), 'pilot-fixture')
  assert.equal(atlasCellState({ access: 'read', openSteps: 0 }), 'gap')
})

test('the plan overlay records steps per module and the platform API step per pilot role', () => {
  const { plan } = built.atlas
  assert.equal(plan.source, 'packages/pmo/data/plan.json')
  assert.equal(plan.sha256, createHash('sha256').update(expandedPlanText()).digest('hex'))
  assert.ok(plan.commit === null || /^[0-9a-f]{40}$/.test(plan.commit))
  for (const module of built.atlas.modules) {
    for (const step of plan.modules[module.id]) {
      assert.deepEqual(Object.keys(step), ['id', 'title', 'status', 'completedAt'])
      assert.ok(step.completedAt === null || /^\d{4}-\d{2}-\d{2}/.test(step.completedAt), `${step.id} completedAt`)
    }
  }
  for (const role of built.atlas.roles.filter((item) => item.inPilot)) assert.ok(plan.platformApi[role.id], `${role.id} has a platform API step`)
})

test('the committed atlas matches the registries and names only steps that exist', () => {
  assert.deepEqual(atlasDrift(committed, built.atlas, { registriesOnly: true, planStepIds: built.planStepIds }), [])
})

test('the full check fails when plan.json moves and the registry check does not', async () => {
  const plan = readPlan()
  let flipped = false
  const flip = (node) => {
    if (flipped || !node || typeof node !== 'object') return
    if (Array.isArray(node)) return node.forEach(flip)
    if (node.id === '5.2.17' && node.status) { node.status = node.status === 'complete' ? 'roadmap' : 'complete'; node.completedAt = '2026-12-03'; flipped = true; return }
    Object.values(node).forEach(flip)
  }
  flip(plan)
  assert.ok(flipped)
  const moved = await buildAtlas({ planText: JSON.stringify(plan) })
  assert.deepEqual(atlasDrift(built.atlas, moved.atlas, { registriesOnly: true, planStepIds: moved.planStepIds }), [])
  assert.deepEqual(atlasDrift(built.atlas, moved.atlas), ['the plan snapshot is stale against packages/pmo/data/plan.json'])
})

test('the registry check fails when the registry part changes', () => {
  const changed = structuredClone(built.atlas)
  changed.cells[0].access = changed.cells[0].access === 'read' ? 'propose' : 'read'
  assert.ok(atlasDrift(changed, built.atlas, { registriesOnly: true, planStepIds: built.planStepIds })[0].startsWith('the registry part is stale'))
})

test('no product code imports packages/pmo', () => {
  const offenders = []
  const scan = (dir) => {
    for (const name of readdirSync(dir)) {
      if (name === 'node_modules' || name === 'dist') continue
      const path = join(dir, name)
      if (statSync(path).isDirectory()) scan(path)
      else if (/\.(m?js)$/.test(name) && !/\.test\.m?js$/.test(name)) {
        const text = readFileSync(path, 'utf8')
        if (/from\s+['"](@highered\/pmo|[./]+(?:packages\/)?pmo\/)|import\(\s*['"]@highered\/pmo/.test(text)) offenders.push(relative(root, path))
      }
    }
  }
  scan(join(root, 'src'))
  for (const pkg of readdirSync(join(root, 'packages'))) {
    if (pkg === 'pmo') continue
    const src = join(root, 'packages', pkg, 'src')
    try { if (statSync(src).isDirectory()) scan(src) } catch {}
  }
  assert.deepEqual(offenders, [])
})

const catalogPath = join(root, 'packages', 'pmo', 'data', 'catalog.generated.json')

test('every catalog package except local-only tooling appears once with its UI development epic', () => {
  const catalog = JSON.parse(readFileSync(catalogPath, 'utf8')).modules
  const catalogIds = catalog.filter((pkg) => !isLocalOnlyPackage(pkg)).map((pkg) => pkg.id).sort()
  assert.equal(catalog.filter(isLocalOnlyPackage).length, 1, 'one local-only tool is left out')
  assert.equal(isLocalOnlyPackage({ kind: 'tooling', dev: { port: 1 } }), false)
  const { packages } = built.atlas
  assert.deepEqual(packages.map((pkg) => pkg.id), catalogIds)
  for (const pkg of packages) {
    assert.deepEqual(Object.keys(pkg), ['id', 'title', 'kind', 'rendersUi', 'modules', 'uiEpic'])
    assert.match(pkg.uiEpic.id, /^\d+\.\d+$/, `${pkg.id} has a UI epic`)
    assert.ok(pkg.uiEpic.title, `${pkg.id} UI epic has a title`)
    assert.equal(pkg.rendersUi, UI_RENDERING_PACKAGES.includes(pkg.id))
  }
  assert.equal(new Set(packages.map((pkg) => pkg.uiEpic.id)).size, packages.length, 'one epic per package')
})

test('each designed module lists its domain package and its pilot package, and each package the modules it serves', () => {
  const byId = Object.fromEntries(built.atlas.packages.map((pkg) => [pkg.id, pkg]))
  const registration = built.atlas.modules.find((module) => module.id === 'registration')
  assert.deepEqual(registration.packages, ['student-registration', 'ui-registrar'])
  for (const module of built.atlas.modules) {
    if (module.pilotPackage) assert.ok(module.packages.includes(module.pilotPackage), `${module.id} lists its pilot package`)
    for (const pkg of module.packages) {
      assert.ok(byId[pkg], `${module.id} names catalog package ${pkg}`)
      assert.ok(byId[pkg].modules.includes(module.id), `${pkg} serves ${module.id}`)
    }
  }
})

test('a package with no UI epic, an epic naming an unknown package and a second epic for a package fail the build', () => {
  const epic = (id, modules) => ({ id, title: `${id} UI`, steps: [{ modules }] })
  const errors = atlasPackageErrors({ packageIds: [...UI_RENDERING_PACKAGES, 'lonely'], epics: [...UI_RENDERING_PACKAGES.map((pkg, index) => epic(`8.${index + 1}`, [pkg])), epic('8.98', ['ghost']), epic('8.99', ['ui-suite']), epic('8.100', ['a', 'b'])] })
  assert.deepEqual(errors.sort(), [
    'UI epic 8.100 does not name exactly one package in its first step',
    'UI epic 8.98 names unknown package ghost',
    'package lonely has no UI development epic',
    `package ui-suite has more than one UI development epic: ${`8.${UI_RENDERING_PACKAGES.indexOf('ui-suite') + 1}`}, 8.99`,
  ].sort())
})

test('a UI epic may name a package an open step is creating, and only that package', () => {
  const epic = (id, modules) => ({ id, title: `${id} UI`, steps: [{ modules }] })
  const epics = [...UI_RENDERING_PACKAGES.map((pkg, index) => epic(`8.${index + 1}`, [pkg])), epic('8.98', ['ui-new'])]
  assert.deepEqual(atlasPackageErrors({ packageIds: UI_RENDERING_PACKAGES, epics, pendingPackageIds: ['ui-new'] }), [])
  assert.deepEqual(atlasPackageErrors({ packageIds: UI_RENDERING_PACKAGES, epics: epics.slice(0, -1), pendingPackageIds: ['ui-new'] }), [], 'a pending package needs no epic yet')
  assert.deepEqual(atlasPackageErrors({ packageIds: UI_RENDERING_PACKAGES, epics }), ['UI epic 8.98 names unknown package ui-new'])
  assert.deepEqual(atlasPackageErrors({ packageIds: UI_RENDERING_PACKAGES, epics, pendingPackageIds: ['ui-other'] }), ['UI epic 8.98 names unknown package ui-new'])
  assert.deepEqual(atlasPackageErrors({ packageIds: UI_RENDERING_PACKAGES, epics: [...epics, epic('8.99', ['ui-new'])], pendingPackageIds: ['ui-new'] }), ['pending package ui-new has more than one UI development epic: 8.98, 8.99'])
})

test('the build marks a pending package and rejects its epic once no open step creates it', async () => {
  const withEpic = (creatorStatus, extra = ['packages/ui-new/**']) => {
    const plan = readPlan()
    const workstream = plan.workstreams.find((ws) => ws.title === 'UI development')
    const id = `${workstream.id}.999`
    workstream.epics.push({ id, title: 'UI development for ui-new', summary: 's', steps: [
      { id: `${id}.1`, title: 'Create ui-new', summary: 's', status: creatorStatus, ...(creatorStatus === 'complete' ? { completedAt: '2026-12-04', evidence: ['package.json'] } : {}), modules: ['ui-new'], scope: { extra } },
      { id: `${id}.2`, title: 'Review ui-new', summary: 's', status: 'roadmap', modules: ['ui-new'] },
    ] })
    return { planText: JSON.stringify(plan), id }
  }
  const open = withEpic('roadmap')
  const pending = await buildAtlas({ planText: open.planText })
  assert.deepEqual(pending.errors, [])
  assert.equal(pending.atlas.packages.some((pkg) => pkg.id === 'ui-new'), false, 'a pending package is not listed as built')
  assert.equal('ui-new' in pending.atlas.plan.packages, false)
  assert.deepEqual(pending.atlas.plan.pendingPackages['ui-new'], {
    createdBy: [`${open.id}.1`],
    uiEpic: { id: open.id, title: 'UI development for ui-new' },
    steps: [
      { id: `${open.id}.1`, title: 'Create ui-new', status: 'roadmap', completedAt: null },
      { id: `${open.id}.2`, title: 'Review ui-new', status: 'roadmap', completedAt: null },
    ],
  })
  for (const { planText, id } of [withEpic('complete'), withEpic('roadmap', ['packages/ui-new/src/**'])]) {
    const result = await buildAtlas({ planText })
    assert.ok(result.errors.includes(`UI epic ${id} names unknown package ui-new`), result.errors.join('\n'))
    assert.equal(result.atlas, undefined)
  }
})

test('the build fails when a catalog package has no UI epic', async () => {
  const catalog = JSON.parse(readFileSync(catalogPath, 'utf8'))
  catalog.modules.push({ ...catalog.modules[0], id: 'new-package' })
  const result = await buildAtlas({ catalogText: JSON.stringify(catalog) })
  assert.ok(result.errors.includes('package new-package has no UI development epic'))
  assert.equal(result.atlas, undefined)
})

test('plan.packages lists each package UI steps, and a status change moves only the plan snapshot', async () => {
  const { packages } = built.atlas.plan
  assert.deepEqual(Object.keys(packages).sort(), built.atlas.packages.map((pkg) => pkg.id))
  for (const [pkg, steps] of Object.entries(packages)) {
    assert.ok(steps.length > 0, `${pkg} has UI steps`)
    const epic = built.atlas.packages.find((item) => item.id === pkg).uiEpic.id
    for (const step of steps) {
      assert.deepEqual(Object.keys(step), ['id', 'title', 'status', 'completedAt'])
      assert.ok(step.id.startsWith(`${epic}.`), `${step.id} is in epic ${epic}`)
    }
  }
  const plan = readPlan()
  const target = packages['ui-suite'].find((step) => step.status !== 'complete') || packages['ui-suite'][0]
  const flip = (node) => {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) return node.forEach(flip)
    if (node.id === target.id && node.status) { node.status = node.status === 'complete' ? 'roadmap' : 'complete'; node.completedAt = '2026-12-03'; return }
    Object.values(node).forEach(flip)
  }
  flip(plan)
  const moved = await buildAtlas({ planText: JSON.stringify(plan) })
  assert.notDeepEqual(moved.atlas.plan.packages['ui-suite'], packages['ui-suite'])
  assert.deepEqual(atlasDrift(built.atlas, moved.atlas, { registriesOnly: true, planStepIds: moved.planStepIds }), [])
})

test('Atlas publishes canonical design names and the admitted lifecycle context', () => {
  const enrollment = built.atlas.modules.find(module => module.id === 'enrollment')
  assert.ok(enrollment.designPersona.also.includes('applicant'))
  assert.deepEqual(enrollment.designPersona.contexts, [{ role: 'applicant', lifecycleStatus: 'admitted' }])
  for (const [moduleId, primary] of Object.entries({ dorms: 'housing-coordinator', 'food-plans': 'dining-manager', parking: 'parking-manager', safety: 'safety-responder' })) assert.equal(built.atlas.modules.find(module => module.id === moduleId).designPersona.primary, primary)
})

// Step 8.1.10: the eighteen decisions (8.9.2-8.9.13, 8.21.3-8.21.8) are traceable as eight journeys and ten exclusions or handoffs.
const DECIDED = ['8.9.2', '8.9.3', '8.9.4', '8.9.5', '8.9.6', '8.9.7', '8.9.8', '8.9.9', '8.9.10', '8.9.11', '8.9.12', '8.9.13', '8.21.3', '8.21.4', '8.21.5', '8.21.6', '8.21.7', '8.21.8']
const JOURNEY_STEPS = ['8.9.2', '8.9.3', '8.9.7', '8.9.8', '8.21.3', '8.21.4', '8.21.5', '8.21.6']

test('every one of the eighteen decisions is covered exactly once: eight by a journey, ten by an exclusion or handoff', () => {
  const entries = Object.values(ATLAS_COVERAGE)
  const covered = entries.flatMap((entry) => entry.steps)
  assert.deepEqual([...covered].sort(), [...DECIDED].sort(), 'each decision step appears once and none is missing')
  assert.deepEqual(entries.filter((entry) => entry.kind === 'journey').flatMap((entry) => entry.steps).sort(), [...JOURNEY_STEPS].sort())
  assert.equal(entries.filter((entry) => entry.kind !== 'journey').flatMap((entry) => entry.steps).length, 10)
})

test('coverage is valid against the plan and the files, and a journey names the build that delivered it', () => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const exists = (file) => { try { return statSync(join(root, file)).isFile() } catch { return false } }
  assert.deepEqual(atlasCoverageErrors({ cellKeys: built.atlas.cells.map((cell) => `${cell.module}|${cell.role}`), states: built.atlas.plan.states, planSteps: Object.values(built.atlas.plan.modules).flat(), fileExists: exists }), [])
  for (const entry of Object.values(ATLAS_COVERAGE).filter((item) => item.kind === 'journey')) assert.ok(['8.9.14', '8.9.15', '8.21.9'].includes(entry.build))
  const broken = atlasCoverageErrors({ cellKeys: ['x|y'], states: {}, planSteps: [], fileExists: () => false })
  assert.ok(broken.some((error) => /not an atlas cell/.test(error)) && broken.some((error) => /not in the plan/.test(error)) && broken.some((error) => /does not exist/.test(error)))
})

test('the atlas shows each covered cell as its own state, never as a screen, and leaves every other cell as it was', () => {
  const { states, coverage } = built.atlas.plan
  for (const [key, entry] of Object.entries(ATLAS_COVERAGE)) {
    if (!states[key]) continue
    if (['demo-only', 'live-api', 'pilot-fixture'].includes(states[key])) { assert.equal(coverage[key]?.kind, entry.kind); continue }
    assert.equal(states[key], entry.kind === 'journey' ? 'contextual-journey' : 'excluded', key)
  }
  const journeys = Object.entries(states).filter(([, state]) => state === 'contextual-journey').map(([key]) => key).sort()
  assert.deepEqual(journeys, Object.entries(ATLAS_COVERAGE).filter(([, entry]) => entry.kind === 'journey').map(([key]) => key).sort())
  // Cells with a real screen or a demo are not promoted or demoted by a decision.
  for (const key of ['admissions|applicant', 'admissions|admissions', 'enrollment|registrar', 'enrollment|enrollment-manager', 'programs|curriculum-lead', 'programs|dean']) assert.equal(states[key], 'live-api', key)
  assert.equal(states['programs|admin'], 'demo-only', 'a demo cell keeps its state')
  assert.equal(states['enrollment|student'], 'demo-only')
  // Cells outside these three modules keep what the plan gives them.
  assert.ok(Object.entries(states).filter(([key]) => !/^(admissions|enrollment|programs)\|/.test(key)).every(([key, state]) => state === built.atlas.plan.states[key]))
})

test('cross-package initiatives retain the canonical package epic invariant', () => {
  const epics = UI_RENDERING_PACKAGES.map((pkg, i) => ({ id: `8.${i + 1000}`, title: `${pkg} UI`, steps: [{ modules: [pkg] }] }))
  const cross = CROSS_PACKAGE_UI_EPICS.map(id => ({ id, title: 'Cross-package delivery', steps: [{ modules: ['ui-suite', 'ui-kernel'] }] }))
  assert.deepEqual(atlasPackageErrors({ packageIds: UI_RENDERING_PACKAGES, epics: [...epics, ...cross] }), [])
  assert.ok(atlasPackageErrors({ packageIds: UI_RENDERING_PACKAGES, epics: [...epics.slice(1), ...cross] }).some(e => e.includes('has no UI development epic')))
})
