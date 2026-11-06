import test from 'node:test'
import assert from 'node:assert/strict'

import { LTI_ENV_PROMPTS, LTI_KEY_SET_PATH, LTI_ROTATION, ltiSetupAdapter } from './lti-adapter.js'
import { getNextSetupPrompt } from './catalog-adapter.js'
import { answerSetupPrompt, assessSetupReadiness, createSetupRun, installSetupModules, selectSetupModule, setModuleConfiguration } from './setup-run.js'

const AT = '2026-11-06T10:00:00Z'
const ANSWERS = {
  lti_lms_product: 'canvas',
  lti_issuer: 'https://canvas.instructure.com',
  lti_client_id: '10000000000001',
  lti_deployment_ids: '1:abc123, 2:def456',
  lti_authorization_endpoint: 'https://sso.canvaslms.com/api/lti/authorize_redirect',
  lti_token_endpoint: 'https://sso.canvaslms.com/login/oauth2/token',
  lti_jwks_uri: 'https://sso.canvaslms.com/api/lti/security/jwks',
  lti_tool_key_id: 'tool-2026-11',
  lti_tool_private_key_reference: 'vault://northstar/lti/tool-private-key',
  lti_registrations_file: '/etc/highered/lti-registrations.json',
  lti_client_secret_issued: 'no',
  lti_email_trust: 'off',
}
const fresh = () => selectSetupModule(createSetupRun({ selectedModules: ['lti'], createdAt: AT }), { moduleId: 'lti' }).run
const answer = (run, promptId, value) => {
  const result = answerSetupPrompt(run, { promptId, value, at: AT })
  assert.deepEqual(result.errors, [], promptId)
  return result.run
}
const answered = (answers = ANSWERS) => Object.entries(answers).reduce((run, [promptId, value]) => answer(run, promptId, value), fresh())
const configured = (answers) => {
  const run = answered(answers)
  return setModuleConfiguration(run, { moduleId: 'lti', config: ltiSetupAdapter.buildConfig(run), at: AT }).run
}

test('setup asks for the LMS, its registration, the tool key and the registrations file, then whether there is a client secret', () => {
  let run = fresh()
  const asked = []
  for (let prompt = getNextSetupPrompt(run, [ltiSetupAdapter]); prompt; prompt = getNextSetupPrompt(run, [ltiSetupAdapter])) {
    asked.push(prompt.id)
    run = answer(run, prompt.id, ANSWERS[prompt.id])
  }
  assert.deepEqual(asked, ['lti_lms_product', 'lti_issuer', 'lti_client_id', 'lti_deployment_ids', 'lti_authorization_endpoint', 'lti_token_endpoint', 'lti_jwks_uri', 'lti_tool_key_id', 'lti_tool_private_key_reference', 'lti_registrations_file', 'lti_client_secret_issued', 'lti_email_trust'])
})

test('a client secret reference is asked for only when the LMS issued a secret', () => {
  const withSecret = answer(answered({ ...ANSWERS, lti_client_secret_issued: undefined }), 'lti_client_secret_issued', 'yes')
  assert.deepEqual(ltiSetupAdapter.getPrompts(withSecret).map((prompt) => prompt.id), ['lti_client_secret_reference'])
  assert.deepEqual(ltiSetupAdapter.getPrompts(answered()), [])
})

test('installing records the registration, the key id and vault references only, with how each credential is rotated', () => {
  let run = configured({ ...ANSWERS, lti_client_secret_issued: 'yes', lti_client_secret_reference: 'vault://northstar/lti/client-secret' })
  run = assessSetupReadiness(run, { adapters: [ltiSetupAdapter], at: AT }).run
  const installed = installSetupModules(run, { adapters: [ltiSetupAdapter], at: AT })
  assert.deepEqual(installed.errors, [])
  const { resources } = installed.run.moduleInstallations.lti
  assert.equal(resources.connectionState, 'configured_not_activated')
  assert.deepEqual(resources.registration.deploymentIds, ['1:abc123', '2:def456'])
  assert.equal(resources.toolKeyId, 'tool-2026-11')
  assert.equal(resources.keySetPath, LTI_KEY_SET_PATH)
  assert.deepEqual(resources.credentialReferences, { PLATFORM_LTI_TOOL_PRIVATE_KEY: 'vault://northstar/lti/tool-private-key', LTI_CLIENT_SECRET: 'vault://northstar/lti/client-secret' })
  assert.deepEqual(Object.keys(resources.rotationGuide).sort(), ['LTI_CLIENT_SECRET', 'PLATFORM_LTI_TOOL_PRIVATE_KEY'])
  assert.match(resources.rotationGuide.PLATFORM_LTI_TOOL_PRIVATE_KEY, /NEW key id/)
  assert.match(LTI_ROTATION.PLATFORM_LTI_TOOL_PRIVATE_KEY, /seven days/)
  assert.deepEqual(resources.envKeys, ['PLATFORM_LTI_TOOL_PRIVATE_KEY', 'PLATFORM_LTI_TOOL_KEY_ID', 'PLATFORM_LTI_REGISTRATIONS_FILE'])
  assert.equal(JSON.stringify(installed.run).includes('BEGIN'), false)
})

