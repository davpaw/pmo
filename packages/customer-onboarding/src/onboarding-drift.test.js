import { createHash } from 'node:crypto'
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { onboardingDrift, FEED_TEMPLATES } from './onboarding-drift.js'
import { SETUP_COVERAGE } from './setup-coverage.js'
import { buildOnboardingPlan, renderPlanText } from './plan.js'
import { ENTITIES, API_FEEDS, templateCsv } from './templates.js'
import { DINING_IMPORT_ENVELOPE_SCHEMA } from '../../../src/contracts/dining-imports.js'

// Run each package's public behavior in its own process; no undeclared runtime package dependency.
const setup = JSON.parse(execFileSync(process.execPath, [fileURLToPath(new URL('../../setup-orchestrator/scripts/onboarding-inventory.mjs', import.meta.url))], { encoding: 'utf8' }))
const acceptedEntities = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', `
  import { createImportStore } from './src/data-import.js'
  const store = createImportStore({ storage: { getItem: () => null, setItem() {} } })
  console.log(JSON.stringify(store.entities().map(item => item.entity)))
`], { cwd: fileURLToPath(new URL('../../platform-server/', import.meta.url)), encoding: 'utf8' }))
const check = (overrides = {}) => onboardingDrift({ setup, acceptedEntities, ...overrides })

test('every live setup prompt, credential reference and environment key has explicit plan ownership', () => {
  assert.deepEqual(check(), [])
  const plan = buildOnboardingPlan({ setupModules: Object.keys(setup), scheduler: true, useAIRouter: true })
  const text = renderPlanText(plan)
  for (const [module, inventory] of Object.entries(setup)) {
    const item = plan.steps.find(item => item.id === SETUP_COVERAGE[module].step)
    for (const setting of [...inventory.prompts, ...inventory.environment]) {
      assert.ok(item.settings.includes(setting), `${module}.${setting}`)
      assert.ok(text.includes(setting), `rendered ${setting}`)
    }
  }
})

test('new settings, secrets, adapters, entities and feeds fail with actionable names', () => {
  for (const field of ['prompts', 'environment']) {
    const changed = structuredClone(setup)
    changed.catalog[field].push('unplanned_setting')
    assert.ok(check({ setup: changed }).some(problem => problem.includes('catalog.unplanned_setting')))
  }
  assert.ok(check({ setup: { ...setup, new_adapter: { prompts: ['new_secret_reference'] } } }).some(problem => problem.includes('new_secret_reference')))
  assert.ok(check({ acceptedEntities: [...acceptedEntities, 'unplanned_entity'] }).some(problem => problem.includes('unplanned_entity')))
  assert.ok(check({ acceptedFeeds: [...Object.keys(API_FEEDS), 'unplanned_feed'] }).some(problem => problem.includes('unplanned_feed')))
})

test('removed coverage, invalid keys, missing waves and unexplained exceptions fail', () => {
  const coverage = structuredClone(SETUP_COVERAGE)
  coverage.catalog.step = 'nonexistent'
  assert.ok(check({ coverage }).some(problem => problem.includes('catalog: missing')))
  for (const field of ['key', 'columns', 'wave']) {
    const entities = structuredClone(ENTITIES)
    delete entities.students[field]
    assert.ok(check({ entities }).some(problem => problem.includes('students')))
  }
  const feedTemplates = structuredClone(FEED_TEMPLATES)
  delete feedTemplates.dining_menus.key
  assert.ok(check({ feedTemplates }).some(problem => problem.includes('dining_menus')))
  assert.ok(check({ exceptions: {} }).some(problem => problem.includes('exception needs a reason')))
})

test('API entity inventory and dining import types all have usable templates', () => {
  assert.deepEqual(acceptedEntities.sort(), Object.keys(ENTITIES).sort())
  for (const entity of acceptedEntities) assert.ok(templateCsv(entity).includes(ENTITIES[entity].key[0]))
  assert.deepEqual(Object.values(FEED_TEMPLATES).flatMap(spec => spec.importType || []).sort(), [...DINING_IMPORT_ENVELOPE_SCHEMA.properties.import_type.enum].sort())
})

test('profiles using none of the setup detail retain the complete existing plan', () => {
  // 8.10.16 adds the request-types setup coverage and gives the policy-change unit (8.16.10) its beta entities, sections and enrollments.
  // Reviewed with institution identity as the first setting and environment-only provider mapping (7.5.1); 8.81.10 adds the class_assignments and class_grades LMS entities and the optional lms-grades integration step; 8.46.6 adds the first-card unit to the beta plan (students and id_credentials, no new entity); 8.81.12 extends the lms-grades step with what the platform launcher reads and says; 8.81.6 adds the educator class-roster, grade-finalization and grade-unlock units (sections, enrollments, grades and students, no new entity); 8.27.37 adds the access-report read (students and staff, no new entity).
  const existing = [{}, { scheduler: false, documents: 0, entities: [], feeds: [] }].map(buildOnboardingPlan)
  assert.equal(createHash('sha256').update(JSON.stringify(existing)).digest('hex'), 'ad62b99a6dc27c85fe5b7a63586db53ae2605419eae17214199d061ad37ec741')
  for (const profile of [{}, { scheduler: false, documents: 0, entities: [], feeds: [] }]) {
    assert.deepEqual(buildOnboardingPlan(profile), buildOnboardingPlan({ ...profile, setupModules: [] }))
    assert.equal(buildOnboardingPlan(profile).steps.some(item => item.settings), false)
  }
})
