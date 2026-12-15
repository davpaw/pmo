import test from 'node:test'
import assert from 'node:assert/strict'
import { lmsGradesSetupAdapter as adapter, LMS_GRADES_ENV, isLmsEndpoint } from './lms-grades-adapter.js'
import { createSetupRun, answerSetupPrompt, setModuleConfiguration } from './setup-run.js'

const fresh = () => createSetupRun({ selectedModules: [adapter.id] })
const answer = (run, id, value) => { const next = answerSetupPrompt(run, { promptId: id, value }).run; assert.ok(next, `${id} accepted`); return next }

test('both paths are optional and off by default, and setup then installs nothing from the LMS', () => {
  assert.deepEqual(adapter.getPrompts(fresh()).map((p) => p.id), ['lms_file_enabled', 'lms_api_enabled'])
  assert.deepEqual(adapter.validate(fresh()), [])
  const { resources } = adapter.install(fresh())
  assert.equal(resources.file, null); assert.equal(resources.api, null)
  assert.deepEqual(resources.credentialReferences, {})
})

test('the file path needs the college authorization; the API path records an address and references only', () => {
  let run = answer(fresh(), 'lms_file_enabled', 'yes')
  assert.match(adapter.validate(run).join(' '), /authorization/)
  run = answer(run, 'lms_file_authorized', 'yes')
  run = answer(run, 'lms_api_enabled', 'yes')
  for (const [id, value] of [['lms_api_url', 'https://blackboard.college.edu'], ['lms_api_app_key_reference', 'vault://college/lms/app-key'], ['lms_api_app_secret_reference', 'vault://college/lms/app-secret'], ['lms_api_authorized', 'yes']]) run = answer(run, id, value)
  run = setModuleConfiguration(run, { moduleId: adapter.id, config: adapter.buildConfig(run) }).run
  assert.deepEqual(adapter.validate(run), [])
  const { resources } = adapter.install(run)
  assert.deepEqual(resources.file.entities, ['class_assignments', 'class_grades'])
  assert.deepEqual(resources.credentialReferences, { HIGHERED_LMS_APP_KEY: 'vault://college/lms/app-key', HIGHERED_LMS_APP_SECRET: 'vault://college/lms/app-secret' })
  assert.match(resources.rotationGuide, /revoke the old key and secret/)
  // 8.81.12: each secret is named with its reference and rotation, and what the launcher reads; no value appears anywhere.
  assert.deepEqual(resources.secrets.map((item) => [item.name, item.reference]), [['HIGHERED_LMS_APP_KEY', 'vault://college/lms/app-key'], ['HIGHERED_LMS_APP_SECRET', 'vault://college/lms/app-secret']])
  for (const item of resources.secrets) assert.match(item.rotation, /Create a replacement application key and secret/)
  assert.deepEqual(resources.launcher.reads, ['HIGHERED_LMS_URL', 'HIGHERED_LMS_APP_KEY', 'HIGHERED_LMS_APP_SECRET'])
  assert.equal(resources.launcher.logsValues, false)
  assert.deepEqual(adapter.install(fresh()).resources.secrets, [])
})

test('a raw credential is refused, a replaced one must be confirmed revoked, and an address cannot hold a secret', () => {
  let run = answer(fresh(), 'lms_api_enabled', 'yes')
  assert.equal(answerSetupPrompt(run, { promptId: 'lms_api_app_key_reference', value: 'raw-credential' }).run, null)
  for (const [id, value] of [['lms_api_url', 'https://blackboard.college.edu'], ['lms_api_app_key_reference', 'vault://college/lms/app-key'], ['lms_api_app_secret_reference', 'vault://college/lms/app-secret'], ['lms_api_authorized', 'yes']]) run = answer(run, id, value)
  const rotated = answer(run, 'lms_api_app_key_reference', 'vault://college/lms/app-key2')
  assert.match(adapter.validate(rotated).join(' '), /must be revoked/)
  assert.equal(adapter.getPrompts(rotated).some((p) => p.id.endsWith('_revoked')), true)
  for (const bad of ['http://blackboard.college.edu', 'https://user:pw@blackboard.college.edu', 'https://blackboard.college.edu/?key=abc', 'https://blackboard.college.edu/#x', 'not a url']) assert.equal(isLmsEndpoint(bad), false, bad)
  const testCredential = ['test', 'only', 'credential'].join('-')
  assert.equal(JSON.stringify(adapter.detect({ env: { HIGHERED_LMS_APP_KEY: testCredential } })).includes(testCredential), false)
  assert.deepEqual(adapter.detect({ env: { HIGHERED_LMS_URL: 'x' } }).detections.lmsKeysPresent, ['HIGHERED_LMS_URL'])
  assert.deepEqual([...LMS_GRADES_ENV], ['HIGHERED_LMS_URL', 'HIGHERED_LMS_APP_KEY', 'HIGHERED_LMS_APP_SECRET'])
})