test('without a client secret only the tool key is recorded', () => {
  const { resources } = ltiSetupAdapter.install(configured())
  assert.deepEqual(Object.keys(resources.credentialReferences), ['PLATFORM_LTI_TOOL_PRIVATE_KEY'])
  assert.deepEqual(Object.keys(resources.rotationGuide), ['PLATFORM_LTI_TOOL_PRIVATE_KEY'])
})

test('a registration that is not https, has credentials in it or no deployment is refused', () => {
  for (const [bad, pattern] of [
    [{ lti_issuer: 'http://canvas.instructure.com' }, /issuer/i],
    [{ lti_token_endpoint: 'https://user:pw@sso.canvaslms.com/token' }, /tokenEndpoint/i],
    [{ lti_jwks_uri: 'ftp://sso.canvaslms.com/jwks' }, /jwksUri/i],
    [{ lti_deployment_ids: ' , ' }, /deployment/i],
    [{ lti_tool_key_id: 'bad id!' }, /key id/],
    [{ lti_registrations_file: '/etc/highered/lti.txt' }, /\.json/],
  ]) {
    const findings = ltiSetupAdapter.validate(configured({ ...ANSWERS, ...bad }))
    assert.ok(findings.some((finding) => pattern.test(finding)), JSON.stringify(bad) + ' -> ' + JSON.stringify(findings))
    assert.deepEqual(ltiSetupAdapter.install(configured({ ...ANSWERS, ...bad })).resources, undefined)
  }
})

test('a raw key or secret is refused where a vault reference belongs, and is never echoed', () => {
  const pem = '-----BEGIN PRIVATE KEY-----MIIEvQIBADANBgkqhkiG9w0BAQEFAASC-----END PRIVATE KEY-----'
  const result = answerSetupPrompt(fresh(), { promptId: 'lti_tool_private_key_reference', value: pem, at: AT })
  assert.ok(result.errors.length > 0)
  assert.equal(JSON.stringify(result).includes('MIIEvQ'), false)
  const findings = ltiSetupAdapter.validate({ answers: {}, moduleConfig: { lti: { ...ltiSetupAdapter.buildConfig(answered()), toolKeyReference: pem } } })
  assert.ok(findings.includes('Tool private key must be a vault reference'))
  assert.equal(JSON.stringify(findings).includes('MIIEvQ'), false)
})

test('rotating the tool key reference blocks readiness until the old key is confirmed destroyed', () => {
  let run = configured()
  run = answer(run, 'lti_tool_private_key_reference', 'vault://northstar/lti/tool-private-key-2')
  assert.ok(ltiSetupAdapter.getPrompts(run).some((prompt) => prompt.id === 'lti_tool_private_key_reference_revoked'))
  assert.ok(ltiSetupAdapter.validate(run).some((finding) => /previous LTI tool private key must be revoked/.test(finding)))
})

test('detection reports key names only', () => {
  const found = ltiSetupAdapter.detect({ env: { PLATFORM_LTI_TOOL_KEY_ID: 'k1', PLATFORM_LTI_TOOL_PRIVATE_KEY: 'never-reported' } })
  assert.deepEqual(found.detections.ltiEnvKeysPresent, ['PLATFORM_LTI_TOOL_PRIVATE_KEY', 'PLATFORM_LTI_TOOL_KEY_ID'])
  assert.equal(JSON.stringify(found).includes('never-reported'), false)
  assert.deepEqual(Object.keys(LTI_ENV_PROMPTS), ['PLATFORM_LTI_TOOL_PRIVATE_KEY', 'PLATFORM_LTI_TOOL_KEY_ID', 'PLATFORM_LTI_REGISTRATIONS_FILE'])
})


test('email trust defaults off; requesting activation requires college domains and ownership controls', () => {
  const off = ltiSetupAdapter.install(configured()).resources
  assert.equal(off.personLinking.emailTrustRequested, false)
  assert.match(off.personLinking.warning, /user-editable/i)
  for (const answers of [
    { lti_email_trust: 'on' },
    { lti_email_trust: 'on', lti_email_domains: 'college.edu', lti_email_ownership: 'no' },
    { lti_email_trust: 'on', lti_email_domains: '*.college.edu', lti_email_ownership: 'yes' },
  ]) assert.ok(ltiSetupAdapter.validate(configured({ ...ANSWERS, ...answers })).length)
  const on = ltiSetupAdapter.install(configured({ ...ANSWERS, lti_email_trust: 'on', lti_email_domains: 'college.edu', lti_email_ownership: 'yes' })).resources
  assert.deepEqual(on.registration.emailDomains, ['college.edu'])
  assert.equal(on.personLinking.emailTrustRequested, true)
  assert.equal(on.connectionState, 'configured_not_activated')
})
