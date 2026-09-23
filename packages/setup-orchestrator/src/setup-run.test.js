import test from 'node:test'
import assert from 'node:assert/strict'

import { catalogSetupAdapter, getNextSetupPrompt } from './catalog-adapter.js'
import { createCatalogImportHandoff } from './catalog-import.js'
import { schedulerSetupAdapter } from './scheduler-adapter.js'
import { createBrowserInstallationRegistry } from './installation-registry.js'
import {
  activateSetupRun,
  answerSetupPrompt,
  assessSetupReadiness,
  beginDetection,
  createBrowserSetupRunStore,
  createSetupRun,
  installSetupModules,
  recordSecretReference,
  setModuleConfiguration,
  selectSetupModule,
} from './setup-run.js'

const answer = (run, promptId, value) => answerSetupPrompt(run, { promptId, value, at: '2026-09-13T10:00:00Z' }).run
const completeCatalogSourceSetup = (run) => {
  run = answer(run, 'catalog_source_transport', 'file')
  run = answer(run, 'catalog_source_reference', 'Registrar Fall 2026 export folder')
  run = answer(run, 'catalog_source_profile', 'registrar_delimited')
  run = answer(run, 'catalog_refresh_cadence', 'termly')
  return answer(run, 'catalog_query_indexing', 'yes')
}

test('Catalog setup progresses one necessary prompt at a time', () => {
  let run = createSetupRun({ createdAt: '2026-09-13T09:00:00Z' })
  assert.equal(getNextSetupPrompt(run).id, 'institution_name')
  run = answer(run, 'institution_name', 'Northstar University')
  assert.equal(getNextSetupPrompt(run).id, 'catalog_start')
  run = answer(run, 'catalog_start', 'import')
  assert.equal(getNextSetupPrompt(run).id, 'catalog_import_format')
  run = answer(run, 'catalog_import_format', 'csv')
  assert.equal(getNextSetupPrompt(run).id, 'catalog_import_source_name')
})

test('run storage persists valid runs and excludes malformed data', () => {
  const values = new Map()
  const storage = { getItem: (key) => values.get(key) || null, setItem: (key, value) => values.set(key, value) }
  const store = createBrowserSetupRunStore(storage)
  const run = createSetupRun({ id: 'setup-1', createdAt: '2026-09-13T09:00:00Z' })
  assert.deepEqual(store.save(run).errors, [])
  assert.equal(store.loadAll()[0].id, 'setup-1')
  values.set('highered-setup-runs-v1', JSON.stringify([{ bad: true }]))
  assert.deepEqual(store.loadAll(), [])
})

test('readiness requires Catalog configuration and explicit activation', () => {
  let run = createSetupRun({ createdAt: '2026-09-13T09:00:00Z' })
  run = beginDetection(run, { detections: { catalogSourceAvailable: true }, at: '2026-09-13T09:01:00Z' })
  run = answer(run, 'institution_name', 'Northstar University')
  run = answer(run, 'catalog_start', 'import')
  run = answer(run, 'catalog_import_format', 'csv')
  run = answer(run, 'catalog_import_source_name', 'Registrar Fall 2026 export')
  run = completeCatalogSourceSetup(run)
  run = answer(run, 'catalog_term', 'Fall 2026')
  run = answer(run, 'program_model', 'nursing')
  run = setModuleConfiguration(run, { moduleId: 'catalog', config: catalogSetupAdapter.buildConfig(run), at: '2026-09-13T09:02:00Z' }).run
  const assessment = assessSetupReadiness(run, { adapters: [catalogSetupAdapter], at: '2026-09-13T09:03:00Z' })
  const installation = installSetupModules(assessment.run, { adapters: [catalogSetupAdapter], at: '2026-09-13T09:04:00Z' })
  const activation = activateSetupRun(installation.run, { at: '2026-09-13T09:05:00Z' })
  assert.deepEqual(assessment.errors, [])
  assert.equal(assessment.run.state, 'ready_to_install')
  assert.equal(installation.run.moduleInstallations.catalog.resources.catalogReleaseState, 'draft')
  assert.equal(activation.run.state, 'active')
  assert.equal(activateSetupRun(run).errors[0], 'setup run must be ready_to_activate before activation')
})

