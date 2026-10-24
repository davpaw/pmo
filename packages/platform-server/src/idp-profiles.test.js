import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { IDP_PROFILES, ROLE_MAP_STYLES, idpProfile } from './idp-profiles.js'
import { OidcConfigError, createOidcAuthenticator } from './oidc.js'
import { signInFromEnvironment } from './sign-in-setup.js'
import { SignInConfigError } from './sign-in.js'

const NOW = '2026-10-22T12:00:00.000Z'
const at = Date.parse(NOW) / 1000
const key = generateKeyPairSync('rsa', { modulusLength: 2048 })
const wrongKey = generateKeyPairSync('rsa', { modulusLength: 2048 })
const JWKS = { keys: [{ ...key.publicKey.export({ format: 'jwk' }), kid: 'k1', use: 'sig' }] }
const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
const token = (claims, signer = key.privateKey) => {
  const head = `${b64({ alg: 'RS256', kid: 'k1', typ: 'JWT' })}.${b64({ iat: at - 30, exp: at + 3600, sub: 'user-77', ...claims })}`
  return `${head}.${sign('sha256', Buffer.from(head), signer).toString('base64url')}`
}
const bearer = (value) => ({ authorization: `Bearer ${value}` })
const AUD = 'highered-web'

/**
 * A realistic token for each provider: the issuer, claim names and values the provider's own documentation shows, and
 * the role map a college would write for it.
 */
const CASES = {
  'entra-id': {
    issuer: 'https://login.microsoftonline.com/0f2a9c1e-3b4d-4e5f-8a6b-7c8d9e0f1a2b/v2.0',
    roleMap: { '6b1c2d3e-4f50-4a61-9b72-8c93d4e5f607': 'registrar' },
    claims: { groups: ['6b1c2d3e-4f50-4a61-9b72-8c93d4e5f607'], tid: '0f2a9c1e-3b4d-4e5f-8a6b-7c8d9e0f1a2b', oid: 'a-guid', preferred_username: 'pat@northstar.edu' },
    unmapped: { groups: ['11111111-2222-3333-4444-555555555555'] },
    roles: ['registrar'],
  },
  adfs: {
    issuer: 'https://adfs.northstar.edu/adfs',
    roleMap: { 'NORTHSTAR\\Registrar Office': 'registrar' },
    claims: { group: ['NORTHSTAR\\Registrar Office', 'NORTHSTAR\\Domain Users'], upn: 'pat@northstar.edu', auth_time: at - 30 },
    unmapped: { group: ['NORTHSTAR\\Domain Users'] },
    roles: ['registrar'],
  },
  okta: {
    issuer: 'https://northstar.okta.com/oauth2/default',
    roleMap: { 'Registrar Office': 'registrar' },
    claims: { groups: ['Everyone', 'Registrar Office'], ver: 1, email: 'pat@northstar.edu' },
    unmapped: { groups: ['Everyone'] },
    roles: ['registrar'],
  },
  keycloak: {
    issuer: 'https://sso.northstar.edu/realms/northstar',
    roleMap: { '/Registrar': 'registrar' },
    claims: { groups: ['/Registrar', '/Staff'], typ: 'ID', preferred_username: 'pat' },
    unmapped: { groups: ['/Staff'] },
    roles: ['registrar'],
  },
  oidc: {
    issuer: 'https://idp.northstar.edu/idp',
    roleMap: { 'cn=registrar,ou=groups,dc=northstar,dc=edu': 'registrar' },
    claims: { groups: ['cn=registrar,ou=groups,dc=northstar,dc=edu'] },
    unmapped: { groups: ['cn=students,ou=groups,dc=northstar,dc=edu'] },
    roles: ['registrar'],
  },
}
const authenticatorFor = (id, overrides = {}) => {
  const profile = idpProfile(id)
  return createOidcAuthenticator({
    issuer: CASES[id].issuer, audience: AUD, jwks: JWKS, roleMap: CASES[id].roleMap, roleMapStyle: profile.roleMapStyle,
    ...(profile.roleClaim ? { roleClaim: profile.roleClaim } : {}), now: () => NOW, ...overrides,
  })
}
const accepted = (id, claims, overrides) => authenticatorFor(id, overrides).inspect(bearer(token({ iss: CASES[id].issuer, aud: AUD, ...claims })))

