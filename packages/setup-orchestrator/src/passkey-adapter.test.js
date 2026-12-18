import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

import { PASSKEY_DEFAULTS, PASSKEY_ENV_PROMPTS, PASSKEY_PROMPTS, PASSKEY_ROTATION, passkeySetupAdapter } from './passkey-adapter.js'
import { SIGN_IN_CALLBACK_PATH } from './sign-in-adapter.js'
import { answerSetupPrompt, createSetupRun, selectSetupModule, setModuleConfiguration } from './setup-run.js'

const AT = '2026-12-18T10:00:00Z'
const SIGN_IN = {
  experience_api_url: 'https://platform.northstar.edu',
  sign_in_provider_profile: 'okta',
  sign_in_issuer: 'https://northstar.okta.com/oauth2/default',
  sign_in_role_claim: 'groups',
  sign_in_client_id: 'highered-web',
  sign_in_redirect_uri: `https://login.northstar.edu${SIGN_IN_CALLBACK_PATH}`,
  sign_in_client_secret_issued: 'no',
  sign_in_session_secret_reference: 'vault://northstar/sign-in/session-secret',
  sign_in_idle_seconds: '1800',
  sign_in_max_seconds: '28800',
}
const PASSKEYS = {
  passkey_enabled: 'yes',
  passkey_rp_id: 'northstar.edu',
  passkey_origins: 'https://login.northstar.edu',
  passkey_rp_name: 'Northstar College',
  passkey_recent_login_seconds: '600',
  passkey_relogin_days: '30',
  passkey_existing: 'no',
}
const answer = (run, promptId, value) => {
  const result = answerSetupPrompt(run, { promptId, value, at: AT })
  assert.deepEqual(result.errors, [], promptId)
  return result.run
}
const build = (answers = {}, { modules = ['sign-in', 'passkeys'], signIn = SIGN_IN } = {}) => {
  let run = createSetupRun({ selectedModules: modules, createdAt: AT })
  for (const moduleId of modules) run = selectSetupModule(run, { moduleId }).run
  for (const [id, value] of Object.entries({ ...signIn, ...answers })) run = answer(run, id, value)
  return run
}
const findings = (answers, options) => passkeySetupAdapter.validate(build({ ...PASSKEYS, ...answers }, options)).join(' | ')

test('setup asks only whether to turn face unlock on, until the answer is yes', () => {
  let run = build({}, { modules: ['passkeys'], signIn: {} })
  assert.deepEqual(passkeySetupAdapter.getPrompts(run).map((prompt) => prompt.id), ['passkey_enabled'])
  run = answer(run, 'passkey_enabled', 'no')
  assert.deepEqual(passkeySetupAdapter.getPrompts(run), [])
  assert.deepEqual(passkeySetupAdapter.validate(run), [], 'off needs nothing else, not even sign-in')
  const { resources } = passkeySetupAdapter.install(run)
  assert.equal(resources.enabled, false)
  assert.deepEqual(resources.envKeys, [])
})

test('with yes, setup asks for the id, origins, name, the two windows and whether people already use it, in that order', () => {
  let run = build({ passkey_enabled: 'yes' }, { modules: ['passkeys'], signIn: {} })
  const asked = []
  for (let prompts = passkeySetupAdapter.getPrompts(run); prompts.length; prompts = passkeySetupAdapter.getPrompts(run)) {
    asked.push(prompts[0].id)
    run = answer(run, prompts[0].id, prompts[0].required === false ? '' : PASSKEYS[prompts[0].id])
    assert.ok(asked.length < 20)
  }
  assert.deepEqual(asked, ['passkey_rp_id', 'passkey_origins', 'passkey_rp_name', 'passkey_recent_login_seconds', 'passkey_relogin_days', 'passkey_existing'])
})

test('a complete, valid setup installs the five public settings and no credential', () => {
  const run = setModuleConfiguration(build(PASSKEYS), { moduleId: 'passkeys', config: passkeySetupAdapter.buildConfig(build(PASSKEYS)), at: AT }).run
  assert.deepEqual(passkeySetupAdapter.validate(run), [])
  const { resources, errors } = passkeySetupAdapter.install(run)
  assert.equal(errors, undefined)
  assert.deepEqual(resources.publicSettings, {
    PLATFORM_PASSKEY_RP_ID: 'northstar.edu', PLATFORM_PASSKEY_ORIGINS: 'https://login.northstar.edu', PLATFORM_PASSKEY_RP_NAME: 'Northstar College',
    PLATFORM_PASSKEY_RECENT_LOGIN_SECONDS: '600', PLATFORM_PASSKEY_RELOGIN_DAYS: '30',
  })
  assert.deepEqual(resources.credentialReferences, {}, 'nothing here is a credential')
  assert.deepEqual(resources.envKeys, Object.keys(PASSKEY_ENV_PROMPTS))
  assert.match(resources.rotationGuide.passkeys, /no shared secret to rotate/)
  assert.match(PASSKEY_ROTATION, /Changing the relying-party id makes every enrolled passkey unusable/)
  assert.ok(!JSON.stringify(resources).includes('vault://'), 'no vault reference is recorded')
  // the defaults are the platform's
  const defaults = passkeySetupAdapter.buildConfig(build({ ...PASSKEYS, passkey_rp_name: '' }))
  assert.equal(defaults.rpName, PASSKEY_DEFAULTS.rpName)
})

