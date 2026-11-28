import test from 'node:test'
import assert from 'node:assert/strict'

import {
  SIGN_IN_CALLBACK_PATH, SIGN_IN_ENV_PROMPTS, SIGN_IN_LOCAL_AUTHENTIK, SIGN_IN_LOCAL_ONLY_ENV_KEYS, SIGN_IN_ROTATION, SIGN_IN_SIMULATOR, signInSetupAdapter,
} from './sign-in-adapter.js'
import { idpProfile } from './idp-profiles.js'
import { getNextSetupPrompt } from './catalog-adapter.js'
import { answerSetupPrompt, assessSetupReadiness, createSetupRun, installSetupModules, selectSetupModule, setModuleConfiguration } from './setup-run.js'

const AT = '2026-10-21T10:00:00Z'
const ANSWERS = {
  experience_api_url: 'https://platform.northstar.edu',
  sign_in_provider_profile: 'okta',
  sign_in_issuer: 'https://northstar.okta.com/oauth2/default',
  sign_in_role_claim: 'groups',
  sign_in_client_id: 'highered-web',
  sign_in_redirect_uri: `https://platform.northstar.edu${SIGN_IN_CALLBACK_PATH}`,
  sign_in_client_secret_issued: 'yes',
  sign_in_client_secret_reference: 'vault://northstar/sign-in/client-secret',
  sign_in_session_secret_reference: 'vault://northstar/sign-in/session-secret',
  sign_in_idle_seconds: '1800',
  sign_in_max_seconds: '28800',
}
const fresh = () => selectSetupModule(createSetupRun({ selectedModules: ['sign-in'], createdAt: AT }), { moduleId: 'sign-in' }).run
const answer = (run, promptId, value) => {
  const result = answerSetupPrompt(run, { promptId, value, at: AT })
  assert.deepEqual(result.errors, [], promptId)
  return result.run
}
const answered = (answers = ANSWERS) => Object.entries(answers).reduce((run, [promptId, value]) => answer(run, promptId, value), fresh())

test('setup asks for the provider, its issuer and role claim, the client, the return address, whether there is a client secret, and the session secret, in that order', () => {
  let run = fresh()
  const asked = []
  for (let prompt = getNextSetupPrompt(run, [signInSetupAdapter]); prompt; prompt = getNextSetupPrompt(run, [signInSetupAdapter])) {
    asked.push(prompt.id)
    run = answer(run, prompt.id, ANSWERS[prompt.id])
  }
  assert.deepEqual(asked, ['sign_in_provider_profile', 'sign_in_issuer', 'sign_in_role_claim', 'sign_in_client_id', 'sign_in_redirect_uri', 'sign_in_client_secret_issued', 'sign_in_client_secret_reference', 'sign_in_session_secret_reference', 'sign_in_idle_seconds', 'sign_in_max_seconds', 'experience_api_url'])
})

test('a public client is never asked for a client secret', () => {
  let run = fresh()
  for (const id of ['sign_in_provider_profile', 'sign_in_issuer', 'sign_in_role_claim', 'sign_in_client_id', 'sign_in_redirect_uri']) run = answer(run, id, ANSWERS[id])
  run = answer(run, 'sign_in_client_secret_issued', 'no')
  assert.deepEqual(signInSetupAdapter.getPrompts(run).map((prompt) => prompt.id), ['sign_in_session_secret_reference', 'sign_in_idle_seconds', 'sign_in_max_seconds', 'experience_api_url'])
  run = answer(run, 'sign_in_session_secret_reference', ANSWERS.sign_in_session_secret_reference)
  run = setModuleConfiguration(run, { moduleId: 'sign-in', config: signInSetupAdapter.buildConfig(run), at: AT }).run
  assert.deepEqual(signInSetupAdapter.validate(run), [])
  const { resources } = signInSetupAdapter.install(run)
  assert.deepEqual(Object.keys(resources.credentialReferences), ['PLATFORM_SESSION_SECRET'])
  assert.deepEqual(resources.envKeys, ['PLATFORM_OIDC_PROVIDER_PROFILE', 'PLATFORM_OIDC_ISSUER', 'PLATFORM_OIDC_ROLE_CLAIM', 'PLATFORM_OIDC_CLIENT_ID', 'PLATFORM_OIDC_REDIRECT_URI', 'PLATFORM_SESSION_SECRET', 'PLATFORM_SESSION_IDLE_SECONDS', 'PLATFORM_SESSION_MAX_SECONDS'])
})

