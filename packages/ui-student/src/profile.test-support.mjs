import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import https from 'node:https'
import { generateKeyPairSync, sign } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import net from 'node:net'

export const freeProfilePort = () => new Promise(resolve => { const server = net.createServer().listen(0, '127.0.0.1', () => { const port = server.address().port; server.close(() => resolve(port)) }) })
export const profileServer = async (t, origin = '') => {
  const root = fileURLToPath(new URL('../../../', import.meta.url)), dir = await mkdtemp(join(tmpdir(), 'student-profile-'))
  const port = await freeProfilePort(), url = `http://127.0.0.1:${port}`
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1', '-keyout', join(dir, 'private.pem'), '-out', join(dir, 'ca.pem')], { stdio: 'ignore' })
  const keys = generateKeyPairSync('rsa', { modulusLength: 2048 }), jwk = { ...keys.publicKey.export({ format: 'jwk' }), kid: 'profile-fixture', alg: 'RS256', use: 'sig' }
  const idp = https.createServer({ key: readFileSync(join(dir, 'private.pem')), cert: readFileSync(join(dir, 'ca.pem')) }, (_request, response) => { response.setHeader('content-type', 'application/json'); response.end(JSON.stringify({ keys: [jwk] })) })
  await new Promise(resolve => idp.listen(0, '127.0.0.1', resolve))
  const issuer = `https://127.0.0.1:${idp.address().port}`
  const roles = { 'student-full': 'student', 'student-limited': 'student', 'registrar-demo': 'registrar', 'admin-demo': 'institution-admin', 'steward-demo': 'data-steward', 'access-reviewer':'policy-reviewer' }
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url')
  const tokens = Object.fromEntries(Object.entries(roles).map(([id, role]) => {
    const now = Math.floor(Date.now() / 1000), content = `${encode({ alg: 'RS256', kid: jwk.kid })}.${encode({ iss: issuer, aud: 'profile-fixture', sub: id, email: `${id}@example.test`, email_verified: true, groups: [role], iat: now, exp: now + 900, amr: ['mfa'], auth_time: now })}`
    return [id, `${content}.${sign('RSA-SHA256', Buffer.from(content), keys.privateKey).toString('base64url')}`]
  }))
  // Explicit environment and disabled dotenv: never read a developer's private configuration.
  const child = spawn(process.execPath, ['--import', 'data:text/javascript,process.loadEnvFile=()=>{}', 'scripts/serve-platform.mjs'], { cwd: root, env: { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: 'test', NODE_EXTRA_CA_CERTS: join(dir, 'ca.pem'), PLATFORM_HOST: '127.0.0.1', PLATFORM_PORT: String(port), PLATFORM_DATA_DIR: dir, PLATFORM_DEV_TOKENS: 'false', PLATFORM_DEMONSTRATION_DATA: 'false', PLATFORM_ORIGINS: origin, PLATFORM_OIDC_PROVIDER_PROFILE: 'oidc', PLATFORM_OIDC_ISSUER: issuer, PLATFORM_OIDC_AUDIENCE: 'profile-fixture', PLATFORM_OIDC_JWKS_URI: `${issuer}/jwks`, PLATFORM_OIDC_ROLE_MAP_JSON: JSON.stringify(Object.fromEntries(Object.values(roles).map(role => [role, role]))) }, stdio: ['ignore', 'pipe', 'pipe'] })
  child.stdout.on('data', () => {}); child.stderr.on('data', () => {})
  const exited = new Promise(resolve => child.once('exit', resolve))
  t.after(async () => { if (child.exitCode === null) child.kill(); await exited; await new Promise(resolve => { idp.closeAllConnections(); idp.close(resolve) }); await rm(dir, { recursive: true, force: true }) })
  const until = Date.now() + 30000
  while (true) { assert.ok(child.exitCode === null && Date.now() < until, 'Isolated profile server starts'); try { if ((await fetch(`${url}/v1/platform/health`)).status === 200) break } catch { /* startup */ } await new Promise(resolve => setTimeout(resolve, 50)) }
  const call = async (actor, path, method = 'GET', body) => {
    const response = await fetch(`${url}${path}`, { method, headers: { authorization: `Bearer ${tokens[actor]}`, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) })
    return { status: response.status, body: await response.json() }
  }
  const accessPolicy=JSON.parse(readFileSync(join(root,'packages/platform-server/src/access-policy.test-fixture.json'),'utf8'))
  const accessDraft=await call('admin-demo','/v1/platform/access-policy/drafts','POST',{policy:accessPolicy,changeNote:'Explicit synthetic profile fixture access.'})
  assert.equal(accessDraft.status,201,JSON.stringify(accessDraft.body));const access=accessDraft.body.draft
  assert.equal((await call('access-reviewer',`/v1/platform/access-policy/drafts/${access.id}/review`,'POST',{expectedRevision:access.revision,rationale:'Independently reviewed profile regression access.'})).status,200)
  assert.equal((await call('admin-demo',`/v1/platform/access-policy/drafts/${access.id}/publish`,'POST',{expectedRevision:access.revision})).status,200)
  const publish = async (entity, rows) => {
    const staged = await call('admin-demo', '/v1/platform/imports', 'POST', { entity, rows }); assert.equal(staged.status, 201)
    const reviewed = await call('steward-demo', `/v1/platform/imports/${staged.body.import.id}/publish`, 'POST', { rationale: 'Independent review of synthetic profile test records.' }); assert.equal(reviewed.status, 200)
  }
  await publish('terms', [{ term_code: 'F26', name: 'Fall 2026', start_date: '2026-08-24', end_date: '2026-12-18' }])
  await publish('programs', [{ program_code: 'CS', title: 'Computing' }])
  await publish('staff', Object.entries(roles).filter(([, role]) => role !== 'student').map(([id, role]) => ({ staff_id: id, name: `Synthetic ${id}`, email: `${id}@example.test`, role })))
  await publish('students', ['student-full', 'student-limited'].map(id => ({ student_id: id, first_name: 'Synthetic', last_name: id, email: `${id}@example.test`, program_code: 'CS', term_code: 'F26', status: 'active' })))
  return { url, tokens, call }
}
