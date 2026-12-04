import test from 'node:test'
import assert from 'node:assert/strict'
import { declaredPackage, pendingPackageGlob, pendingPackageNotes, pendingPackages } from './pending-packages.js'
import { validatePlan } from './schema.js'
import { prepareRemove, prepareSet, prepareStep } from './plan-edit.js'

const MODULES = ['alpha', 'beta']

const openStep = (overrides = {}) => ({
  id: '1.1.1', title: 'T', summary: 'S', status: 'roadmap', modules: ['alpha'],
  effort: { size: 'M' }, risk: { level: 'low', notes: 'n' }, value: { score: 3, why: 'w' }, acceptance: ['a'], onboarding: 'none',
  ...overrides,
})
const creator = (overrides = {}) => openStep({ id: '1.1.1', scope: { extra: ['packages/gamma/**'] }, ...overrides })
const user = (overrides = {}) => openStep({ id: '1.2.1', modules: ['gamma'], ...overrides })
const planWith = (first, second) => ({
  workstreams: [{
    id: '1', title: 'W', summary: 's',
    epics: [
      { id: '1.1', title: 'E', summary: 's', steps: first },
      { id: '1.2', title: 'F', summary: 's', steps: second },
    ],
  }],
})
const draft = (overrides = {}) => ({
  title: 'Plan the new package', summary: 'S', modules: ['gamma'], effort: { size: 'S' },
  risk: { level: 'low', notes: 'n' }, value: { score: 3, why: 'w' }, acceptance: ['a'], onboarding: 'none',
  ...overrides,
})
const unknownGamma = /unknown module "gamma"/

test('only the exact packages/<module>/** glob declares a package', () => {
  assert.equal(declaredPackage('packages/gamma/**'), 'gamma')
  assert.equal(pendingPackageGlob('gamma'), 'packages/gamma/**')
  for (const glob of ['packages/gamma/*', 'packages/gamma/src/**', 'packages/**', 'packages/*/**', 'src/gamma/**', 'packages/../x/**', 'packages/Gamma/**', ' packages/gamma/**', 42]) {
    assert.equal(declaredPackage(glob), null, String(glob))
  }
  assert.equal(declaredPackage('libs/gamma/**', 'libs'), 'gamma')
})

test('a module an open step is creating is accepted and reported as pending', () => {
  const plan = planWith([creator()], [user()])
  assert.deepEqual(validatePlan(plan, { moduleIds: MODULES }), [])
  assert.deepEqual([...pendingPackages(plan, { moduleIds: MODULES })], [['gamma', { creators: ['1.1.1'], namedBy: ['1.2.1'] }]])
  assert.deepEqual(pendingPackageNotes(plan, { moduleIds: MODULES }), ['pending package "gamma": not in the catalog yet; open step 1.1.1 declares packages/gamma/**; named by 1.2.1'])
  for (const status of ['in_progress', 'incomplete']) assert.deepEqual(validatePlan(planWith([creator({ status })], [user()]), { moduleIds: MODULES }), [])
})

test('a module no open step declares is unknown', () => {
  assert.match(validatePlan(planWith([openStep()], [user()]), { moduleIds: MODULES }).join('\n'), unknownGamma)
  for (const extra of ['packages/gamma/src/**', 'packages/*/**', 'packages/gamm/**']) {
    assert.match(validatePlan(planWith([creator({ scope: { extra } })], [user()]), { moduleIds: MODULES }).join('\n'), unknownGamma, extra)
  }
  assert.deepEqual(pendingPackageNotes(planWith([openStep()], [user()]), { moduleIds: MODULES }), [])
})

test('a package is unknown again once its creating step is complete or removed', () => {
  const done = creator({ status: 'complete', completedAt: '2026-12-04', evidence: ['x'] })
  assert.match(validatePlan(planWith([done], [user()]), { moduleIds: MODULES, pathExists: () => true }).join('\n'), unknownGamma)
  assert.match(validatePlan(planWith([openStep({ id: '1.1.2' })], [user()]), { moduleIds: MODULES }).join('\n'), unknownGamma)
  assert.equal(pendingPackages(planWith([done], [user()]), { moduleIds: MODULES }).size, 0)
})

test('a package that is already in the catalog is not pending', () => {
  const plan = planWith([creator()], [user()])
  assert.equal(pendingPackages(plan, { moduleIds: [...MODULES, 'gamma'] }).size, 0)
  assert.deepEqual(validatePlan(plan, { moduleIds: [...MODULES, 'gamma'] }), [])
})

test('plan add accepts a step naming a pending package, or creating it itself', () => {
  const plan = planWith([creator()], [openStep({ id: '1.2.1' })])
  assert.deepEqual(prepareStep(plan, '1.2', draft(), { moduleIds: MODULES }).problems, [])
  const alone = planWith([openStep()], [openStep({ id: '1.2.1' })])
  assert.match(prepareStep(alone, '1.2', draft(), { moduleIds: MODULES }).problems.join('\n'), unknownGamma)
  const self = draft({ scope: { extra: ['packages/gamma/**'] } })
  assert.deepEqual(prepareStep(alone, '1.2', self, { moduleIds: MODULES }).problems, [])
})

test('plan set and plan remove refuse to leave a step naming a package nothing creates', () => {
  const plan = planWith([creator(), openStep({ id: '1.1.2' })], [user()])
  assert.match(prepareSet(plan, '1.1.1', { scope: null }, { moduleIds: MODULES }).problems.join('\n'), unknownGamma)
  assert.deepEqual(prepareSet(plan, '1.1.1', { title: 'Renamed' }, { moduleIds: MODULES }).problems, [])
  assert.match(prepareRemove(plan, '1.1.1', { moduleIds: MODULES }).problems.join('\n'), unknownGamma)
  assert.deepEqual(prepareRemove(plan, '1.1.2', { moduleIds: MODULES }).problems, [])
  assert.deepEqual(prepareRemove(plan, '1.1.1').problems, [])
})