test('installing records references and a rotation note for each credential, and names every setting', () => {
  let run = setModuleConfiguration(answered(), { moduleId: 'sign-in', config: signInSetupAdapter.buildConfig(answered()), at: AT }).run
  run = assessSetupReadiness(run, { adapters: [signInSetupAdapter], at: AT }).run
  const installed = installSetupModules(run, { adapters: [signInSetupAdapter], at: AT })
  assert.deepEqual(installed.errors, [])
  const { resources } = installed.run.moduleInstallations['sign-in']
  assert.equal(resources.connectionState, 'configured_not_activated')
  assert.deepEqual(resources.credentialReferences, {
    PLATFORM_SESSION_SECRET: 'vault://northstar/sign-in/session-secret',
    PLATFORM_OIDC_CLIENT_SECRET: 'vault://northstar/sign-in/client-secret',
  })
  assert.deepEqual(resources.rotationGuide, SIGN_IN_ROTATION)
  assert.deepEqual([...resources.envKeys].sort(), Object.keys(SIGN_IN_ENV_PROMPTS).sort())
  assert.deepEqual(resources.localOnlyEnvKeys, ['PLATFORM_OIDC_STUB'])
  assert.equal(JSON.stringify(installed.run).includes('session-secret-value'), false)
})

test('a raw secret is refused and never echoed', () => {
  const raw = 'f3a9c1d5e7b24680a1b2c3d4e5f60718293a4b5c6d7e8f90'
  for (const promptId of ['sign_in_client_secret_reference', 'sign_in_session_secret_reference', 'sign_in_idle_seconds', 'sign_in_max_seconds']) {
    const result = answerSetupPrompt(fresh(), { promptId, value: raw, at: AT })
    assert.equal(result.run, null, promptId)
    assert.equal(JSON.stringify(result).includes(raw), false, 'the refusal does not repeat the value')
  }
  assert.equal(answerSetupPrompt(fresh(), { promptId: 'sign_in_session_secret_reference', value: 'my-session-secret', at: AT }).run, null, 'not a vault reference')
})

test('the return address must be the platform callback over https', () => {
  const bad = ['http://platform.northstar.edu/v1/platform/auth/callback', 'https://platform.northstar.edu/', 'https://platform.northstar.edu/v1/platform/auth/callback?x=1',
    'https://user:pw@platform.northstar.edu/v1/platform/auth/callback', 'https://platform.northstar.edu/v1/platform/auth/callback#f', 'platform.northstar.edu']
  for (const uri of bad) {
    const run = answered({ ...ANSWERS, sign_in_redirect_uri: uri })
    assert.match(signInSetupAdapter.validate(run).join(' '), /Return address/, uri)
  }
  assert.deepEqual(signInSetupAdapter.validate(answered()), [])
  assert.match(signInSetupAdapter.validate(answered({ ...ANSWERS, sign_in_client_id: 'has space' })).join(' '), /Client id/)
})

test('replacing the session secret asks for the old one to be retired before the connection is ready', () => {
  let run = answered()
  run = answer(run, 'sign_in_session_secret_reference', 'vault://northstar/sign-in/session-secret-2')
  assert.equal(signInSetupAdapter.getPrompts(run)[0].id, 'sign_in_session_secret_reference_revoked')
  assert.match(signInSetupAdapter.validate(run).join(' '), /previous session signing secret must be revoked/)
  run = answer(run, 'sign_in_session_secret_reference_revoked', 'yes')
  assert.deepEqual(signInSetupAdapter.validate(run), [])
})

