import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, createPublicKey, randomBytes, verify } from 'node:crypto'
import { GOOGLE_EXPECTED_ROLES, GOOGLE_HOSTED_DOMAIN, GOOGLE_REFUSED_LOGINS, GOOGLE_ROLE_MAP, GOOGLE_SEED_PEOPLE, GOOGLE_SEED_RECORDS, GOOGLE_STUDENT_DOMAIN } from './simulated-google.js'
import { GOOGLE_ISSUER, createStubIdentityProvider } from './stub-idp.js'
import { signInFromEnvironment, STUB_CLIENT_ID } from './sign-in-setup.js'

const BASE = 'http://127.0.0.1:8787/v1/platform/stub-idp'
const REDIRECT = 'http://127.0.0.1:8787/v1/platform/auth/callback'
const b64url = (buffer) => Buffer.from(buffer).toString('base64url')
const pkce = () => {
  const verifier = b64url(randomBytes(48))
  return { verifier, challenge: b64url(createHash('sha256').update(verifier).digest()) }
}
const params = (challenge, extra = {}) => ({ client_id: 'c1', redirect_uri: REDIRECT, response_type: 'code', scope: 'openid email profile', state: 'abc', nonce: 'n-1', code_challenge: challenge, code_challenge_method: 'S256', ...extra })
const make = (users = GOOGLE_SEED_PEOPLE) => createStubIdentityProvider({ issuer: GOOGLE_ISSUER, baseUrl: BASE, flavor: 'google', users, clients: [{ clientId: 'c1', redirectUris: [REDIRECT] }] })
const claimsOf = (idToken) => JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString('utf8'))
const exchange = (stub, hint) => {
  const { verifier, challenge } = pkce()
  const authorized = stub.authorize(params(challenge, { login_hint: hint }))
  const code = new URL(authorized.headers.location).searchParams.get('code')
  return stub.token({ grant_type: 'authorization_code', client_id: 'c1', code, redirect_uri: REDIRECT, code_verifier: verifier })
}

