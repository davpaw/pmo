import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  checkChangedFiles, checkCommitMessage, checkImports, checkPlanIntegrity, checkReadyForPr, classifyBranch, globToRegExp, scopeFor,
} from './isolation.js'

const project = JSON.parse(readFileSync(fileURLToPath(new URL('../data/project.json', import.meta.url)), 'utf8'))
const step = (overrides = {}) => ({ id: '2.3.1', modules: ['alpha'], status: 'incomplete', ...overrides })
const branch = { kind: 'step', ok: true, stepId: '2.3.1' }

test('branch names: step, plan, release, protected main and everything else', () => {
  assert.deepEqual(classifyBranch('step/2.3.1-split-main', project), { kind: 'step', ok: true, stepId: '2.3.1', slug: 'split-main' })
  assert.equal(classifyBranch('plan/add-steps', project).kind, 'plan')
  assert.equal(classifyBranch('release/v1', project).kind, 'release')
  assert.equal(classifyBranch('main', project).ok, false)
  const other = classifyBranch('feature/whatever', project)
  assert.equal(other.ok, false)
  assert.match(other.reason, /pmo -- start/)
  assert.equal(classifyBranch('step/2.3-no-patch', project).ok, false)
})

test('commit subjects carry the step id of the branch', () => {
  assert.deepEqual(checkCommitMessage('[2.3.1] Convert one section', branch, project), [])
  assert.match(checkCommitMessage('fix things', branch, project)[0], /must start with "\[2\.3\.1\] "/)
  assert.match(checkCommitMessage('[2.3.2] other step', branch, project)[0], /One step per branch/)
  assert.deepEqual(checkCommitMessage('Merge branch main', branch, project), [])
  assert.deepEqual(checkCommitMessage('plan: add step', { kind: 'plan' }, project), [])
  assert.equal(checkCommitMessage('add step', { kind: 'plan' }, project).length, 1)
})

test('glob matching: ** crosses folders, * does not', () => {
  assert.equal(globToRegExp('packages/a/**').test('packages/a/src/x/y.js'), true)
  assert.equal(globToRegExp('src/*.js').test('src/main.js'), true)
  assert.equal(globToRegExp('src/*.js').test('src/contracts/a.js'), false)
  assert.equal(globToRegExp('**/dist/**').test('packages/x/dist/a.js'), true)
})

test('a step may change its own modules, declared extras and the plan, nothing else', () => {
  const s = step({ scope: { extra: ['test/smoke/**'] } })
  const files = ['packages/alpha/src/a.js', 'test/smoke/a.test.js', 'packages/pmo/data/plan.json', 'packages/beta/src/b.js']
  const violations = checkChangedFiles(files, branch, s, project)
  assert.deepEqual(violations.map((v) => [v.file, v.rule]), [['packages/beta/src/b.js', 'out-of-scope']])
})

test('owned globs from a virtual module replace the package directory', () => {
  const modules = { 'root-app': { owns: ['src/*.js', 'index.html'] } }
  const s = step({ modules: ['root-app'] })
  assert.deepEqual(checkChangedFiles(['src/main.js', 'index.html'], branch, s, project, modules), [])
  assert.equal(checkChangedFiles(['packages/alpha/src/a.js'], branch, s, project, modules).length, 1)
})

test('frozen paths need the owning module, a release branch or a declared extra', () => {
  const tokens = 'packages/shared-personalization/src/tokens.css'
  assert.equal(checkChangedFiles([tokens], branch, step({ modules: ['shared-personalization'] }), project)[0], undefined)
  assert.equal(checkChangedFiles([tokens], branch, step({ modules: ['alpha'], scope: { extra: [tokens] } }), project)[0].rule, 'frozen')
  assert.equal(checkChangedFiles(['integrity.lock.json'], branch, step(), project)[0].rule, 'frozen')
  assert.deepEqual(checkChangedFiles(['integrity.lock.json'], { kind: 'release', ok: true }, null, project), [])
  assert.equal(checkChangedFiles(['package-lock.json'], branch, step(), project)[0].rule, 'frozen')
  assert.deepEqual(checkChangedFiles(['package-lock.json'], branch, step({ scope: { extra: ['package-lock.json'] } }), project), [])
  assert.equal(checkChangedFiles(['.env'], branch, step({ scope: { extra: ['.env'] } }), project)[0].rule, 'frozen')
})

