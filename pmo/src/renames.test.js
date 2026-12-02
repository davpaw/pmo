import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveModuleId, resolveModulePath, resolvePlanRenames, validateModuleRenames } from './renames.js'
import { validatePlan } from './schema.js'
import { checkPlanIntegrity } from './isolation.js'

const RENAMES = [
  { from: 'old-kernel', to: 'new-kernel', fromPath: 'packages/old-kernel', toPath: 'packages/new-kernel', step: '2.1.1' },
  { from: 'old-shell', to: 'mid-shell', fromPath: 'packages/old-shell/', toPath: 'packages/mid-shell' },
  { from: 'mid-shell', to: 'new-shell', fromPath: 'packages/mid-shell', toPath: 'packages/new-shell' },
]

const step = (id, fields = {}) => ({
  id, title: `Step ${id}`, summary: 'Does a thing.', status: 'roadmap', kind: 'build', modules: ['old-kernel'],
  effort: { size: 'S' }, risk: { level: 'low', notes: 'Small.' }, value: { score: 3, why: 'Useful.' }, acceptance: ['It works'], onboarding: 'none', ...fields,
})

const planWith = (...steps) => ({
  version: 1, workstreams: [{ id: '1', title: 'Work', summary: 'Work.', epics: [{ id: '1.1', title: 'Epic', summary: 'Epic.', steps }] }],
})

test('module ids follow renames, including chains, and unknown ids are unchanged', () => {
  assert.equal(resolveModuleId('old-kernel', RENAMES), 'new-kernel')
  assert.equal(resolveModuleId('old-shell', RENAMES), 'new-shell')
  assert.equal(resolveModuleId('other', RENAMES), 'other')
  assert.equal(resolveModuleId('a', [{ from: 'a', to: 'b' }, { from: 'b', to: 'a' }]), 'a')
})

test('paths and globs under a renamed package directory are rewritten, others are not', () => {
  assert.equal(resolveModulePath('packages/old-kernel/src/index.js', RENAMES), 'packages/new-kernel/src/index.js')
  assert.equal(resolveModulePath('packages/old-kernel/**', RENAMES), 'packages/new-kernel/**')
  assert.equal(resolveModulePath('packages/old-shell/src/a.js', RENAMES), 'packages/new-shell/src/a.js')
  assert.equal(resolveModulePath('packages/old-kernel-extra/x.js', RENAMES), 'packages/old-kernel-extra/x.js')
  assert.equal(resolveModulePath('docs/old-kernel.md', RENAMES), 'docs/old-kernel.md')
})

test('a resolved plan keeps history valid without rewriting the stored plan', () => {
  const done = step('1.1.1', { status: 'complete', completedAt: '2026-01-02', modules: ['old-kernel', 'new-kernel'], evidence: ['packages/old-kernel/src/index.js'] })
  const raw = planWith(done, step('1.1.2', { scope: { extra: ['packages/old-shell/README.md'] } }))
  const exists = new Set(['packages/new-kernel/src/index.js'])
  const context = { moduleIds: ['new-kernel', 'new-shell'], pathExists: (path) => exists.has(path) }

  const rawProblems = validatePlan(raw, context)
  assert.ok(rawProblems.some((p) => p.includes('unknown module "old-kernel"')))
  assert.ok(rawProblems.some((p) => p.includes('evidence path not found')))

  const resolved = resolvePlanRenames(raw, RENAMES)
  assert.deepEqual(validatePlan(resolved, context), [])
  const [first, second] = resolved.workstreams[0].epics[0].steps
  assert.deepEqual(first.modules, ['new-kernel'])
  assert.deepEqual(first.evidence, ['packages/new-kernel/src/index.js'])
  assert.deepEqual(second.scope.extra, ['packages/new-shell/README.md'])
  assert.deepEqual(raw.workstreams[0].epics[0].steps[0].modules, ['old-kernel', 'new-kernel'], 'stored plan is not mutated')
  assert.equal(resolvePlanRenames(raw, []), raw)
})

test('swapping an old id for its renamed id is not a plan change; any other edit still is', () => {
  const branch = { kind: 'step', stepId: '1.1.1' }
  const base = planWith(step('1.1.1'), step('1.1.2'))
  const swapped = planWith(step('1.1.1'), step('1.1.2', { modules: ['new-kernel'] }))
  const edited = planWith(step('1.1.1'), step('1.1.2', { modules: ['new-kernel'], title: 'Changed' }))
  assert.ok(checkPlanIntegrity(base, swapped, branch).length > 0, 'raw comparison sees the swap')
  assert.deepEqual(checkPlanIntegrity(resolvePlanRenames(base, RENAMES), resolvePlanRenames(swapped, RENAMES), branch), [])
  assert.ok(checkPlanIntegrity(resolvePlanRenames(base, RENAMES), resolvePlanRenames(edited, RENAMES), branch).some((p) => p.includes('1.1.2 changed')))
})

test('the rename table is validated', () => {
  const ids = { moduleIds: ['new-kernel', 'new-shell', 'still-here'] }
  assert.deepEqual(validateModuleRenames(undefined, ids), [])
  assert.deepEqual(validateModuleRenames(RENAMES, ids), [])
  assert.deepEqual(validateModuleRenames({}, ids), ['moduleRenames: must be a list'])
  const problems = validateModuleRenames([
    { from: 'x', to: 'x' },
    { from: 'lost', to: 'missing' },
    { from: 'gone', to: 'new-shell' },
    { from: 'gone', to: 'new-kernel' },
    { from: 'still-here', to: 'new-kernel' },
    { from: 'half', to: 'new-kernel', fromPath: 'packages/half' },
    { from: 'a', to: 'b' }, { from: 'b', to: 'a' },
    'nope',
  ], ids)
  for (const needle of ['from and to are the same', 'is not a package', 'renamed more than once', 'is still a package', 'fromPath and toPath go together', 'renames in a cycle', 'must be an object']) {
    assert.ok(problems.some((p) => p.includes(needle)), needle)
  }
})