test('activation is refused until every selected module has an installation record', () => {
  const run = { ...createSetupRun(), state: 'ready_to_activate' }
  assert.deepEqual(activateSetupRun(run).errors, ['selected modules are not installed: catalog'])
  assert.deepEqual(installSetupModules(run, { adapters: [catalogSetupAdapter] }).errors, ['setup run must be ready_to_install before installation'])
})

test('an existing catalog source becomes a File Ingestion Manager review handoff, never an automatic import', () => {
  const result = createCatalogImportHandoff({ sourceName: 'Registrar Fall 2026 export', format: 'csv' })
  assert.deepEqual(result.errors, [])
  assert.equal(result.handoff.owner, '@highered/file-ingestion-manager')
  assert.equal(result.handoff.status, 'draft_mapping_review')
  assert.ok(result.handoff.requiredReview.includes('catalog_release_approval'))
})

test('Scheduler is prompted only when a cohort program explicitly opts into workflow handoffs', () => {
  let run = createSetupRun({ createdAt: '2026-09-13T09:00:00Z' })
  run = answer(run, 'institution_name', 'Northstar University')
  run = answer(run, 'catalog_start', 'import')
  run = answer(run, 'catalog_import_format', 'csv')
  run = answer(run, 'catalog_import_source_name', 'Registrar Fall 2026 export')
  run = completeCatalogSourceSetup(run)
  run = answer(run, 'catalog_term', 'Fall 2026')
  run = answer(run, 'program_model', 'nursing')
  assert.equal(getNextSetupPrompt(run).id, 'scheduler_handoff')
  run = answer(run, 'scheduler_handoff', 'connect')
  run = selectSetupModule(run, { moduleId: 'scheduler' }).run
  assert.equal(getNextSetupPrompt(run, [catalogSetupAdapter, schedulerSetupAdapter]).id, 'scheduler_api_base_url')
  run = answer(run, 'scheduler_api_base_url', 'https://scheduler.example.edu')
  run = answer(run, 'scheduler_token_reference', 'vault://northstar/scheduler/token')
  run = setModuleConfiguration(run, { moduleId: 'catalog', config: catalogSetupAdapter.buildConfig(run) }).run
  run = setModuleConfiguration(run, { moduleId: 'scheduler', config: schedulerSetupAdapter.buildConfig(run) }).run
  const assessment = assessSetupReadiness(run, { adapters: [catalogSetupAdapter, schedulerSetupAdapter] })
  assert.deepEqual(assessment.errors, [])
})

test('secret references are stored without retaining secret material', () => {
  const result = recordSecretReference(createSetupRun(), { key: 'scheduler_token', reference: 'vault://highered/scheduler/token' })
  assert.equal(result.run.secretReferences.scheduler_token, 'vault://highered/scheduler/token')
  assert.equal(JSON.stringify(result.run).includes('super-secret-value'), false)
})

test('activation creates a safe, consumable installation descriptor', () => {
  const activeRun = {
    ...createSetupRun({ institution: { name: 'Northstar University' } }),
    state: 'active',
    activatedAt: '2026-09-13T10:00:00Z',
    moduleConfig: { catalog: { firstTerm: 'Fall 2026' } },
    secretReferences: { scheduler_token: 'vault://northstar/scheduler/token' },
    moduleInstallations: { catalog: { state: 'installed', installedAt: '2026-09-13T09:00:00Z', resources: { catalogReleaseState: 'draft' } } },
  }
  const values = new Map()
  const storage = { getItem: (key) => values.get(key) || null, setItem: (key, value) => values.set(key, value) }
  const registry = createBrowserInstallationRegistry(storage)
  assert.deepEqual(registry.recordActivation(activeRun).errors, [])
  assert.equal(registry.getActiveModule('catalog').configuration.firstTerm, 'Fall 2026')
  assert.equal(JSON.stringify(registry.load()).includes('scheduler_token'), false)
})
