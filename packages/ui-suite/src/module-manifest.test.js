import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ROLE_DIRECTORY } from '@highered/ui-kernel'
import { studentModule } from '@highered/ui-student'
import { advisorModule } from '@highered/ui-advisor'
import { policyModule } from '@highered/ui-policy'
import { registrarModule } from '@highered/ui-registrar'
import { auditorModule } from '@highered/ui-auditor'
import { operationsModule } from '@highered/ui-operations'
import { executiveModule } from '@highered/ui-executive'
import { applicantModule } from '@highered/ui-applicant'
import { admissionsModule } from '@highered/ui-admissions'
import { aidModule } from '@highered/ui-aid'
import { enrollmentManagerModule, recruitingModule, talentLeadModule } from '@highered/ui-recruiting'
import { catalogManagerModule } from '@highered/ui-catalog'
import { schedulerModule } from '@highered/ui-scheduler'
import { accountsModule, aidDirectorModule, aidReviewerModule } from '@highered/ui-money'
import { accessAdminModule, departmentAdminModule, idOfficeModule, supportCoachModule } from '@highered/ui-services'
import { diningManagerModule, eventsModeratorModule, housingCoordinatorModule, parkingManagerModule, safetyResponderModule, studentAffairsModule } from '@highered/ui-campus'
import { educatorModule } from '@highered/ui-educator'
import { dataStewardModule, institutionalResearchModule } from '@highered/ui-reports'
import { committeeModule, curriculumLeadModule, deanModule } from '@highered/ui-programs'
import { assembleModules, manifestProblems, moduleContractProblems, modulesFromManifests, resolveManifests } from './module-manifest.js'
import { importPackage, loadSuiteModules, scanManifestFiles } from './module-source.node.js'
import { suiteModules } from './suite.js'

/** The hand-written list suite.js held before manifests, in its order. The manifests must reproduce it exactly. */
const HAND_WRITTEN = [
  studentModule, advisorModule, policyModule, registrarModule, auditorModule,
  operationsModule, executiveModule, applicantModule, admissionsModule, aidModule,
  recruitingModule, enrollmentManagerModule, talentLeadModule,
  curriculumLeadModule, committeeModule, deanModule, catalogManagerModule, schedulerModule,
  aidReviewerModule, aidDirectorModule, accountsModule,
  supportCoachModule, idOfficeModule, departmentAdminModule, accessAdminModule,
  housingCoordinatorModule, diningManagerModule, parkingManagerModule, safetyResponderModule, eventsModeratorModule, studentAffairsModule,
  institutionalResearchModule, dataStewardModule, educatorModule,
]

test('the manifests discover exactly the modules the hand-written list held, in the same order', () => {
  assert.equal(suiteModules.length, 34)
  assert.deepEqual(suiteModules.map((module) => module.id), HAND_WRITTEN.map((module) => module.id))
  suiteModules.forEach((module, index) => assert.equal(module, HAND_WRITTEN[index], `${module.id} is the same module object`))
})

const manifest = (overrides = {}, module = {}) => ({ package: '@highered/ui-fake', modules: [{ id: 'fake', role: 'student', entry: 'fakeModule', enabled: true, order: 5, ...module }], ...overrides })
/** A module that meets the contract, as small as it can be. */
const whole = (id, role) => ({ id, role: { id: role, landing: 'home' }, routes: [{ id: 'home' }], views: { home: () => '' } })
const fakeModule = whole('fake', 'student')

