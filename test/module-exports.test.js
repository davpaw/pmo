import assert from 'node:assert/strict'
import test from 'node:test'

import { modulePackageRegistry } from '../src/portal-data.js'

await test('finance operations module exports a stable contract', async () => {
  const mod = await import('../packages/finance-operations/src/index.js')
  assert.equal(mod.financeOperationsModule.name, '@highered/finance-operations')
  assert.equal(mod.financeOperationsModule.scope, 'institution')
  assert.ok(Array.isArray(mod.financeOperationsModule.focusAreas))
})

await test('business operations module exports a stable contract', async () => {
  const mod = await import('../packages/business-operations/src/index.js')
  assert.equal(mod.businessOperationsModule.name, '@highered/business-operations')
  assert.equal(mod.businessOperationsModule.scope, 'institution')
  assert.ok(Array.isArray(mod.businessOperationsModule.focusAreas))
})

await test('shared personalization module exports a stable contract', async () => {
  const mod = await import('../packages/shared-personalization/src/index.js')
  assert.equal(mod.sharedPersonalizationModule.name, '@highered/shared-personalization')
  assert.equal(mod.sharedPersonalizationModule.scope, 'shared')
  assert.ok(Array.isArray(mod.sharedPersonalizationModule.themeTokens))
})

await test('file ingestion manager module exports a stable contract', async () => {
  const mod = await import('../packages/file-ingestion-manager/src/index.js')
  assert.equal(mod.fileIngestionManagerModule.name, '@highered/file-ingestion-manager')
  assert.equal(mod.fileIngestionManagerModule.scope, 'institution')
  assert.ok(Array.isArray(mod.fileIngestionManagerModule.supportedFormats))
})

await test('student aid package is part of the package registry', () => {
  const registryNames = modulePackageRegistry.map((item) => item.packageName)
  assert.ok(registryNames.includes('@highered/student-aid'))
})

await test('financial aid eligibility module exports a stable contract', async () => {
  const mod = await import('../packages/aid-eligibility/src/index.js')
  assert.equal(mod.financialAidModule.name, '@highered/aid-eligibility')
  assert.equal(mod.financialAidModule.scope, 'institution')
  assert.ok(Array.isArray(mod.financialAidModule.ruleGroups))
  assert.equal(mod.financialAidModule.needsAssessmentModel, 'institutional_methodology')
  assert.ok(mod.financialAidModule.externalProviders.includes('FAFSA'))
  assert.ok(Array.isArray(mod.financialAidModule.aidTracks))
  assert.ok(mod.financialAidModule.aidTracks.some((track) => track.track === 'traditional_student'))
  assert.ok(mod.financialAidModule.aidTracks.some((track) => track.track === 'cbe'))
})
