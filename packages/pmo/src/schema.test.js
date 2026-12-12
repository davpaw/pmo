import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateGuardrails, validatePlan, compareIds } from './schema.js'
import { resolvePlanRenames, validateModuleRenames } from './renames.js'

const ROOT = fileURLToPath(new URL('../../..', import.meta.url))
const read = (path) => JSON.parse(readFileSync(join(ROOT, path), 'utf8'))
const exists = (path) => existsSync(join(ROOT, path))
const packageIds = ['root-app', ...readdirSync(join(ROOT, 'packages'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)]

const openStep = (overrides = {}) => ({
  id: '1.1.1', title: 'T', summary: 'S', status: 'incomplete', modules: ['alpha'],
  effort: { size: 'M' }, risk: { level: 'low', notes: 'n' }, value: { score: 3, why: 'w' }, acceptance: ['a'],
  onboarding: 'none',
  ...overrides,
})
const planWith = (...steps) => ({ workstreams: [{ id: '1', title: 'W', summary: 's', epics: [{ id: '1.1', title: 'E', summary: 's', steps }] }] })

test('the real plan, guardrails and evidence paths are valid', () => {
  // A host that renamed modules keeps its history; validate it through the rename table.
  const { moduleRenames } = read('packages/pmo/data/project.json')
  assert.deepEqual(validateModuleRenames(moduleRenames, { moduleIds: packageIds }), [])
  assert.deepEqual(validatePlan(resolvePlanRenames(read('packages/pmo/data/plan.json'), moduleRenames), { moduleIds: packageIds, pathExists: exists }), [])
  assert.deepEqual(validateGuardrails(read('packages/pmo/data/guardrails.json'), { pathExists: exists }), [])
})

test('an open step needs effort, risk, value and acceptance criteria', () => {
  const problems = validatePlan(planWith({ id: '1.1.1', title: 'T', summary: 'S', status: 'incomplete', modules: ['alpha'] }))
  const text = problems.join('\n')
  for (const word of ['effort.size', 'risk needs', 'value needs', 'acceptance']) assert.match(text, new RegExp(word))
  assert.deepEqual(validatePlan(planWith(openStep())), [])
})

test('onboarding is none, config or data, and an open step must have it', () => {
  for (const value of ['none', 'config', 'data']) {
    const step = openStep({ onboarding: value, modules: ['setup-orchestrator', 'customer-onboarding'], scope: { crossModuleReason: 'both' } })
    assert.deepEqual(validatePlan(planWith(step)), [], value)
  }
  assert.match(validatePlan(planWith(openStep({ onboarding: 'some' }))).join('\n'), /step 1\.1\.1: onboarding must be one of none, config, data/)
  const { onboarding, ...without } = openStep()
  assert.equal(onboarding, 'none')
  assert.match(validatePlan(planWith(without)).join('\n'), /step 1\.1\.1: onboarding must be one of/)
  const done = { id: '1.1.1', title: 'T', summary: 'S', status: 'complete', modules: ['alpha'], evidence: ['x'] }
  assert.deepEqual(validatePlan(planWith(done), { pathExists: () => true }), [])
})

test('config or data needs setup-orchestrator and customer-onboarding, unless a reason says why not', () => {
  const both = ['setup-orchestrator', 'customer-onboarding']
  for (const onboarding of ['config', 'data']) {
    const text = validatePlan(planWith(openStep({ onboarding }))).join('\n')
    assert.match(text, /step 1\.1\.1: onboarding is .*setup-orchestrator and customer-onboarding/)
    const one = validatePlan(planWith(openStep({ onboarding, modules: ['alpha', 'setup-orchestrator'], scope: { crossModuleReason: 'r' } }))).join('\n')
    assert.match(one, /modules must include customer-onboarding, or/)
    assert.doesNotMatch(one, /setup-orchestrator, or|setup-orchestrator and/)
    assert.deepEqual(validatePlan(planWith(openStep({ onboarding, modules: ['alpha', ...both], scope: { crossModuleReason: 'r' } }))), [])
    assert.deepEqual(validatePlan(planWith(openStep({ onboarding, scope: { onboardingReason: 'Step 4.4.8 covers it.' } }))), [])
  }
  assert.deepEqual(validatePlan(planWith(openStep({ onboarding: 'none' }))), [])
  assert.match(validatePlan(planWith(openStep({ onboarding: 'config', scope: { onboardingReason: '  ' } }))).join('\n'), /onboardingReason must be a non-empty string/)
})

test('a complete step needs evidence that exists', () => {
  const done = { id: '1.1.1', title: 'T', summary: 'S', status: 'complete', modules: ['alpha'] }
  assert.match(validatePlan(planWith(done)).join('\n'), /needs evidence/)
  assert.match(validatePlan(planWith({ ...done, evidence: ['nope/missing.js'] }), { pathExists: () => false }).join('\n'), /evidence path not found/)
  assert.deepEqual(validatePlan(planWith({ ...done, evidence: ['x'] }), { pathExists: () => true }), [])
})

test('multi-module steps must justify crossing modules', () => {
  assert.match(validatePlan(planWith(openStep({ modules: ['alpha', 'beta'] }))).join('\n'), /crossModuleReason/)
  assert.deepEqual(validatePlan(planWith(openStep({ modules: ['alpha', 'beta'], scope: { crossModuleReason: 'both change together' } }))), [])
})

test('non-blocking questions need a default; unknown modules are reported', () => {
  const question = { id: 'q', ask: 'a', why: 'w', blocking: false }
  assert.match(validatePlan(planWith(openStep({ questions: [question] }))).join('\n'), /needs a default/)
  assert.deepEqual(validatePlan(planWith(openStep({ questions: [{ ...question, default: 'd' }] }))), [])
  assert.match(validatePlan(planWith(openStep()), { moduleIds: ['beta'] }).join('\n'), /unknown module "alpha"/)
})

test('dependency problems: unknown targets, cycles and complete-before-dependency', () => {
  const a = openStep({ id: '1.1.1', dependsOn: ['1.1.2'] })
  const b = openStep({ id: '1.1.2', dependsOn: ['1.1.1'] })
  assert.match(validatePlan(planWith(a, b)).join('\n'), /dependency cycle/)
  assert.match(validatePlan(planWith(openStep({ dependsOn: ['9.9.9'] }))).join('\n'), /unknown step 9\.9\.9/)
  const done = { id: '1.1.2', title: 'T', summary: 'S', status: 'complete', evidence: ['x'], dependsOn: ['1.1.1'] }
  assert.match(validatePlan(planWith(openStep(), done), { pathExists: () => true }).join('\n'), /is complete but depends on 1\.1\.1/)
})

test('ids are numeric, nested and unique', () => {
  assert.match(validatePlan(planWith(openStep({ id: '2.1.1' }))).join('\n'), /must start with "1\.1\."/)
  assert.match(validatePlan(planWith(openStep(), openStep())).join('\n'), /duplicate id 1\.1\.1/)
  assert.deepEqual(['2.10.1', '2.2.1', '1.9.9'].sort(compareIds), ['1.9.9', '2.2.1', '2.10.1'])
})

test('dates and nested environment fields are validated before briefing', () => {
  for (const env of [{ keys: 123 }, { required: ['TOKEN'], keys: [] }, { services: 'database' }, { ports: [99999] }]) assert.ok(validatePlan(planWith(openStep({ env }))).length)
  for (const date of ['not-a-date', '2026-02-30', '2026-2-3']) assert.ok(validatePlan(planWith(openStep({ completedAt: date }))).length)
})

test('serial is an optional lowercase group name', () => {
  assert.deepEqual(validatePlan(planWith(openStep({ serial: 'kernel-css' })), { moduleIds: ['alpha'] }), [])
  assert.deepEqual(validatePlan(planWith(openStep()), { moduleIds: ['alpha'] }), [])
  for (const bad of ['', 'Kernel', 'a b', '-x', 7, ['x']]) {
    assert.ok(validatePlan(planWith(openStep({ serial: bad })), { moduleIds: ['alpha'] }).some((p) => /serial must be a group name/.test(p)), `rejects ${JSON.stringify(bad)}`)
  }
})
