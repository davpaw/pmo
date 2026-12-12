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
import { dataStewardModule, institutionalResearchModule } from '@highered/ui-reports'
import { committeeModule, curriculumLeadModule, deanModule } from '@highered/ui-programs'
import { assembleModules, manifestProblems, modulesFromManifests, resolveManifests } from './module-manifest.js'
import { loadSuiteModules, scanManifestFiles } from './module-source.node.js'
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
  institutionalResearchModule, dataStewardModule,
]

test('the manifests discover exactly the modules the hand-written list held, in the same order', () => {
  assert.equal(suiteModules.length, 33)
  assert.deepEqual(suiteModules.map((module) => module.id), HAND_WRITTEN.map((module) => module.id))
  suiteModules.forEach((module, index) => assert.equal(module, HAND_WRITTEN[index], `${module.id} is the same module object`))
})

const manifest = (overrides = {}, module = {}) => ({ package: '@highered/ui-fake', modules: [{ id: 'fake', role: 'student', entry: 'fakeModule', enabled: true, order: 5, ...module }], ...overrides })
const fakeModule = { id: 'fake', role: { id: 'student' } }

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
    const loaded = { '@highered/ui-fake': { fakeModule: { id: 'fake', role: { id: 'advisor' } } }, '@highered/ui-existing': { existingModule: { id: 'existing', role: { id: 'student' } } } }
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
  assert.match(problems(manifest({}, { replaces: 'student' }))[0], /replaces is not supported yet \(step 8\.1\.31\)/)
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
const DOMAINS = ['ui-governance', 'ui-lifecycle', 'ui-requests', 'ui-review']