test('a new manifest-bearing package adds its module and no other file is edited', async () => {
  const root = mkdtempSync(join(tmpdir(), 'suite-manifest-'))
  try {
    const packagesDir = join(root, 'packages')
    mkdirSync(join(packagesDir, 'ui-fake'), { recursive: true })
    mkdirSync(join(packagesDir, 'ui-suite', 'manifests'), { recursive: true })
    mkdirSync(join(packagesDir, 'kernel-not-a-ui-package'), { recursive: true })
    writeFileSync(join(packagesDir, 'ui-fake', 'module.json'), JSON.stringify(manifest({}, { role: 'advisor' })))
    writeFileSync(join(packagesDir, 'kernel-not-a-ui-package', 'module.json'), 'not read')
    writeFileSync(join(packagesDir, 'ui-suite', 'manifests', 'ui-existing.json'), JSON.stringify(manifest({ package: '@highered/ui-existing' }, { id: 'existing', role: 'student', entry: 'existingModule', order: 10 })))
    const files = scanManifestFiles({ packagesDir, suiteDir: join(packagesDir, 'ui-suite', 'manifests') })
    assert.deepEqual(files.map((file) => file.source), ['packages/ui-fake/module.json', 'packages/ui-suite/manifests/ui-existing.json'])
    const loaded = { '@highered/ui-fake': { fakeModule: whole('fake', 'advisor') }, '@highered/ui-existing': { existingModule: whole('existing', 'student') } }
    const modules = await modulesFromManifests(files, (name) => loaded[name])
    assert.deepEqual(modules.map((module) => module.id), ['fake', 'existing'], 'order 5 lists before order 10')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('an invalid manifest fails with the file, the field and what to do', () => {
  const problems = (file) => manifestProblems(file, 'packages/ui-fake/module.json')
  assert.match(problems(manifest({}, { role: 'wizard' }))[0], /^packages\/ui-fake\/module\.json modules\[0\]: unknown role "wizard"; roles come from the kernel's role directory/)
  assert.match(problems(manifest({}, { entry: undefined }))[0], /modules\[0\]: entry is required: the name @highered\/ui-fake exports the module under/)
  assert.match(problems(manifest({}, { entry: 'not an export' }))[0], /entry must be an exported name/)
  assert.match(problems(manifest({ package: 'ui-fake' }))[0], /package must be a package name like "@highered\/ui-student"/)
  assert.match(problems(manifest({ modules: [] }))[0], /modules must be a non-empty list/)
  assert.match(problems(manifest({}, { colour: 'red' }))[0], /unknown field "colour"/)
  assert.match(problems(manifest({}, { replaces: '' }))[0], /replaces must be the id of the module it stands in for/)
  assert.match(problems(manifest({}, { replaces: 7 }))[0], /replaces must be the id of the module it stands in for/)
  assert.deepEqual(problems(manifest({}, { replaces: 'student' })), [])
  assert.match(problems(manifest({}, { enabled: 'yes' }))[0], /enabled must be true or false/)
  assert.match(problems('nope')[0], /a manifest must be an object/)
  assert.deepEqual(problems(manifest()), [])
  assert.ok(Object.hasOwn(ROLE_DIRECTORY, 'student'))
})

test('one error names every broken manifest, a bad JSON file, and a duplicate id or role', async () => {
  const files = [
    { source: 'a.json', json: manifest({}, { role: 'wizard' }) },
    { source: 'b.json', error: 'Unexpected token } in JSON at position 3' },
    { source: 'c.json', json: manifest({ package: '@highered/ui-one' }, { id: 'one', role: 'advisor', entry: 'one' }) },
    { source: 'd.json', json: manifest({ package: '@highered/ui-two' }, { id: 'one', role: 'policy', entry: 'two' }) },
    { source: 'e.json', json: manifest({ package: '@highered/ui-three' }, { id: 'three', role: 'advisor', entry: 'three' }) },
  ]
  await assert.rejects(() => modulesFromManifests(files, () => ({})), (error) => {
    assert.match(error.message, /a\.json modules\[0\]: unknown role "wizard"/)
    assert.match(error.message, /b\.json: not valid JSON \(Unexpected token \}/)
    assert.match(error.message, /d\.json: id "one" is also declared in c\.json/)
    assert.match(error.message, /e\.json: role "advisor" is also declared in c\.json/)
    return true
  })
})

test('assembling checks the package, the export, the id and the role against the manifest', async () => {
  const { entries } = resolveManifests([{ source: 'x.json', json: manifest() }])
  const run = (exports) => assembleModules(entries, async () => exports)
  assert.deepEqual((await run({ fakeModule })).problems, [])
  assert.match((await run({})).problems[0], /x\.json: @highered\/ui-fake does not export "fakeModule"/)
  assert.match((await run({ fakeModule: { id: 'other', role: { id: 'student' } } })).problems[0], /has id "other", the manifest says "fake"/)
  assert.match((await run({ fakeModule: { id: 'fake', role: { id: 'advisor' } } })).problems[0], /serves role "advisor", the manifest says "student"/)
  const missing = await assembleModules(entries, async () => { throw new Error('Cannot find package') })
  assert.match(missing.problems[0], /could not load @highered\/ui-fake: Cannot find package/)
})

test('a disabled module is left out without being deleted', () => {
  const { entries, problems } = resolveManifests([{ source: 'x.json', json: manifest({}, { enabled: false }) }])
  assert.deepEqual([problems, entries], [[], []])
})

test('the real manifests are all valid and loadSuiteModules returns the suite', async () => {
  const files = scanManifestFiles()
  assert.ok(files.length >= 18)
  assert.deepEqual(resolveManifests(files).problems, [])
  assert.deepEqual((await loadSuiteModules()).map((module) => module.id), suiteModules.map((module) => module.id))
})

test('every UI package is either declared in a manifest or listed as not a role module', () => {
  const packagesDir = fileURLToPath(new URL('../../', import.meta.url))
  const declared = new Set(resolveManifests(scanManifestFiles()).entries.map((entry) => entry.package.replace('@highered/', '')))
  const excluded = new Set([...readFileSync(new URL('./module-source.vite.js', import.meta.url), 'utf8').matchAll(/'!\.\.\/\.\.\/(ui-[a-z0-9-]+)\/\*\*'/g)].map((match) => match[1]))
  assert.deepEqual([...excluded].sort(), ['ui-health', 'ui-kernel', 'ui-workflow'])
  const loose = readdirSync(packagesDir)
    .filter((name) => /^ui-[a-z0-9-]+$/.test(name) && existsSync(join(packagesDir, name, 'src', 'index.js')))
    .filter((name) => !declared.has(name) && !excluded.has(name) && !DOMAINS.includes(name))
  assert.deepEqual(loose, [], 'declare these in a manifest, or list them in module-source.vite.js as not role modules')
  for (const name of excluded) assert.ok(!declared.has(name), `${name} is excluded from the browser build but a manifest declares it`)
})

/** Packages that hold shared screens, not roles; roles import them, so the browser build already holds them. */
const DOMAINS = ['ui-catalog-browse', 'ui-governance', 'ui-lifecycle', 'ui-requests', 'ui-review']

/** A module as a manifest sees it: only what the checks read. */
const stub = (id, role, extra = {}) => ({ id, role: { id: role, landing: 'home' }, routes: [{ id: 'home' }], views: { home: () => '' }, ...extra })
const file = (source, pkg, ...modules) => ({ source, json: { package: pkg, modules } })
const row = (id, role, entry, extra = {}) => ({ id, role, entry, enabled: true, ...extra })

const world = {
  '@highered/ui-a': { aModule: stub('a', 'advisor'), bModule: stub('b', 'policy') },
  '@highered/ui-x': { xModule: stub('x', 'advisor') },
}
const loader = (calls = []) => (name) => { calls.push(name); return world[name] }

test('a module that replaces another is used, and the replaced one is not loaded', async () => {
  const calls = []
  const files = [
    file('a.json', '@highered/ui-a', row('a', 'advisor', 'aModule', { order: 10 }), row('b', 'policy', 'bModule', { order: 20 })),
    file('x.json', '@highered/ui-x', row('x', 'advisor', 'xModule', { replaces: 'a' })),
  ]
  const resolved = resolveManifests(files)
  assert.deepEqual(resolved.problems, [])
  assert.deepEqual(resolved.replaced, [{ id: 'a', by: 'x' }])
  assert.deepEqual(resolved.entries.map((entry) => entry.id), ['x', 'b'], 'the replacement takes the replaced module\'s place in the order')
  const modules = await modulesFromManifests(files, loader(calls))
  assert.deepEqual(modules.map((module) => module.id), ['x', 'b'])
  assert.deepEqual(modules.map((module) => module.role.id), ['advisor', 'policy'], 'the role is still served, by one module')
  assert.equal(modules[0], world['@highered/ui-x'].xModule)
})

test('a replacement with its own order uses it, and replacing a disabled module needs nothing to be dropped', () => {
  const own = resolveManifests([
    file('a.json', '@highered/ui-a', row('a', 'advisor', 'aModule', { order: 10 }), row('b', 'policy', 'bModule', { order: 20 })),
    file('x.json', '@highered/ui-x', row('x', 'advisor', 'xModule', { replaces: 'a', order: 30 })),
  ])
  assert.deepEqual(own.entries.map((entry) => entry.id), ['b', 'x'])
  const off = resolveManifests([
    file('a.json', '@highered/ui-a', row('a', 'advisor', 'aModule', { order: 10, enabled: false })),
    file('x.json', '@highered/ui-x', row('x', 'advisor', 'xModule', { replaces: 'a' })),
  ])
  assert.deepEqual([off.problems, off.entries.map((entry) => [entry.id, entry.order])], [[], [['x', 10]]])
})

test('two modules for one role fail unless one replaces the other, and the message says how to fix it', () => {
  const twoForOne = [
    file('a.json', '@highered/ui-a', row('a', 'advisor', 'aModule')),
    file('x.json', '@highered/ui-x', row('x', 'advisor', 'xModule')),
  ]
  const { problems } = resolveManifests(twoForOne)
  assert.equal(problems.length, 1)
  assert.match(problems[0], /x\.json: role "advisor" is also declared in a\.json; two modules cannot share a role \(a module takes over a role by naming the other in "replaces"\)/)
  const fixed = [twoForOne[0], file('x.json', '@highered/ui-x', row('x', 'advisor', 'xModule', { replaces: 'a' }))]
  assert.deepEqual(resolveManifests(fixed).problems, [])
})

test('a replacement that cannot work fails clearly: unknown id, itself, another role, two replacers, a chain', () => {
  const base = file('a.json', '@highered/ui-a', row('a', 'advisor', 'aModule'), row('b', 'policy', 'bModule'))
  const problems = (...extra) => resolveManifests([base, ...extra]).problems.join('\n')
  assert.match(problems(file('x.json', '@highered/ui-x', row('x', 'student', 'xModule', { replaces: 'nobody' }))), /x\.json: "x" replaces "nobody", which no manifest declares/)
  assert.match(problems(file('x.json', '@highered/ui-x', row('x', 'student', 'xModule', { replaces: 'x' }))), /"x" cannot replace itself/)
  assert.match(problems(file('x.json', '@highered/ui-x', row('x', 'student', 'xModule', { replaces: 'a' }))), /"x" serves role "student" but replaces "a" \(a\.json\), which serves "advisor"; a replacement must serve the same role/)
  assert.match(problems(file('x.json', '@highered/ui-x', row('x', 'advisor', 'xModule', { replaces: 'a' })), file('y.json', '@highered/ui-y', row('y', 'advisor', 'yModule', { replaces: 'a' }))), /"a" is replaced by both "x" \(x\.json\) and "y" \(y\.json\); only one module can take its place/)
  assert.match(problems(file('x.json', '@highered/ui-x', row('x', 'advisor', 'xModule', { replaces: 'a' })), file('y.json', '@highered/ui-y', row('y', 'advisor', 'yModule', { replaces: 'x' }))), /"x" replaces "a" but is itself replaced by "y"; a chain of replacements is not supported/)
})

test('a disabled replacement replaces nothing', () => {
  const resolved = resolveManifests([
    file('a.json', '@highered/ui-a', row('a', 'advisor', 'aModule', { order: 10 })),
    file('x.json', '@highered/ui-x', row('x', 'advisor', 'xModule', { replaces: 'a', enabled: false })),
  ])
  assert.deepEqual([resolved.problems, resolved.entries.map((entry) => entry.id), resolved.replaced], [[], ['a'], []])
})

test('the contract fails for a module with no landing route, no view for a route, or no reads label', () => {
  assert.deepEqual(moduleContractProblems(stub('m', 'advisor')), [])
  assert.deepEqual(moduleContractProblems(stub('m', 'advisor', { reads: { unit: { label: 'Courses' } } })), [])
  assert.match(moduleContractProblems(stub('m', 'advisor', { role: { id: 'advisor', landing: 'elsewhere' } }))[0], /m lands on "elsewhere", which is not one of its routes/)
  assert.match(moduleContractProblems(stub('m', 'advisor', { role: { id: 'advisor' } }))[0], /lands on "undefined"/)
  assert.match(moduleContractProblems(stub('m', 'advisor', { routes: [] }))[0], /m has no routes/)
  assert.match(moduleContractProblems(stub('m', 'advisor', { routes: [{ id: 'home' }, { id: 'queue' }] }))[0], /m has no view for route "queue"/)
  assert.match(moduleContractProblems(stub('m', 'advisor', { views: { home: 'not a function' } }))[0], /no view for route "home"/)
  assert.match(moduleContractProblems(stub('m', 'advisor', { reads: { unit: {} } }))[0], /m reads "unit" but gives it no label/)
  assert.match(moduleContractProblems(stub('m', 'advisor', { reads: { unit: { label: '' } } }))[0], /gives it no label/)
  assert.match(moduleContractProblems(null)[0], /is not a module object/)
})

test('loading a module that breaks the contract fails the suite, naming the manifest and the package', async () => {
  const broken = { '@highered/ui-a': { aModule: stub('a', 'advisor', { views: {} }) } }
  await assert.rejects(
    () => modulesFromManifests([file('a.json', '@highered/ui-a', row('a', 'advisor', 'aModule'))], (name) => broken[name]),
    /a\.json: @highered\/ui-a#aModule: a has no view for route "home"/,
  )
})

test('every module in the real suite meets the contract', () => {
  assert.equal(suiteModules.length, 34)
  assert.deepEqual(suiteModules.flatMap((module) => moduleContractProblems(module)), [])
})

test('a replacement stands in for a real module in the real suite and the role is still served once', async () => {
  const files = [...scanManifestFiles(), file('packages/ui-fake/module.json', '@highered/ui-fake', row('fake-advisor', 'advisor', 'fakeAdvisor', { replaces: 'advisor' }))]
  const fake = stub('fake-advisor', 'advisor')
  const calls = []
  const modules = await modulesFromManifests(files, (name) => { calls.push(name); return name === '@highered/ui-fake' ? { fakeAdvisor: fake } : importPackage(name) })
  assert.equal(modules.length, 34)
  assert.equal(modules.filter((module) => module.role.id === 'advisor').length, 1)
  assert.equal(modules[1], fake, 'it sits where the advisor did, second')
  assert.ok(!modules.some((module) => module.id === 'advisor'))
  assert.ok(!calls.includes('@highered/ui-advisor'), 'the replaced module\'s package is not loaded')
})
