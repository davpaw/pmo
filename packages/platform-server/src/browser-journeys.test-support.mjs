import {publishFixtureAccess} from './access-policy.test-support.mjs'
/** Real-process browser fixture. Only the local TLS identity provider and college input records are fixtures. */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import net from 'node:net'
import https from 'node:https'
import { spawn, execFileSync } from 'node:child_process'
import { generateKeyPairSync, sign, randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { createSyncConnection } from './sync-connection.js'
import { migratePlatformDatabase, openPlatformStorage } from './storage-select.js'
import { createInstitutionAccess } from './institution-access.js'
import { journeyResponseRecord } from './browser-journey-status.mjs'

const root = fileURLToPath(new URL('../../../', import.meta.url))
export const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
export async function until(check, label, timeout = 20000) {
  const end = Date.now() + timeout
  while (Date.now() < end) { const result = await check(); if (result) return result; await delay(80) }
  throw Error(`Timed out: ${label}`)
}
const port = () => new Promise(resolve => { const server = net.createServer().listen(0, '127.0.0.1', () => { const value = server.address().port; server.close(() => resolve(value)) }) })
const cleanEnvironment = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(HIGHERED_|PLATFORM_|VITE_|PMO_AGENT_|OPENAI_|ANTHROPIC_)/.test(name)))
export const launchFixtureProcess = (command, args, env, cwd, cleanup) => {
  const grouped = process.platform !== 'win32'
  const child = spawn(command, args, { cwd, env, detached: grouped, stdio: ['ignore', 'pipe', 'pipe'] })
  // Never include provider tokens or private source data in failure output.
  let spawnFailed = false
  child.stdout.on('data', () => {}); child.stderr.on('data', () => {})
  child.on('error', () => { spawnFailed = true })
  let stopped = false
  const stop = async () => {
    if (stopped) return
    stopped = true
    if (spawnFailed) return
    const signal = value => {
      try { if (grouped) process.kill(-child.pid, value); else child.kill(value) }
      catch (error) { if (error.code !== 'ESRCH') throw error }
    }
    const ended = child.exitCode !== null || child.signalCode !== null ? Promise.resolve() : new Promise(resolve => child.once('exit', resolve))
    signal('SIGTERM')
    let timer
    await Promise.race([ended, new Promise(resolve => { timer = setTimeout(resolve, 5000) })])
    clearTimeout(timer)
    // npm's shell can exit before Vite. Its grandchildren still hold the worker's pipes open on Linux.
    // This group belongs only to this spawned fixture; never signal the caller's group or another server.
    signal('SIGKILL')
    await ended
    child.stdout.destroy(); child.stderr.destroy()
  }
  cleanup.push(stop)
  return { child, stop, alive: () => !spawnFailed && child.exitCode === null && child.signalCode === null }
}

