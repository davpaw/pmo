import test from 'node:test'
import assert from 'node:assert/strict'
import { CAMPUS_TIME_ZONE_ENV, CAMPUS_TIME_ZONE_PROMPTS as P, campusTimeZoneSetupAdapter as adapter } from './campus-time-zone-adapter.js'
import { createSetupRun, answerSetupPrompt, setModuleConfiguration } from './setup-run.js'

const answered = (values) => {
  let run = createSetupRun({ selectedModules: [adapter.id] })
  for (const [promptId, value] of Object.entries(values)) run = answerSetupPrompt(run, { promptId, value }).run
  return setModuleConfiguration(run, { moduleId: adapter.id, config: adapter.buildConfig(run) }).run
}
const GOOD = { [P.zone]: 'America/Chicago', [P.source]: 'Registrar, published academic calendar', [P.confirmed]: 'confirmed' }

test('setup asks for the zone, its source and the registrar confirmation, and nothing else', () => {
  assert.deepEqual(adapter.getPrompts(createSetupRun({ selectedModules: [adapter.id] })).map((p) => p.id), [P.zone, P.source, P.confirmed])
  assert.deepEqual(adapter.getPrompts(answered(GOOD)), [])
})

test('a valid zone, a source and a confirmation install the two public keys, with how to change them and no credential', () => {
  const run = answered(GOOD)
  assert.deepEqual(adapter.validate(run), [])
  const { resources } = adapter.install(run)
  assert.deepEqual(resources.publicSettings, { HIGHERED_CAMPUS_TIME_ZONE: 'America/Chicago', HIGHERED_CAMPUS_TIME_ZONE_SOURCE: 'Registrar, published academic calendar' })
  assert.deepEqual(resources.envKeys, Object.values(CAMPUS_TIME_ZONE_ENV))
  assert.deepEqual(resources.credentialReferences, {})
  assert.equal(resources.connectionState, 'configured_not_activated')
  assert.match(resources.instructions, /To change it, rerun this setup/)
  assert.match(resources.instructions, /no rotation applies/)
})

test('an abbreviation, an offset, an unknown zone, a missing source or an unconfirmed zone is refused', () => {
  for (const zone of ['CST', '-05:00', 'Mars/Phobos', '']) {
    assert.match(adapter.validate(answered({ ...GOOD, [P.zone]: zone })).join(' '), /IANA zone name/, zone)
  }
  assert.match(adapter.validate(answered({ ...GOOD, [P.source]: 'x' })).join(' '), /where the zone comes from/)
  assert.match(adapter.validate(answered({ ...GOOD, [P.confirmed]: undefined })).join(' '), /registrar must confirm/)
  assert.ok(adapter.install(answered({ ...GOOD, [P.zone]: 'CST' })).errors.length)
})

test('detection reports a valid zone in the environment and ignores an invalid one', () => {
  assert.equal(adapter.detect({ env: { HIGHERED_CAMPUS_TIME_ZONE: 'America/Chicago' } }).detections.campusTimeZonePresent, true)
  assert.equal(adapter.detect({ env: { HIGHERED_CAMPUS_TIME_ZONE: 'CST' } }).detections.campusTimeZonePresent, false)
})