test('detection reports key names only, and warns when the local stand-in provider is on', () => {
  const quiet = signInSetupAdapter.detect({ env: { PLATFORM_OIDC_CLIENT_ID: 'x', PLATFORM_SESSION_SECRET: 'never-reported' } })
  assert.deepEqual(quiet.detections, { signInEnvKeysPresent: ['PLATFORM_OIDC_CLIENT_ID', 'PLATFORM_SESSION_SECRET'], signInStubOn: false })
  assert.equal(JSON.stringify(quiet).includes('never-reported'), false)
  assert.deepEqual(quiet.suggestions, [])
  const stub = signInSetupAdapter.detect({ env: { [SIGN_IN_LOCAL_ONLY_ENV_KEYS[0]]: 'true' } })
  assert.equal(stub.detections.signInStubOn, true)
  assert.match(stub.suggestions[0], /developer machine and acceptance tests only/)
})

const configured = (answers) => {
  const run = answered(answers)
  return setModuleConfiguration(run, { moduleId: 'sign-in', config: signInSetupAdapter.buildConfig(run), at: AT }).run
}

test('every supported provider is offered, and the installation record keeps the choice, issuer, claim and role-map style', () => {
  const prompt = signInSetupAdapter.getPrompts(fresh())[0]
  assert.deepEqual(prompt.options.map((option) => option.value), ['entra-id', 'adfs', 'okta', 'google-workspace', 'keycloak', 'oidc'])
  const { resources } = signInSetupAdapter.install(configured())
  assert.equal(resources.providerProfile, 'okta')
  assert.equal(resources.issuer, ANSWERS.sign_in_issuer)
  assert.equal(resources.roleClaim, 'groups')
  assert.equal(resources.roleMapStyle, 'group-name')
})

test('each profile accepts its own issuer and refuses another provider’s', () => {
  const ISSUERS = {
    'entra-id': 'https://login.microsoftonline.com/0f2a9c1e-3b4d-4e5f-8a6b-7c8d9e0f1a2b/v2.0',
    adfs: 'https://adfs.northstar.edu/adfs',
    okta: 'https://northstar.okta.com/oauth2/default',
    'google-workspace': 'https://accounts.google.com',
    keycloak: 'https://sso.northstar.edu/realms/northstar',
    oidc: 'https://idp.northstar.edu',
  }
  for (const [profile, issuer] of Object.entries(ISSUERS)) {
    const own = configured({ ...ANSWERS, sign_in_provider_profile: profile, sign_in_issuer: issuer })
    assert.deepEqual(signInSetupAdapter.validate(own), [], profile)
    for (const [other, foreign] of profile === 'oidc' ? [] : Object.entries(ISSUERS)) {
      if (other === 'oidc' || other === profile) continue
      assert.match(signInSetupAdapter.validate(configured({ ...ANSWERS, sign_in_provider_profile: profile, sign_in_issuer: foreign })).join(' '), /issuer address/, `${profile} with ${other}`)
    }
  }
  assert.match(signInSetupAdapter.validate(configured({ ...ANSWERS, sign_in_issuer: 'http://northstar.okta.com' })).join(' '), /issuer address/)
})

test('an unknown profile is refused and nothing is installed', () => {
  const run = configured({ ...ANSWERS, sign_in_provider_profile: 'netscape' })
  assert.match(signInSetupAdapter.validate(run).join(' '), /supported identity providers/)
  assert.ok(signInSetupAdapter.install(run).errors.length)
})

test('Google Workspace has no role claim to ask for, and keys its role map by verified email or domain', () => {
  const answers = { ...ANSWERS, sign_in_provider_profile: 'google-workspace', sign_in_issuer: 'https://accounts.google.com' }
  delete answers.sign_in_role_claim
  const run = answered(answers)
  assert.ok(!signInSetupAdapter.getPrompts(run).some((prompt) => prompt.id === 'sign_in_role_claim'))
  const configuredRun = configured(answers)
  assert.deepEqual(signInSetupAdapter.validate(configuredRun), [])
  const { resources } = signInSetupAdapter.install(configuredRun)
  assert.equal(resources.roleMapStyle, 'email-or-domain')
  assert.equal(resources.roleClaim, null)
  assert.ok(!resources.envKeys.includes('PLATFORM_OIDC_ROLE_CLAIM'))
})

test('a role claim that is not a claim name is refused', () => {
  assert.match(signInSetupAdapter.validate(configured({ ...ANSWERS, sign_in_role_claim: 'groups; drop' })).join(' '), /Role claim/)
})