export async function collegeFixture(databaseUrl, cleanup) {
  const schema = `browser_journey_${randomBytes(8).toString('hex')}`
  const database = createSyncConnection({ driver: new URL('./pg-driver.js', import.meta.url).href, config: { url: databaseUrl }, timeoutMs: 20000 })
  database.query(`CREATE SCHEMA ${schema}`)
  cleanup.push(() => { try { database.query(`DROP SCHEMA ${schema} CASCADE`) } finally { database.close() } })
  const scoped = new URL(databaseUrl); scoped.searchParams.set('options', `-csearch_path=${schema}`)
  const env = { HIGHERED_DATABASE_URL: scoped.href, HIGHERED_INSTITUTION_ID: 'browser-test-college', HIGHERED_INSTITUTION_NAME: 'Browser Test College' }
  migratePlatformDatabase({ env })
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-real-journeys-'))
  const traceFile = path.join(dir, 'response-status.jsonl')
  cleanup.push(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }))
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1', '-keyout', path.join(dir, 'tls-private.pem'), '-out', path.join(dir, 'ca.pem')], { stdio: 'ignore' })
  const signing = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const jwk = { ...signing.publicKey.export({ format: 'jwk' }), kid: 'journey-fixture', alg: 'RS256', use: 'sig' }
  const idp = https.createServer({ key: fs.readFileSync(path.join(dir, 'tls-private.pem')), cert: fs.readFileSync(path.join(dir, 'ca.pem')) }, (request, response) => {
    response.setHeader('content-type', 'application/json'); response.end(JSON.stringify({ keys: [jwk] }))
  })
  await new Promise(resolve => idp.listen(0, '127.0.0.1', resolve))
  cleanup.push(() => new Promise(resolve => { idp.closeAllConnections(); idp.close(resolve) }))
  const issuer = `https://127.0.0.1:${idp.address().port}`
  const roles = ['student', 'advisor', 'registrar', 'catalog-manager', 'institution-admin', 'data-steward','policy-reviewer']
  const tokens = Object.fromEntries(roles.flatMap(role => {
    const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url')
    const token = mfa => {
      const at = Math.floor(Date.now() / 1000)
      const content = `${encode({ alg: 'RS256', kid: jwk.kid, typ: 'JWT' })}.${encode({ iss: issuer, aud: 'browser-test', sub: `journey-${role}`, email: role === 'student' ? 'journey-student@example.test' : `${role}@example.test`, email_verified: true, groups: [role], iat: at, exp: at + 900, ...(mfa ? { amr: ['pwd', 'mfa'], auth_time: at } : {}) })}`
      return `${content}.${sign('RSA-SHA256', Buffer.from(content), signing.privateKey).toString('base64url')}`
    }
    return [[role, token(true)], [`${role}-no-mfa`, token(false)]]
  }))
  const apiPort = await port(), browserPort = await port()
  const origin = `http://127.0.0.1:${browserPort}`, apiOrigin = `http://127.0.0.1:${apiPort}`
  const runtime = { ...cleanEnvironment(), ...env, NODE_ENV: 'test', NODE_EXTRA_CA_CERTS: path.join(dir, 'ca.pem'), PLATFORM_HOST: '127.0.0.1', PLATFORM_PORT: String(apiPort), PLATFORM_DATA_DIR: path.join(dir, 'data'), PLATFORM_DEV_TOKENS: 'false', PLATFORM_DEMONSTRATION_DATA: 'false', HIGHERED_INSTITUTION_POLICY_FILE: '', PLATFORM_ORIGINS: origin, PLATFORM_OIDC_PROVIDER_PROFILE: 'oidc', PLATFORM_OIDC_ISSUER: issuer, PLATFORM_OIDC_AUDIENCE: 'browser-test', PLATFORM_OIDC_JWKS_URI: `${issuer}/jwks`, PLATFORM_OIDC_ROLE_MAP_JSON: JSON.stringify(Object.fromEntries(roles.map(role => [role, role]))) }
  let server
  const start = async () => {
    server = launchFixtureProcess(process.execPath, ['--import', 'data:text/javascript,process.loadEnvFile=()=>{}', path.join(root, 'scripts/serve-platform.mjs')], runtime, root, cleanup)
    await until(async () => {
      assert.ok(server.alive(), 'The real platform launcher must remain running.')
      try { return (await fetch(`${apiOrigin}/v1/platform/health`)).status === 200 } catch { return false }
    }, 'real server startup')
  }
  await start()
  await publishFixtureAccess({url:apiOrigin,authorToken:tokens['institution-admin'],reviewerToken:tokens['policy-reviewer']})
  const call = async (role, method, pathname, body) => {
    // Direct assertions and browser traffic share one real client bucket and one fixture pacer.
    const response = await fetch(`${origin}${pathname}`, { method, headers: { authorization: `Bearer ${tokens[role]}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
    return { status: response.status, body: await response.json() }
  }
  // Serve the actual suite entry, not a copied screen or fake transport. The loopback proxy is only
  // the test IdP's credential transport; the platform verifies every RS256 signature and MFA claim.
  const config = path.join(dir, 'vite.config.mjs')
  fs.writeFileSync(config, `import fs from 'node:fs';
    const traceFile=${JSON.stringify(traceFile)},statusRecord=${journeyResponseRecord.toString()};
    const tokens=${JSON.stringify(tokens)};
    export default {root:${JSON.stringify(path.join(root, 'packages/ui-suite'))},envDir:false,logLevel:'silent',
      plugins:[{name:'paced-journey-fixture',configureServer(vite){let pending=Promise.resolve();vite.middlewares.use((request,_response,next)=>{if(!request.url?.startsWith('/v1/'))return next();const turn=pending.then(()=>new Promise(resolve=>setTimeout(resolve,600)));pending=turn;turn.then(()=>next(),next);});}}],
      server:{host:'127.0.0.1',port:${browserPort},strictPort:true,fs:{allow:[${JSON.stringify(root)}]},proxy:{'/v1/':{target:${JSON.stringify(apiOrigin)},configure(proxy){proxy.on('proxyReq',(out,request)=>{const identity=/fixture_identity=([^;]+)/.exec(request.headers.cookie||'')?.[1];out.removeHeader('cookie');if(tokens[identity])out.setHeader('authorization','Bearer '+tokens[identity]);});proxy.on('proxyRes',(incoming,request)=>fs.appendFileSync(traceFile,JSON.stringify(statusRecord(request.method,request.url,incoming.statusCode))+'\\n'));}}}}
    };`)
  const vite = launchFixtureProcess('npm', ['run', 'dev', '--workspace', '@highered/ui-suite', '--', '--config', config, '--host', '127.0.0.1', '--port', String(browserPort), '--strictPort'], { ...cleanEnvironment(), VITE_PLATFORM_API_URL: origin }, root, cleanup)
  await until(async () => { assert.ok(vite.alive(), 'The real suite development server must remain running.'); try { return (await fetch(origin)).status === 200 } catch { return false } }, 'suite startup')
  const ownerRows = owner => {
    const storage = openPlatformStorage({ env, recordEncryption: false })
    try { return JSON.parse(storage.storage.records.getItem(`${owner}-actions-v1`) || '[]') } finally { storage.close() }
  }
  const diagnostics = () => {
    const proxyTrace = fs.existsSync(traceFile) ? fs.readFileSync(traceFile, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line)) : []
    const responses = proxyTrace
    const statuses = Object.fromEntries([...new Set(responses.map(row => row.status))].map(status => [status, responses.filter(row => row.status === status).length]))
    const store = openPlatformStorage({ env, recordEncryption: false })
    let policy
    try {
      const facts = JSON.parse(store.storage.ledger.getItem('audit-v1') || '[]').filter(row => ['access_policy.published', 'access_policy.revoked'].includes(row.event.type)).map(row => ({ ...row.event.payload, type: row.event.type.endsWith('published') ? 'published' : 'revoked' }))
      const state = JSON.parse(store.storage.policy.getItem('institution-access-v1') || '{}')
      policy = { published: state.published?.length ?? 0, publicationFacts: facts.filter(row => row.type === 'published').length, storedReceiptMatches: null }
      try {
        // Read-only use of the production check. No actor or work unit is authorized by this probe.
        createInstitutionAccess({ storage: store.storage.policy, workUnits: [], knownRoles: [], publicationFacts: () => facts }).decide({})
        policy.storedReceiptMatches = true
      } catch (error) { policy.storedReceiptMatches = error.code === 'ACCESS_POLICY_CORRUPT' ? false : null }
    } finally { store.close() }
    return { requests: responses.length, statuses, errors: responses.filter(row => row.status >= 400).slice(-12), policy }
  }
  return { origin, call, ownerRows, diagnostics, async restart() { await server.stop(); await start() } }
}

export async function openBrowser(cleanup) {
  const executable = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(candidate => fs.existsSync(candidate))
  assert.ok(executable, 'Real PostgreSQL journeys require Chrome; CI must not skip browser coverage.')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-journey-chrome-'))
  // Registered before the process, so reverse cleanup stops it before deleting its profile.
  cleanup.push(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 15, retryDelay: 200 }))
  const chrome = launchFixtureProcess(executable, [`--user-data-dir=${dir}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'], cleanEnvironment(), root, cleanup)
  const debugPort = await until(() => { assert.ok(chrome.alive(), 'Chrome must remain running.'); try { const value = fs.readFileSync(path.join(dir, 'DevToolsActivePort'), 'utf8').split('\n')[0]; return /^\d+$/.test(value) && value } catch { return false } }, 'Chrome startup')
  const pages = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json()
  const socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl)
  cleanup.push(() => socket.close())
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }) })
  const pending = new Map(); let id = 0
  socket.addEventListener('message', event => { const message = JSON.parse(event.data), request = pending.get(message.id); if (!request) return; pending.delete(message.id); clearTimeout(request.timer); message.error ? request.reject(Error(message.error.message)) : request.resolve(message.result) })
  const command = (method, params = {}) => new Promise((resolve, reject) => { const next = ++id; const timer = setTimeout(() => { pending.delete(next); reject(Error(`Browser command timed out: ${method}`)) }, 15000); pending.set(next, { resolve, reject, timer }); socket.send(JSON.stringify({ id: next, method, params })) })
  const evaluate = async expression => { const result = await command('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (result.exceptionDetails) throw Error(result.exceptionDetails.text); return result.result?.value }
  await command('Page.enable'); await command('Network.enable')
  cleanup.push(async () => {
    if (socket.readyState === WebSocket.OPEN) {
      try { await command('Browser.close') } catch { /* The owned process-group teardown remains the fallback. */ }
    }
  })
  return { evaluate, async identity(origin, role) {
    await command('Network.setCookie', { name: 'fixture_identity', value: role, url: origin, httpOnly: true, sameSite: 'Strict' })
    const loaded = new Promise((resolve, reject) => {
      const listener = event => { if (JSON.parse(event.data).method === 'Page.loadEventFired') { clearTimeout(timer); socket.removeEventListener('message', listener); resolve() } }
      const timer = setTimeout(() => { socket.removeEventListener('message', listener); reject(Error('The suite page did not load.')) }, 15000)
      socket.addEventListener('message', listener)
    })
    await command('Page.navigate', { url: origin })
    await loaded
    await until(() => evaluate(`Boolean(document.querySelector('#intent-input')) && document.body.textContent.includes(${JSON.stringify(`journey-${role.replace('-no-mfa', '')}`)})`), `signed-in ${role} suite`)
  } }
}