test('the token is shaped like Google’s: its issuer, RS256, a person’s email and hosted domain, and no groups', () => {
  const stub = make()
  const result = exchange(stub, 'registrar')
  assert.equal(result.status, 200)
  const [head, body, signature] = result.body.id_token.split('.')
  assert.deepEqual(JSON.parse(Buffer.from(head, 'base64url').toString('utf8')), { alg: 'RS256', kid: stub.jwks().keys[0].kid, typ: 'JWT' })
  const claims = claimsOf(result.body.id_token)
  assert.equal(claims.iss, 'https://accounts.google.com')
  assert.equal(claims.aud, 'c1')
  assert.equal(claims.azp, 'c1')
  assert.equal(claims.email, `rosa.registrar@${GOOGLE_HOSTED_DOMAIN}`)
  assert.equal(claims.email_verified, true)
  assert.equal(claims.hd, GOOGLE_HOSTED_DOMAIN)
  assert.equal(claims.name, 'Rosa Registrar')
  assert.equal(claims.given_name, 'Rosa')
  assert.equal(claims.family_name, 'Registrar')
  assert.match(claims.picture, /^https:\/\//)
  assert.equal(claims.nonce, 'n-1')
  assert.ok(claims.exp > claims.iat)
  assert.equal('groups' in claims, false, 'Google carries no groups')
  const key = createPublicKey({ key: stub.jwks().keys[0], format: 'jwk' })
  assert.equal(verify('sha256', Buffer.from(`${head}.${body}`), key, Buffer.from(signature, 'base64url')), true, 'signed with the key it publishes')
  assert.equal(stub.jwks().keys[0].alg, 'RS256')
  assert.equal(stub.discovery().issuer, GOOGLE_ISSUER)
  assert.deepEqual(stub.discovery().id_token_signing_alg_values_supported, ['RS256'])
  assert.ok(stub.discovery().scopes_supported.includes('email'))
})

test('an unverified address says so in the token, and a person outside the domain carries no hosted domain', () => {
  const stub = make()
  assert.equal(claimsOf(exchange(stub, 'unverified').body.id_token).email_verified, false)
  assert.equal('hd' in claimsOf(exchange(stub, 'visitor').body.id_token), false)
  assert.equal(claimsOf(exchange(stub, 'domain-student').body.id_token).hd, GOOGLE_STUDENT_DOMAIN)
})

test('a login hint names a person by short login or by email address, in any case; an unknown one is refused, not guessed', () => {
  const stub = make()
  const sub = (hint) => claimsOf(exchange(stub, hint).body.id_token).sub
  assert.match(sub('advisor'), /^1\d{20}$/, 'a Google-style number, not a record id')
  const advisor = sub('advisor')
  assert.equal(sub(`SAM.ADVISOR@${GOOGLE_HOSTED_DOMAIN}`), advisor)
  assert.equal(sub(' sam.advisor@northstar.example.edu '), advisor)
  const { challenge } = pkce()
  const unknown = stub.authorize(params(challenge, { login_hint: 'nobody@example.com' }))
  assert.equal(unknown.status, 302)
  assert.equal(new URL(unknown.headers.location).searchParams.get('error'), 'access_denied')
})

test('with no login hint it shows a Google-style chooser listing every person, each link keeping the whole request', () => {
  const stub = make()
  const { challenge } = pkce()
  const page = stub.authorize(params(challenge))
  assert.equal(page.status, 200)
  assert.match(page.headers['content-type'], /^text\/html/)
  assert.match(page.body, /Choose an account/)
  assert.match(page.body, /No real Google account is involved/)
  for (const person of GOOGLE_SEED_PEOPLE) {
    assert.ok(page.body.includes(person.email), person.email)
    assert.ok(page.body.includes(person.name), person.name)
  }
  assert.match(page.body, /MUST BE REFUSED: the address is mapped to a role but Google has not verified it/)
  const links = [...page.body.matchAll(/href="([^"]+)"/g)].map((match) => match[1].replaceAll('&amp;', '&'))
  assert.equal(links.length, GOOGLE_SEED_PEOPLE.length)
  const link = new URL(links.find((item) => item.includes('login_hint=registrar')))
  assert.equal(`${link.origin}${link.pathname}`, `${BASE}/authorize`)
  for (const [name, value] of Object.entries(params(challenge))) assert.equal(link.searchParams.get(name), value, name)
  const followed = stub.authorize(Object.fromEntries(link.searchParams))
  assert.equal(followed.status, 302)
  assert.ok(new URL(followed.headers.location).searchParams.get('code'))
})

test('the chooser escapes everything, carries a strict content-security policy, and only appears for a valid request', () => {
  const evil = [{ login: 'x', sub: 'x1', email: 'a"b@example.com', name: '<script>alert(1)</script>', label: '<img src=x onerror=alert(1)>', emailVerified: true }, ...GOOGLE_SEED_PEOPLE]
  const stub = make(evil)
  const { challenge } = pkce()
  const page = stub.authorize(params(challenge, { state: 'a"><script>alert(2)</script>' }))
  assert.equal(page.status, 200)
  assert.doesNotMatch(page.body, /<(script|img)\b/i, 'no raw tag from a name or a label')
  assert.doesNotMatch(page.body, /"><script/, 'a value cannot break out of an attribute')
  assert.match(page.body, /&lt;img src=x onerror=alert\(1\)&gt;/, 'the label is shown as text, not run')
  assert.match(page.body, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
  const csp = page.headers['content-security-policy']
  assert.match(csp, /default-src 'none'/)
  assert.match(csp, /style-src 'sha256-/)
  assert.doesNotMatch(csp, /unsafe-inline|script-src/)
  assert.equal(page.headers['x-frame-options'], 'DENY')
  // Every validation still comes first: no nonce, no state or an unregistered redirect never reaches the chooser.
  assert.equal(stub.authorize(params(challenge, { nonce: undefined })).status, 302)
  assert.equal(stub.authorize(params(challenge, { state: '' })).status, 302)
  assert.equal(stub.authorize(params(challenge, { redirect_uri: 'https://evil.example.com/cb' })).status, 400)
  assert.equal(stub.authorize(params(challenge, { client_id: 'nope' })).status, 400)
})

test('the people are well formed: unique, on reserved example domains, with no real address or picture', () => {
  assert.equal(new Set(GOOGLE_SEED_PEOPLE.map((person) => person.login)).size, GOOGLE_SEED_PEOPLE.length)
  assert.equal(new Set(GOOGLE_SEED_PEOPLE.map((person) => person.email)).size, GOOGLE_SEED_PEOPLE.length)
  for (const person of GOOGLE_SEED_PEOPLE) {
    assert.match(person.email, /@([a-z.]+\.)?(example\.(edu|com)|gmail\.example)$/, person.email)
    assert.match(person.picture, /\.invalid\//, person.login)
  }
  assert.deepEqual(GOOGLE_REFUSED_LOGINS, ['unverified', 'visitor', 'spoofed', 'norole'])
  const students = GOOGLE_SEED_PEOPLE.filter((person) => GOOGLE_EXPECTED_ROLES[person.login]?.includes('student') && person.login.startsWith('student'))
  assert.deepEqual(GOOGLE_SEED_RECORDS.filter((record) => record.kind === 'student').slice(0, 2).map((record) => record.id), ['S1000001', 'S1000002'], 'the demo students are the first two people in the data')
  assert.equal(students.length, 2)
  for (const person of GOOGLE_SEED_PEOPLE) assert.equal(GOOGLE_SEED_RECORDS.some((record) => record.id === person.sub), false, 'a subject is no one\u2019s record id')
})

test('the role map keys people by verified email, and one person by hosted domain only', () => {
  const noor = GOOGLE_SEED_PEOPLE.find((person) => person.login === 'domain-student')
  assert.equal(noor.email in GOOGLE_ROLE_MAP, false)
  assert.deepEqual(GOOGLE_ROLE_MAP[`domain:${GOOGLE_STUDENT_DOMAIN}`], ['student'])
  assert.deepEqual(GOOGLE_ROLE_MAP[`jo.both@${GOOGLE_HOSTED_DOMAIN}`], ['student', 'advisor'])
  assert.ok(`impostor.registrar@${GOOGLE_HOSTED_DOMAIN}` in GOOGLE_ROLE_MAP, 'the unverified person is mapped on purpose')
})

const BETA_ROLES = ['student', 'advisor', 'registrar', 'student-accounts', 'financial_aid_reviewer', 'aid-director', 'department-admin', 'institution-admin', 'auditor', 'data-steward', 'policy-author', 'policy-reviewer', 'institutional-research', 'executive', 'catalog-manager', 'proxy']

test('the people cover every role the beta screens and policies need', () => {
  const roles = new Set(Object.values(GOOGLE_EXPECTED_ROLES).flat())
  for (const role of BETA_ROLES) assert.ok(roles.has(role), role)
  assert.ok(Object.values(GOOGLE_EXPECTED_ROLES).filter((list) => list.includes('policy-reviewer')).length >= 2, 'a policy change needs two reviewers')
})

const signInAs = async (flow, hint) => {
  const { location, cookies } = flow.signIn.begin({ returnTo: '/workspace', loginHint: hint })
  const provider = flow.stub.authorize(Object.fromEntries(new URL(location).searchParams))
  assert.equal(provider.status, 302, hint)
  return flow.signIn.complete({ query: Object.fromEntries(new URL(provider.headers.location).searchParams), headers: { cookie: cookies[0].split(';')[0] } })
}

test('every person signs in end to end through the real sign-in with exactly the roles the role map gives them', async () => {
  const flow = await signInFromEnvironment({ env: { PLATFORM_OIDC_STUB: 'true' } })
  for (const [login, expected] of Object.entries(GOOGLE_EXPECTED_ROLES)) {
    const done = await signInAs(flow, login)
    assert.equal(done.ok, true, `${login}: ${done.reason}`)
    assert.deepEqual([...done.actor.roles].sort(), [...expected].sort(), login)
    assert.equal(done.actor.id, GOOGLE_SEED_PEOPLE.find((person) => person.login === login).sub, login)
  }
})

test('each person who must be refused is refused and gets no session, even when their address is mapped', async () => {
  const flow = await signInFromEnvironment({ env: { PLATFORM_OIDC_STUB: 'true' } })
  for (const login of GOOGLE_REFUSED_LOGINS) {
    const done = await signInAs(flow, login)
    assert.equal(done.ok, false, login)
    assert.equal(done.session, undefined, `${login} has no session`)
    assert.ok((done.cookies ?? []).every((cookie) => /Max-Age=0/.test(cookie)), `${login} gets no session cookie, only the clearing of the login cookie`)
    assert.equal(done.reason, 'no_mapped_group', login)
  }
})

test('signing in by email address works the same as by short login', async () => {
  const flow = await signInFromEnvironment({ env: { PLATFORM_OIDC_STUB: 'true' } })
  const done = await signInAs(flow, `Ada.Auditor@${GOOGLE_HOSTED_DOMAIN}`)
  assert.equal(done.ok, true)
  assert.deepEqual(done.actor.roles, ['auditor'])
  assert.equal(STUB_CLIENT_ID.length > 0, true)
})
