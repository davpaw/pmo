import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { checkOidc } from './oidc-check.js'
import { createOidcAuthenticator } from './oidc.js'

const ISSUER = 'https://login.college.edu'
const JWKS_URI = 'https://login.college.edu/keys'
const NOW = '2026-10-19T12:00:00.000Z'
const at = Date.parse(NOW) / 1000
const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 })
const JWKS = { keys: [{ ...rsa.publicKey.export({ format: 'jwk' }), kid: 'k1', use: 'sig' }, { kty: 'oct', k: 'c2VjcmV0', kid: 'shared' }] }
const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
const token = (claims = {}) => {
  const head = `${b64({ alg: 'RS256', kid: 'k1' })}.${b64({ iss: ISSUER, aud: 'platform', sub: 'u-1', iat: at - 5, exp: at + 600, groups: ['Registrar Office'], ...claims })}`
  return `${head}.${sign('sha256', Buffer.from(head), rsa.privateKey).toString('base64url')}`
}
const site = ({ discovery = { issuer: ISSUER, jwks_uri: JWKS_URI }, keysStatus = 200 } = {}) => async (url) => {
  if (url.endsWith('/.well-known/openid-configuration')) return { ok: true, status: 200, text: async () => JSON.stringify(discovery) }
  if (url === JWKS_URI) return { ok: keysStatus === 200, status: keysStatus, text: async () => JSON.stringify(JWKS) }
  return { ok: false, status: 404, text: async () => '' }
}
const base = { issuer: ISSUER, audience: 'platform', jwksUri: JWKS_URI, roleMap: { 'Registrar Office': 'registrar' }, now: () => NOW }
const byId = (report, id) => report.checks.filter((item) => item.id === id)

test('a provider that agrees, with a good token, passes every check', async () => {
  const report = await checkOidc({ ...base, fetchImpl: site(), token: token() })
  assert.equal(report.ok, true, JSON.stringify(report))
  assert.match(byId(report, 'keys')[0].message, /1 of 2 published keys are accepted/)
  assert.match(byId(report, 'token')[0].message, /accepted.*registrar/)
})

test('a different issuer in the provider’s description, or a refused key request, fails', async () => {
  const wrongIssuer = await checkOidc({ ...base, fetchImpl: site({ discovery: { issuer: 'https://other.example', jwks_uri: JWKS_URI } }) })
  assert.equal(wrongIssuer.ok, false)
  assert.equal(byId(wrongIssuer, 'discovery')[0].ok, false)
  const noKeys = await checkOidc({ ...base, fetchImpl: site({ keysStatus: 403 }) })
  assert.equal(noKeys.ok, false)
  assert.match(byId(noKeys, 'keys')[0].message, /could not be loaded/)
})

test('bad settings stop at the first check with a plain message', async () => {
  const report = await checkOidc({ ...base, issuer: 'http://login.college.edu', fetchImpl: site() })
  assert.equal(report.ok, false)
  assert.equal(report.checks.length, 1)
  assert.match(report.checks[0].message, /https/)
  assert.equal((await checkOidc({ ...base, roleMap: { X: 'dean-of-everything' }, fetchImpl: site() })).ok, false)
})

test('each reason a token is refused is named, and a token without groups lists only the claim names', async () => {
  for (const [claims, pattern] of [[{ aud: 'other' }, /different audience/], [{ iss: 'https://x.example' }, /issuer/], [{ exp: at - 3600 }, /expired/], [{ groups: ['Nobody'] }, /None of the groups/]]) {
    const report = await checkOidc({ ...base, fetchImpl: site(), token: token(claims) })
    assert.equal(report.ok, false)
    assert.match(byId(report, 'token')[0].message, pattern)
  }
  const noGroups = await checkOidc({ ...base, fetchImpl: site(), token: token({ groups: undefined, email: 'ana@college.edu', _claim_names: { groups: 'src1' } }) })
  const message = byId(noGroups, 'token')[0].message
  assert.match(message, /no "groups" claim/)
  assert.match(message, /too many groups/)
  assert.doesNotMatch(message, /ana@college\.edu|u-1/)
})

test('the report never carries the token or the group names', async () => {
  const given = token()
  const report = JSON.stringify(await checkOidc({ ...base, fetchImpl: site(), token: given }))
  assert.equal(report.includes(given), false)
  assert.equal(report.includes('Registrar Office'), false)
})

test('the platform itself still gives a refused sign-in no reason', () => {
  const auth = createOidcAuthenticator({ ...base, jwks: JWKS })
  assert.equal(auth.authenticate({ authorization: `Bearer ${token({ aud: 'other' })}` }), null)
  assert.deepEqual(auth.inspect({ authorization: `Bearer ${token({ aud: 'other' })}` }), { ok: false, reason: 'audience' })
})