test('the installation says how to start the simulated Google sign-in and how to replace it at delivery, and never records it as a deployment setting', () => {
  const run = configured()
  const { resources } = signInSetupAdapter.install(run)
  assert.deepEqual(resources.simulator, { ...SIGN_IN_SIMULATOR, values: { ...SIGN_IN_SIMULATOR.values } })
  assert.equal(resources.simulator.env, 'PLATFORM_OIDC_STUB')
  assert.deepEqual(Object.keys(resources.simulator.values).sort(), ['generic', 'google', 'true'])
  assert.match(resources.simulator.swapAtDelivery, /Unset PLATFORM_OIDC_STUB/)
  assert.match(resources.simulator.swapAtDelivery, /google-workspace/)
  assert.deepEqual(resources.localOnlyEnvKeys, ['PLATFORM_OIDC_STUB'])
  assert.equal(resources.envKeys.includes('PLATFORM_OIDC_STUB'), false, 'a developer-machine setting is not a deployment key')
})

test('detecting the simulator says it is the simulated Google sign-in and is to be replaced at delivery', () => {
  const found = signInSetupAdapter.detect({ env: { PLATFORM_OIDC_STUB: 'true' } })
  assert.equal(found.detections.signInStubOn, true)
  assert.match(found.suggestions.join(' '), /simulated Google sign-in/)
  assert.match(found.suggestions.join(' '), /replace it with the college/)
})

test('setup records the enforced idle and absolute limits plus offboarding and rotation instructions', () => {
  const run = configured({ ...ANSWERS, sign_in_idle_seconds: '900', sign_in_max_seconds: '14400' })
  const { resources } = signInSetupAdapter.install(run)
  assert.deepEqual(resources.sessionLimits, { idleSeconds: 900, maxSeconds: 14400 })
  for (const term of ['auth/revoke', 'personId', 'refresh tokens', 'new vault reference', 'after the cutoff', 'never use an email']) assert.ok(resources.sessionSecurityRoutine.toLowerCase().includes(term.toLowerCase()), term)
  for (const values of [{ sign_in_idle_seconds: '0' }, { sign_in_max_seconds: '600' }, { sign_in_max_seconds: '999999999' }, { sign_in_idle_seconds: 'NaN' }]) assert.ok(signInSetupAdapter.validate({ answers: { ...ANSWERS, ...values } }).length)
})

test('the local authentik stack is recorded with references to nothing but how each secret is made and rotated', () => {
  const run = configured()
  const { resources } = signInSetupAdapter.install(run)
  assert.equal(resources.localAuthentik.profile, 'oidc')
  assert.deepEqual(resources.localAuthentikEnvKeys, ['AUTHENTIK_SECRET_KEY', 'AUTHENTIK_PG_PASS', 'AUTHENTIK_BOOTSTRAP_PASSWORD', 'AUTHENTIK_BOOTSTRAP_TOKEN', 'AUTHENTIK_SEED_PASSWORD'])
  for (const [key, how] of Object.entries(resources.localAuthentik.secrets)) assert.match(how, /\.env\.local/, key)
  assert.match(resources.localAuthentik.swapAtDelivery, /Never deploy/)
  assert.ok(idpProfile(SIGN_IN_LOCAL_AUTHENTIK.profile).issuerPattern.test(SIGN_IN_LOCAL_AUTHENTIK.issuer))
  assert.deepEqual(resources.localOnlyEnvKeys, ['PLATFORM_OIDC_STUB'])
})


test('experience configuration uses HTTPS and never accepts credentials in the URL', () => {
  assert.equal(signInSetupAdapter.buildConfig(answered()).experienceApiUrl, 'https://platform.northstar.edu')
  for (const url of ['http://college.example', 'https://user:pass@college.example', 'https://college.example?token=value']) {
    assert.match(signInSetupAdapter.validate(answered({ ...ANSWERS, experience_api_url: url })).join(' '), /Experience API address/)
  }
  const offline = answered({ ...ANSWERS, experience_api_url: '' })
  assert.equal(signInSetupAdapter.getPrompts(offline).some(prompt => prompt.id === 'experience_api_url'), false)
  assert.equal(signInSetupAdapter.install(offline).resources.experience.apiUrl, '')
})
