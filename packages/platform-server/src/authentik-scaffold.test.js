import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { generateKeyPairSync, sign } from 'node:crypto'
import { createOidcAuthenticator } from './oidc.js'
import { checkOidc } from './oidc-check.js'
import { idpProfile } from './idp-profiles.js'
import { KNOWN_PLATFORM_ROLES } from './auth.js'

// The local authentik stack (deploy/authentik) is checked here without Docker or a network: the role map it ships,
// the blueprint's groups, and tokens shaped like authentik's.
const read = (name) => fs.readFileSync(new URL(`../../../deploy/authentik/${name}`, import.meta.url), 'utf8')
const ROLE_MAP = JSON.parse(read('roles.json'))
const BLUEPRINT = read('blueprints/highered.yaml')

const ISSUER = 'https://localhost:9443/application/o/highered/'
const JWKS_URI = 'https://localhost:9443/application/o/highered/jwks/'
const AUDIENCE = 'highered-platform'
const NOW = '2026-11-06T12:00:00.000Z'
const at = Date.parse(NOW) / 1000
const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 })
const JWKS = { keys: [{ ...rsa.publicKey.export({ format: 'jwk' }), kid: 'k1', use: 'sig' }] }
const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
const token = (claims = {}) => {
  const head = `${b64({ alg: 'RS256', kid: 'k1', typ: 'JWT' })}.${b64({ iss: ISSUER, aud: AUDIENCE, sub: 'a1b2c3', iat: at - 5, exp: at + 300, email: 'x@northstar.example.edu', email_verified: true, groups: [], ...claims })}`
  return `${head}.${sign('sha256', Buffer.from(head), rsa.privateKey).toString('base64url')}`
}
const fetchImpl = async (url) => (url === JWKS_URI
  ? { ok: true, status: 200, text: async () => JSON.stringify(JWKS) }
  : url.endsWith('/.well-known/openid-configuration')
    ? { ok: true, status: 200, text: async () => JSON.stringify({ issuer: ISSUER, jwks_uri: JWKS_URI }) }
    : { ok: false, status: 404, text: async () => '' })
const authenticator = () => createOidcAuthenticator({ issuer: ISSUER, audience: AUDIENCE, jwksUri: JWKS_URI, roleMap: ROLE_MAP, roleClaim: 'groups', roleMapStyle: 'group-name', jwks: JWKS, now: () => NOW })
const ask = (claims) => authenticator().inspect({ authorization: `Bearer ${token(claims)}` })

test('authentik’s issuer, with its trailing slash, is accepted by the generic oidc profile', () => {
  const profile = idpProfile('oidc')
  assert.equal(profile.issuerPattern.test(ISSUER), true)
  assert.equal(profile.issuerPattern.test(ISSUER.replace(/\/$/, '')), true)
  assert.equal(profile.issuerPattern.test(`${ISSUER}?x=1`), false)
  assert.equal(profile.issuerPattern.test('http://localhost:9000/application/o/highered/'), false)
  assert.equal(profile.roleMapStyle, 'group-name')
  assert.equal(profile.roleClaim, 'groups')
})

test('each authentik group maps to exactly its one platform role, and every role exists', () => {
  for (const [group, roles] of Object.entries(ROLE_MAP)) {
    assert.deepEqual(roles, [group], group)
    assert.ok(KNOWN_PLATFORM_ROLES.includes(roles[0]), `${group} is not a platform role`)
    const verdict = ask({ groups: [group] })
    assert.equal(verdict.ok, true, group)
    assert.deepEqual(verdict.actor.roles, [group])
  }
})

test('a person in several groups gets those roles and no others; a person in none or an unmapped group is refused', () => {
  assert.deepEqual(ask({ groups: ['advisor', 'student', 'authentik Admins'] }).actor.roles.sort(), ['advisor', 'student'])
  assert.deepEqual(ask({ groups: [] }), { ok: false, reason: 'no_mapped_group' })
  assert.deepEqual(ask({ groups: ['authentik Admins'] }), { ok: false, reason: 'no_mapped_group' })
  assert.deepEqual(ask({ groups: undefined }), { ok: false, reason: 'no_mapped_group' })
})