test('face unlock is refused until the college sign-in is set up', () => {
  assert.match(findings({}, { modules: ['passkeys'], signIn: {} }), /sign-in set up first \(browser sign-in is not part of this setup\)/)
  const half = { ...SIGN_IN }
  delete half.sign_in_session_secret_reference
  assert.match(findings({}, { signIn: half }), /sign-in set up first/)
  assert.ok(passkeySetupAdapter.install(build(PASSKEYS, { modules: ['passkeys'], signIn: {} })).errors.length)
  assert.equal(findings({}), '', 'with sign-in set up it is accepted')
})

test('the relying-party id must be the college domain, and every origin must be https on it', () => {
  for (const id of ['', 'localhost', 'https://northstar.edu', 'northstar.edu/login', 'North Star.edu', '10.0.0.5', 'northstar', '-a.edu']) assert.match(findings({ passkey_rp_id: id }), /relying-party id must be/, JSON.stringify(id))
  for (const origins of ['http://login.northstar.edu', 'https://login.northstar.edu/path', 'https://evil.example', 'https://northstar.edu.evil.example', 'login.northstar.edu', 'https://user:pw@login.northstar.edu'])
    assert.match(findings({ passkey_origins: origins }), /Each origin must be an https origin/, origins)
  assert.match(findings({ passkey_origins: '' }), /at least one https origin/)
  // the subdomain, the bare domain, and several together
  assert.equal(findings({ passkey_origins: 'https://northstar.edu,https://login.northstar.edu' }), '')
  // the origin that serves the sign-in return address must be listed
  assert.match(findings({ passkey_origins: 'https://northstar.edu' }), /origin of the sign-in return address \(https:\/\/login\.northstar\.edu\)/)
})

test('the two windows, the display name and the confirmation for a changed id are checked', () => {
  for (const seconds of ['59', '3601', 'ten', '', '1.5', '-1']) assert.match(findings({ passkey_recent_login_seconds: seconds }), /60 to 3600 whole seconds/, seconds)
  for (const days of ['0', '366', 'x', '', '2.5']) assert.match(findings({ passkey_relogin_days: days }), /1 to 365 whole days/, days)
  assert.match(findings({ passkey_rp_name: 'x'.repeat(61) }), /at most 60 characters/)
  assert.match(findings({ passkey_rp_name: '<b>' }), /at most 60 characters/)
  // people already use it, under another id: needs the explicit confirmation
  const changed = { passkey_existing: 'yes', passkey_previous_rp_id: 'old.northstar.edu' }
  assert.match(findings(changed), /changes from old\.northstar\.edu to northstar\.edu: every enrolled passkey stops working/)
  assert.match(findings({ ...changed, passkey_rp_id_change_confirmed: 'not_confirmed' }), /stops working/)
  assert.equal(findings({ ...changed, passkey_rp_id_change_confirmed: 'confirmed' }), '')
  const same = { passkey_existing: 'yes', passkey_previous_rp_id: 'northstar.edu', passkey_rp_id_change_confirmed: 'not_confirmed' }
  assert.equal(findings(same), '', 'the same id is not a change')
  assert.match(findings({ passkey_existing: 'yes', passkey_previous_rp_id: 'Not A Domain', passkey_rp_id_change_confirmed: 'confirmed' }), /existing passkeys use/)
  const run = build({ ...PASSKEYS, ...changed, passkey_rp_id_change_confirmed: 'confirmed' })
  assert.equal(passkeySetupAdapter.install(run).resources.rpIdChangeConfirmed, true)
  assert.deepEqual(passkeySetupAdapter.getPrompts(build({ ...PASSKEYS, passkey_existing: 'yes' })).map((prompt) => prompt.id), ['passkey_previous_rp_id', 'passkey_rp_id_change_confirmed'])
})

test('detection reports names only and never a value', () => {
  const found = passkeySetupAdapter.detect({ env: { PLATFORM_PASSKEY_RP_ID: 'secret-looking.example', PLATFORM_PASSKEY_RELOGIN_DAYS: '30' } })
  assert.deepEqual(found.detections.passkeyEnvKeysPresent, ['PLATFORM_PASSKEY_RP_ID', 'PLATFORM_PASSKEY_RELOGIN_DAYS'])
  assert.ok(!JSON.stringify(found).includes('secret-looking'))
  assert.match(passkeySetupAdapter.detect({ env: { PLATFORM_PASSKEY_ORIGINS: 'https://x' } }).suggestions[0], /PLATFORM_PASSKEY_RP_ID is not/)
  assert.deepEqual(passkeySetupAdapter.detect({ env: {} }).suggestions, [])
})

test('the environment names are the ones the platform server reads', () => {
  const server = fs.readFileSync(new URL('../../platform-server/src/passkeys.js', import.meta.url), 'utf8')
  for (const name of Object.keys(PASSKEY_ENV_PROMPTS)) assert.ok(server.includes(`'${name}'`), `${name} is read by platform-server/src/passkeys.js`)
  // and the defaults agree with the server's
  assert.match(server, new RegExp(`recentLoginSeconds: ${PASSKEY_DEFAULTS.recentLoginSeconds}, reloginDays: ${PASSKEY_DEFAULTS.reloginDays}`))
  assert.deepEqual(Object.keys(PASSKEY_PROMPTS).length, 9)
})