for (const id of Object.keys(CASES)) {
  test(`${id}: a realistic token is accepted, and the wrong issuer, audience, role claim or key is refused`, () => {
    const good = accepted(id, CASES[id].claims)
    assert.equal(good.ok, true)
    assert.deepEqual(good.actor.roles, CASES[id].roles)
    assert.equal(good.actor.id, 'user-77')
    assert.equal(accepted(id, { ...CASES[id].claims, iss: 'https://evil.example.com' }).reason, 'issuer')
    assert.equal(accepted(id, { ...CASES[id].claims, aud: 'another-app' }).reason, 'audience')
    assert.equal(accepted(id, CASES[id].unmapped).reason, 'no_mapped_group')
    const claimName = idpProfile(id).roleClaim
    const { [claimName]: dropped, ...withoutClaim } = CASES[id].claims
    assert.ok(dropped)
    assert.equal(accepted(id, withoutClaim).reason, 'no_mapped_group')
    assert.equal(authenticatorFor(id).inspect(bearer(token({ iss: CASES[id].issuer, aud: AUD, ...CASES[id].claims }, wrongKey.privateKey))).reason, 'bad_signature')
  })

  test(`${id}: starting from the environment uses the profile's claim and refuses another provider's issuer`, async () => {
    const env = {
      PLATFORM_OIDC_PROVIDER_PROFILE: id, PLATFORM_OIDC_ISSUER: CASES[id].issuer, PLATFORM_OIDC_AUDIENCE: AUD,
      PLATFORM_OIDC_JWKS_URI: 'https://login.northstar.edu/keys', PLATFORM_OIDC_ROLE_MAP_FILE: 'roles.json',
    }
    const started = await signInFromEnvironment({ env, readFile: () => JSON.stringify(CASES[id].roleMap) })
    started.bearer.setKeys(JWKS)
    assert.equal(started.mode, 'provider')
    assert.ok(started.bearer)
    if (id !== 'oidc') await assert.rejects(signInFromEnvironment({ env: { ...env, PLATFORM_OIDC_ISSUER: 'https://accounts.google.com' }, readFile: () => JSON.stringify(CASES[id].roleMap) }), SignInConfigError)
  })
}

test('the role claim can be changed from the profile default', () => {
  const claims = { ...CASES.okta.claims, roles: CASES.okta.claims.groups }
  delete claims.groups
  assert.equal(accepted('okta', claims).reason, 'no_mapped_group')
  assert.equal(accepted('okta', claims, { roleClaim: 'roles' }).ok, true)
})

test('a role map written for another style is refused at startup', () => {
  assert.throws(() => authenticatorFor('entra-id', { roleMap: { 'Registrar Office': 'registrar' } }), OidcConfigError)
  assert.throws(() => authenticatorFor('keycloak', { roleMap: { Registrar: 'registrar' } }), /full group path/)
  assert.throws(() => authenticatorFor('oidc', { roleMapStyle: 'by-vibes' }), OidcConfigError)
})

const GOOGLE_ISSUER = 'https://accounts.google.com'
const googleMap = { 'domain:northstar.edu': 'student', 'Pat.Registrar@northstar.edu': 'registrar' }
const google = (claims) => createOidcAuthenticator({ issuer: GOOGLE_ISSUER, audience: AUD, jwks: JWKS, roleMap: googleMap, roleMapStyle: 'email-or-domain', now: () => NOW })
  .inspect(bearer(token({ iss: GOOGLE_ISSUER, aud: AUD, ...claims })))

test('google-workspace: a verified email or hosted domain maps to roles', () => {
  assert.deepEqual(google({ email: 'pat.registrar@northstar.edu', email_verified: true, hd: 'northstar.edu' }).actor.roles.sort(), ['registrar', 'student'])
  assert.deepEqual(google({ email: 'sam@northstar.edu', email_verified: true, hd: 'northstar.edu' }).actor.roles, ['student'])
  assert.deepEqual(google({ email: 'Pat.Registrar@Northstar.edu', email_verified: true }).actor.roles, ['registrar'])
})

test('google-workspace: an unverified email, a mismatched domain or no email grants nothing', () => {
  assert.equal(google({ email: 'pat.registrar@northstar.edu', email_verified: false, hd: 'northstar.edu' }).reason, 'no_mapped_group')
  assert.equal(google({ email: 'pat.registrar@northstar.edu', email_verified: 'true', hd: 'northstar.edu' }).reason, 'no_mapped_group')
  assert.equal(google({ email: 'pat.registrar@northstar.edu', hd: 'northstar.edu' }).reason, 'no_mapped_group')
  assert.equal(google({ email: 'mallory@gmail.com', email_verified: true, hd: 'northstar.edu' }).reason, 'no_mapped_group')
  assert.equal(google({ email_verified: true, hd: 'northstar.edu' }).reason, 'no_mapped_group')
  assert.equal(google({ email: 'x@northstar.edu.evil.com', email_verified: true, hd: 'northstar.edu' }).reason, 'no_mapped_group')
  assert.equal(google({ groups: ['domain:northstar.edu'], email_verified: true }).reason, 'no_mapped_group')
})

test('the profile list is the expected one, and each profile names a known role-map style', () => {
  assert.deepEqual(IDP_PROFILES.map((profile) => profile.id), ['entra-id', 'adfs', 'okta', 'google-workspace', 'keycloak', 'oidc'])
  for (const profile of IDP_PROFILES) assert.ok(ROLE_MAP_STYLES.includes(profile.roleMapStyle), profile.id)
  assert.deepEqual(
    IDP_PROFILES.map(({ id, roleClaim, roleMapStyle }) => [id, roleClaim, roleMapStyle]),
    [['entra-id', 'groups', 'group-id'], ['adfs', 'group', 'group-name'], ['okta', 'groups', 'group-name'], ['google-workspace', null, 'email-or-domain'], ['keycloak', 'groups', 'group-path'], ['oidc', 'groups', 'group-name']],
  )
  assert.equal(idpProfile('nope'), null)
})
