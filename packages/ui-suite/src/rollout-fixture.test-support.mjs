/** Local acceptance college. Credentials are generated per run; production code verifies every OIDC token. */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import net from 'node:net'
import https from 'node:https'
import { spawn, execFileSync } from 'node:child_process'
import { generateKeyPairSync, sign } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { suiteModules } from './suite.js'
export const root = fileURLToPath(new URL('../../../', import.meta.url))
export const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
export async function until(check, label, timeout = 20000) {
  const end = Date.now() + timeout
  while (Date.now() < end) { const value = await check(); if (value) return value; await delay(40) }
  throw Error(`Timed out: ${label}`)
}
export const freePort = () => new Promise(resolve => { const server = net.createServer().listen(0, '127.0.0.1', () => { const port = server.address().port; server.close(() => resolve(port)) }) })
export async function rolloutFixture(t, { demonstration = false, browserOrigin = '', requestSpacingMs = 0 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-suite-rollout-'))
  let child, idp, stopped = false
  t.after(async () => {
    if (stopped) return
    stopped = true
    if (child?.pid) {
      const signal = value => { try { process.kill(-child.pid, value) } catch (error) { if (error.code !== 'ESRCH') throw error } }
      const ended = child.exitCode !== null || child.signalCode !== null ? Promise.resolve() : new Promise(resolve => child.once('exit', resolve))
      signal('SIGTERM'); let timer
      await Promise.race([ended, new Promise(resolve => { timer = setTimeout(resolve, 5000) })]); clearTimeout(timer)
      signal('SIGKILL'); await ended
      child.stdout.destroy(); child.stderr.destroy()
    }
    if (idp) await new Promise(resolve => { idp.closeAllConnections(); idp.close(resolve) })
    fs.rmSync(dir, { recursive: true, force: true })
  })
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1', '-keyout', path.join(dir, 'private.pem'), '-out', path.join(dir, 'ca.pem')], { stdio: 'ignore' })
  const signing = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const jwk = { ...signing.publicKey.export({ format: 'jwk' }), kid: 'rollout', alg: 'RS256', use: 'sig' }
  idp = https.createServer({ key: fs.readFileSync(path.join(dir, 'private.pem')), cert: fs.readFileSync(path.join(dir, 'ca.pem')) }, (_, response) => { response.setHeader('content-type', 'application/json'); response.end(JSON.stringify({ keys: [jwk] })) })
  await new Promise(resolve => idp.listen(0, '127.0.0.1', resolve))
  const issuer = `https://127.0.0.1:${idp.address().port}`
  const roles = [...new Set(suiteModules.flatMap(module => module.platform.roles))]
  const identities = Object.fromEntries([...roles, 'student-other', 'advisor-other'].map(name => [name, { id: `rollout-${name}`, role: name.endsWith('-other') ? name.slice(0, -6) : name, email: `${name}@rollout.example` }]))
  const tokens = Object.fromEntries(Object.entries(identities).map(([name, identity]) => {
    const at = Math.floor(Date.now() / 1000), encode = value => Buffer.from(JSON.stringify(value)).toString('base64url')
    const content = `${encode({ alg: 'RS256', kid: jwk.kid })}.${encode({ iss: issuer, aud: 'suite-rollout', sub: identity.id, email: identity.email, email_verified: true, groups: [identity.role], iat: at, exp: at + 1800, amr: ['mfa'], auth_time: at })}`
    return [name, `${content}.${sign('RSA-SHA256', Buffer.from(content), signing.privateKey).toString('base64url')}`]
  }))
  const port = await freePort(), url = `http://127.0.0.1:${port}`
  child = spawn(process.execPath, ['--import', 'data:text/javascript,process.loadEnvFile=()=>{}', 'scripts/serve-platform.mjs'], {
    cwd: root, detached: true, env: { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: 'test', NODE_EXTRA_CA_CERTS: path.join(dir, 'ca.pem'), PLATFORM_HOST: '127.0.0.1', PLATFORM_PORT: String(port), PLATFORM_DATA_DIR: path.join(dir, 'data'), PLATFORM_DEV_TOKENS: 'false', PLATFORM_DEMONSTRATION_DATA: String(demonstration), PLATFORM_ORIGINS: browserOrigin, PLATFORM_OIDC_PROVIDER_PROFILE: 'oidc', PLATFORM_OIDC_ISSUER: issuer, PLATFORM_OIDC_AUDIENCE: 'suite-rollout', PLATFORM_OIDC_JWKS_URI: `${issuer}/jwks`, PLATFORM_OIDC_ROLE_MAP_JSON: JSON.stringify(Object.fromEntries(roles.map(role => [role, role]))), HIGHERED_INSTITUTION_POLICY_FILE: '' }, stdio: ['ignore', 'pipe', 'pipe'],
  })
  child.stdout.on('data', () => {}); child.stderr.on('data', () => {})
  await until(async () => { assert.equal(child.exitCode, null, 'The isolated launcher must remain running.'); try { return (await fetch(`${url}/v1/platform/health`)).status === 200 } catch { return false } }, 'rollout server startup')
  // A long multi-role journey shares one real client bucket. Pace its fixture traffic instead of disabling the server limit.
  let nextRequest = Promise.resolve()
  const pace = () => { const turn = nextRequest.then(() => requestSpacingMs ? delay(requestSpacingMs) : undefined); nextRequest = turn; return turn }
  const trace = []
  const call = async (identity, method, pathname, body) => {
    await pace()
    const response = await fetch(url + pathname, { method, headers: { authorization: `Bearer ${tokens[identity]}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
    trace.push({ identity, method, path: pathname, status: response.status })
    return { status: response.status, body: await response.json() }
  }
  const accessPolicy=JSON.parse(fs.readFileSync(path.join(root,'packages/platform-server/src/access-policy.test-fixture.json'),'utf8'))
  const accessDraft=await call('institution-admin','POST','/v1/platform/access-policy/drafts',{policy:accessPolicy,changeNote:'Explicit synthetic rollout access policy.'})
  assert.equal(accessDraft.status,201,JSON.stringify(accessDraft.body));const access=accessDraft.body.draft
  assert.equal((await call('policy-reviewer','POST',`/v1/platform/access-policy/drafts/${access.id}/review`,{expectedRevision:access.revision,rationale:'Independent review of the synthetic rollout matrix.'})).status,200)
  assert.equal((await call('institution-admin','POST',`/v1/platform/access-policy/drafts/${access.id}/publish`,{expectedRevision:access.revision})).status,200)
  const publish = async (entity, rows) => {
    const staged = await call('institution-admin', 'POST', '/v1/platform/imports', { entity, rows })
    assert.equal(staged.status, 201, `${entity}: ${JSON.stringify(staged.body.error || {})}`)
    const done = await call('data-steward', 'POST', `/v1/platform/imports/${staged.body.import.id}/publish`, { rationale: 'Independently reviewed public rollout fixture inputs.' })
    assert.equal(done.status, 200, `${entity}: ${JSON.stringify(done.body.error || {})}`)
  }
  const seed = async () => {
    await publish('terms', [{ term_code: 'F26', name: 'Fall 2026', start_date: '2026-08-24', end_date: '2026-12-18' }])
    await publish('programs', [{ program_code: 'CS', title: 'Rollout Computing' }])
    await publish('courses', [{ course_code: 'CS 101', title: 'Rollout Computing One', credits: 3, subject: 'CS' }])
    await publish('staff', [...roles.filter(role => role !== 'student'), 'advisor-other'].map(name => ({ staff_id: identities[name].id, name: `Rollout ${name}`, email: identities[name].email, role: identities[name].role, department: 'Science' })))
    await publish('students', ['student', 'student-other'].map(name => ({ student_id: identities[name].id, first_name: 'Rollout', last_name: name, email: identities[name].email, program_code: 'CS', term_code: 'F26', status: 'active' })))
    await publish('grades', ['student', 'student-other'].map(name => ({ student_id: identities[name].id, term_code: 'F26', course_code: 'CS 101', credits: 3, grade: 'A' })))
    await publish('aid_awards', [{ student_id: identities.student.id, term_code: 'F26', award_type: 'Grant', amount: 2000, status: 'pending' }])
    await publish('charges', [{ ledger_id: 'rollout-charge', student_id: identities.student.id, term_code: 'F26', kind: 'charge', category: 'tuition', amount: 5000, posted_date: '2026-08-01' }])
    await publish('role_assignments', [{ staff_id: identities.advisor.id, role: 'advisor', scope: 'Science', granted_date: '2026-01-01', status: 'active' }])
    await publish('advising_relationships', [{ student_id: identities.student.id, advisor_id: identities.advisor.id, kind: 'primary', status: 'active' }])
    for (const name of ['advisor', 'advisor-other']) {
      const assigned = await call('registrar', 'POST', '/v1/platform/assignments', { staffId: identities[name].id, studentIds: [identities.student.id, identities['student-other'].id] })
      assert.equal(assigned.status, 201)
    }
  }
  const transport = identity => async (address, options) => {
    await pace()
    const response = await fetch(address, options)
    trace.push({ identity, method: options.method, path: new URL(address).pathname, status: response.status })
    return response
  }
  return { url, tokens, identities, call, publish, seed, trace, transport }
}