test('plan branches may change PMO data and docs only; release branches versions only', () => {
  const plan = { kind: 'plan', ok: true }
  assert.deepEqual(checkChangedFiles(['packages/pmo/data/plan.json', 'docs/X.md'], plan, null, project), [])
  assert.equal(checkChangedFiles(['packages/alpha/src/a.js'], plan, null, project).length, 1)
  const release = { kind: 'release', ok: true }
  assert.equal(checkChangedFiles(['packages/alpha/src/a.js'], release, null, project).length, 1)
  assert.deepEqual(scopeFor({ kind: 'other' }, null, project).allow, [])
})

test('imports: undeclared packages, deep imports and escapes are caught on added lines only', () => {
  const modules = { alpha: { dependsOn: ['shared-ui'] } }
  const add = (file, text) => [{ file, text }]
  const run = (file, text, mods = modules) => checkImports(add(file, text), mods, project)
  assert.deepEqual(run('packages/alpha/src/a.js', "import { html } from '@highered/shared-ui'"), [])
  assert.equal(run('packages/alpha/src/a.js', "import x from '@highered/beta'")[0].rule, 'undeclared-dependency')
  assert.equal(run('packages/alpha/src/a.js', "import x from '../../beta/src/b.js'")[0].rule, 'deep-import')
  assert.deepEqual(run('packages/alpha/src/a.js', "import c from '../../../src/contracts/x.js'"), [])
  assert.equal(run('packages/alpha/src/a.js', "import c from '../../../src/main.js'")[0].rule, 'outside-package')
  assert.deepEqual(run('packages/alpha/src/a.js', "import b from './b.js'"), [])
  assert.deepEqual(run('packages/pmo/src/node/x.js', "import x from '../../../../src/main.js'"), [])
  const declared = [{ file: 'packages/alpha/package.json', text: '    "@highered/beta": "file:../beta"' }, { file: 'packages/alpha/src/a.js', text: "import x from '@highered/beta'" }]
  assert.deepEqual(checkImports(declared, modules, project), [])
})

const planOf = (steps) => ({ workstreams: [{ id: '1', title: 'W', summary: 's', epics: [{ id: '1.1', title: 'E', summary: 's', steps }] }] })
const s1 = { id: '1.1.1', title: 'A', summary: 's', status: 'incomplete', modules: ['alpha'], acceptance: ['a'] }
const s2 = { id: '1.1.2', title: 'B', summary: 's', status: 'incomplete', modules: ['alpha'], acceptance: ['b'] }

test('plan integrity: only the active step completes on a step branch', () => {
  const base = planOf([s1, s2])
  const own = { kind: 'step', stepId: '1.1.1' }
  assert.deepEqual(checkPlanIntegrity(base, planOf([{ ...s1, status: 'complete', evidence: ['x'], completedAt: '2026-10-20' }, s2]), own), [])
  assert.match(checkPlanIntegrity(base, planOf([s1, { ...s2, title: 'changed' }]), own)[0], /1\.1\.2 changed/)
  assert.match(checkPlanIntegrity(base, planOf([{ ...s1, acceptance: ['weaker'] }, s2]), own)[0], /Re-scoping needs a plan/)
  assert.match(checkPlanIntegrity(base, planOf([s1]), own)[0], /removed/)
  assert.match(checkPlanIntegrity(base, planOf([s1, s2, { ...s2, id: '1.1.3' }]), own)[0], /added/)
  assert.deepEqual(checkPlanIntegrity(base, planOf([s1]), { kind: 'plan' }), [])
})

test('ready for pull request: complete, evidenced and dated', () => {
  const ctx = { pathExists: (p) => p === 'real.js' }
  assert.equal(checkReadyForPr({ id: '1.1.1', status: 'incomplete' }, ctx).length, 3)
  assert.deepEqual(checkReadyForPr({ id: '1.1.1', status: 'complete', evidence: ['real.js'], completedAt: '2026-10-20' }, ctx), [])
  assert.match(checkReadyForPr({ id: '1.1.1', status: 'complete', evidence: ['gone.js'], completedAt: '2026-10-20' }, ctx)[0], /not found/)
})
