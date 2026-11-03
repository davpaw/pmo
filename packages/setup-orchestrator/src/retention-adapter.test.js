import test from 'node:test'
import assert from 'node:assert/strict'
import { retentionSetupAdapter as adapter, RETENTION_SCHEDULE_ENV } from './retention-adapter.js'
import { createSetupRun, answerSetupPrompt } from './setup-run.js'
test('retention setup records a file location and approval responsibility without claiming approval', () => {
  let run = createSetupRun({ selectedModules: ['retention'] })
  for (const [promptId, value] of Object.entries({
    retention_schedule_file: '/etc/highered/retention.json',
    retention_approval_authority: 'registrar',
  }))
    run = answerSetupPrompt(run, { promptId, value }).run
  assert.deepEqual(adapter.validate(run), [])
  assert.deepEqual(adapter.getPrompts(run), [])
  const resources = adapter.install(run).resources
  assert.equal(resources.envLocations[RETENTION_SCHEDULE_ENV], '/etc/highered/retention.json')
  assert.equal(resources.connectionState, 'configured_not_verified')
  assert.deepEqual(resources.credentialReferences, {})
  for (const text of [
    'Proposed defaults are not approved',
    'different registrar',
    'Legal holds',
    'new revision',
  ])
    assert.ok(resources.instructions.includes(text), text)
  for (const location of [
    'https://example.test/schedule.json',
    '/etc/schedule\n.json',
    'retention.json',
  ])
    assert.ok(
      adapter.validate({
        answers: { retention_schedule_file: location, retention_approval_authority: 'registrar' },
      }).length,
    )
  const detected = adapter.detect({
    env: { PLATFORM_RETENTION_SCHEDULE_FILE: '/private/location.json' },
  })
  assert.ok(!JSON.stringify(detected).includes('/private/location.json'))
})