test('a role is never taken from a token claim other than the groups', () => {
  assert.equal(ask({ groups: [], roles: ['institution-admin'], role: 'institution-admin' }).ok, false)
})

test('tokens from another issuer, another audience or a swapped key are refused', () => {
  assert.equal(ask({ groups: ['student'], iss: 'https://localhost:9443/application/o/other/' }).reason, 'issuer')
  assert.equal(ask({ groups: ['student'], iss: 'https://localhost:9443/application/o/highered' }).reason, 'issuer')
  assert.equal(ask({ groups: ['student'], aud: 'another-app' }).reason, 'audience')
  const other = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const head = `${b64({ alg: 'RS256', kid: 'k1' })}.${b64({ iss: ISSUER, aud: AUDIENCE, sub: 'u', iat: at - 5, exp: at + 300, groups: ['student'] })}`
  const forged = `${head}.${sign('sha256', Buffer.from(head), other.privateKey).toString('base64url')}`
  assert.equal(authenticator().inspect({ authorization: `Bearer ${forged}` }).reason, 'bad_signature')
  const hs = `${b64({ alg: 'HS256' })}.${b64({ iss: ISSUER, aud: AUDIENCE, sub: 'u', exp: at + 300, groups: ['student'] })}.AAAA`
  assert.equal(authenticator().inspect({ authorization: `Bearer ${hs}` }).reason, 'algorithm')
})

test('the preflight passes for authentik’s addresses and reports the roles a token maps to', async () => {
  const report = await checkOidc({ issuer: ISSUER, audience: AUDIENCE, jwksUri: JWKS_URI, roleMap: ROLE_MAP, fetchImpl, now: () => NOW, token: token({ groups: ['registrar'] }) })
  assert.equal(report.ok, true, JSON.stringify(report))
  assert.deepEqual(report.checks.find((item) => item.id === 'token').roles, ['registrar'])
  assert.equal((await checkOidc({ issuer: 'http://localhost:9000/application/o/highered/', audience: AUDIENCE, jwksUri: JWKS_URI, roleMap: ROLE_MAP, fetchImpl })).ok, false)
})

test('the blueprint creates a group for every mapped role, signs with a key, and seeds no password', () => {
  for (const group of Object.keys(ROLE_MAP)) assert.match(BLUEPRINT, new RegExp(`identifiers: \\{name: ${group}\\}`), group)
  const blueprintGroups = [...BLUEPRINT.matchAll(/model: authentik_core\.group\n\s+id: group-(\S+)/g)].map((match) => match[1]).sort()
  assert.deepEqual(blueprintGroups, Object.keys(ROLE_MAP).sort())
  assert.match(BLUEPRINT, /client_id: highered-platform/)
  assert.match(BLUEPRINT, /signing_key: !Find \[authentik_crypto\.certificatekeypair/)
  assert.match(BLUEPRINT, /client_type: public/)
  assert.match(BLUEPRINT, /grant_types: \[authorization_code, refresh_token\]/)
  assert.doesNotMatch(BLUEPRINT, /password: (?!!Env )/)
  const seeded = [...BLUEPRINT.matchAll(/username: (\S+)\}/g)].length
  assert.ok(seeded >= 5)
})

test('the compose file pins the image, publishes only on loopback, and holds no secret value', () => {
  const compose = read('docker-compose.yml')
  assert.match(compose, /goauthentik\/server:\d{4}\.\d+\.\d+/)
  assert.doesNotMatch(compose, /:latest/)
  for (const [, binding] of compose.matchAll(/ports: \["([^"]+)"\]/g)) assert.match(binding, /^127\.0\.0\.1:/)
  assert.doesNotMatch(compose, /(SECRET_KEY|PASSWORD|PASS|TOKEN): (?!\$\{)/)
})
