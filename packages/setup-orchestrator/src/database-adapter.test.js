import test from 'node:test'
import assert from 'node:assert/strict'

import { DATABASE_MIGRATE_COMMAND, DATABASE_ROTATION, databaseSetupAdapter } from './database-adapter.js'
import { getNextSetupPrompt } from './catalog-adapter.js'
import { answerSetupPrompt, assessSetupReadiness, createSetupRun, installSetupModules, selectSetupModule, setModuleConfiguration } from './setup-run.js'

const AT = '2026-10-23T10:00:00Z'
const ANSWERS = { database_credential_reference: 'vault://northstar/platform/database-url', database_migrated: 'yes' }
const fresh = () => selectSetupModule(createSetupRun({ selectedModules: ['database'], createdAt: AT }), { moduleId: 'database' }).run
const answer = (run, promptId, value) => {
  const result = answerSetupPrompt(run, { promptId, value, at: AT })
  assert.deepEqual(result.errors, [], promptId)
  return result.run
}
const answered = (answers = ANSWERS) => Object.entries(answers).reduce((run, [id, value]) => answer(run, id, value), fresh())
const configure = (run) => setModuleConfiguration(run, { moduleId: 'database', config: databaseSetupAdapter.buildConfig(run), at: AT }).run

test('setup asks for the connection reference, then whether the migrations have been run', () => {
  let run = fresh()
  const asked = []
  for (let prompt = getNextSetupPrompt(run, [databaseSetupAdapter]); prompt; prompt = getNextSetupPrompt(run, [databaseSetupAdapter])) {
    asked.push(prompt.id)
    run = answer(run, prompt.id, ANSWERS[prompt.id])
  }
  assert.deepEqual(asked, ['database_credential_reference', 'database_migrated'])
})

test('installing records a reference and how it is replaced, names the setting, and says what happens without it', () => {
  let run = configure(answered())
  run = assessSetupReadiness(run, { adapters: [databaseSetupAdapter], at: AT }).run
  const installed = installSetupModules(run, { adapters: [databaseSetupAdapter], at: AT })
  assert.deepEqual(installed.errors, [])
  const { resources } = installed.run.moduleInstallations.database
  assert.equal(resources.connectionState, 'configured_not_activated')
  assert.deepEqual(resources.credentialReferences, { HIGHERED_DATABASE_URL: 'vault://northstar/platform/database-url' })
  assert.deepEqual(resources.envKeys, ['HIGHERED_DATABASE_URL'])
  assert.deepEqual(resources.rotationGuide, DATABASE_ROTATION)
  assert.equal(resources.migrationCommand, DATABASE_MIGRATE_COMMAND)
  assert.match(resources.whenUnset, /file store/)
  assert.match(resources.startBehaviour, /refuses to start/)
})

test('a connection string is refused and never echoed, whether it is a URL or a bare password', () => {
  for (const raw of ['postgres://app:s3cret-pass@db.northstar.edu:5432/platform', 'postgresql://u:p@h/db', 'f3a9c1d5e7b24680a1b2c3d4e5f60718293a4b5c6d7e8f90']) {
    const result = answerSetupPrompt(fresh(), { promptId: 'database_credential_reference', value: raw, at: AT })
    assert.equal(result.run, null, raw)
    assert.equal(JSON.stringify(result).includes('s3cret-pass'), false)
    assert.equal(JSON.stringify(result).includes(raw), false)
  }
})

test('the connection is not ready until the migrations have been run', () => {
  const run = configure(answered({ ...ANSWERS, database_migrated: 'no' }))
  assert.match(databaseSetupAdapter.validate(run).join(' '), /platform:migrate/)
  assert.ok(databaseSetupAdapter.install(run).errors.length)
})

test('a new reference is a rotation, and the old connection must be confirmed dropped', () => {
  let run = answered()
  run = answer(run, 'database_credential_reference', 'vault://northstar/platform/database-url-2')
  assert.ok(databaseSetupAdapter.getPrompts(run).some((prompt) => prompt.id.endsWith('_revoked')))
  assert.match(databaseSetupAdapter.validate(configure(run)).join(' '), /must be revoked/)
})

test('demonstration detection records only on/off and flags production and database conflicts', () => {
  for (const value of [undefined, 'false', 'arbitrary-private-value', 'true', ' TRUE ']) {
    const on = String(value).trim().toLowerCase() === 'true'
    for (const env of [{}, { NODE_ENV: 'production' }, { HIGHERED_DATABASE_URL: 'postgres://private:password@host/db' }]) {
      const result = databaseSetupAdapter.detect({ env: { ...env, PLATFORM_DEMONSTRATION_DATA: value } })
      assert.equal(result.detections.demonstrationData, on ? 'on' : 'off')
      assert.equal(JSON.stringify(result).includes('private'), false)
      assert.equal(result.suggestions.some((s) => /must be unset/.test(s)), on && Object.keys(env).length > 0)
      const run = { ...configure(answered()), detections: result.detections }
      assert.equal(databaseSetupAdapter.validate(run).some((s) => /PLATFORM_DEMONSTRATION_DATA/.test(s)), on)
      if (on) assert.ok(databaseSetupAdapter.install(run).errors.length)
    }
  }
})

test('installation lists the local-only switch and records how to unset it at delivery', () => {
  const { resources } = databaseSetupAdapter.install(configure(answered()))
  assert.deepEqual(resources.localOnlyEnvKeys, ['PLATFORM_DEMONSTRATION_DATA'])
  assert.equal(resources.demonstrationData, 'off')
  assert.equal(resources.envKeys.includes('PLATFORM_DEMONSTRATION_DATA'), false)
  assert.match(resources.demonstration.swapAtDelivery, /Unset PLATFORM_DEMONSTRATION_DATA/)
  assert.match(resources.demonstration.swapAtDelivery, /npm run platform:serve/)
})

test('local demonstration detection is allowed until production or a database is configured', () => {
  const local = databaseSetupAdapter.detect({ env: { PLATFORM_DEMONSTRATION_DATA: 'true' } })
  const run = { ...fresh(), detections: local.detections }
  assert.equal(databaseSetupAdapter.validate(run).some((s) => /PLATFORM_DEMONSTRATION_DATA/.test(s)), false)
  const production = databaseSetupAdapter.detect({ env: { PLATFORM_DEMONSTRATION_DATA: 'true', NODE_ENV: 'production' } })
  assert.match(databaseSetupAdapter.validate({ ...run, detections: production.detections }).join(' '), /unset in production/)
  const database = databaseSetupAdapter.detect({ env: { PLATFORM_DEMONSTRATION_DATA: 'true', HIGHERED_DATABASE_URL: 'private' } })
  assert.match(databaseSetupAdapter.validate({ ...run, detections: database.detections }).join(' '), /unset when a database/)
})
