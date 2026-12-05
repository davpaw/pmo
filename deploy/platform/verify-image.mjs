/** Local-runner integration verification. It never pushes an image or deploys to a remote Docker endpoint. */
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, writeFile, chmod, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomBytes } from 'node:crypto'
import { deliveredDictionary } from '../../packages/customer-onboarding/src/index.js'
import { keyRefsOf } from '../../packages/platform-server/src/field-protection.js'
const execute = promisify(execFile)
const root = fileURLToPath(new URL('../../', import.meta.url))
const inherited = { ...process.env }
const context = process.env.DOCKER_HOST || (await execute('docker', ['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'], { env: inherited })).stdout.trim()
assert.ok(context.startsWith('unix://'), 'Image verification requires a local Unix-socket Docker engine; remote engines are refused.')
delete inherited.DOCKER_CONTEXT; delete inherited.DOCKER_HOST
const docker = async (args, env = {}) => (await execute('docker', ['--host', context, ...args], { cwd: root, env: { ...inherited, ...env }, maxBuffer: 8 * 1024 * 1024, timeout: 240000 })).stdout.trim()
const logs = async name => { const result = await execute('docker', ['--host', context, 'logs', name], { env: inherited, maxBuffer: 1024 * 1024 }); return result.stdout + result.stderr }
const suffix = randomBytes(6).toString('hex'), image = `highered-platform:verify-${suffix}`
const network = `highered-verify-${suffix}`, data = `highered-data-${suffix}`, checkpoints = `highered-checkpoints-${suffix}`
const fixture = await mkdtemp(join(tmpdir(), 'highered-image-fixture-'))
const containers = [], volumes = [], networks = []
let built = false
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
const names = values => Object.keys(values).flatMap(name => ['--env', name])
const required = keyRefsOf(deliveredDictionary())
const material = () => `test:${randomBytes(32).toString('base64')}`
const config = {
 HIGHERED_INSTITUTION_ID: 'test-college-a', HIGHERED_INSTITUTION_NAME: 'Test College A',
 PLATFORM_AUDIT_HMAC_KEY: randomBytes(32).toString('base64url'), HIGHERED_RECORD_KEY: material(),
 HIGHERED_COLUMN_KEYS: JSON.stringify(Object.fromEntries(required.columns.map(ref => [ref, material()]))),
 HIGHERED_HASH_PEPPERS: JSON.stringify(Object.fromEntries(required.peppers.map(ref => [ref, material()]))),
 PLATFORM_OIDC_PROVIDER_PROFILE: 'oidc', PLATFORM_OIDC_ISSUER: 'https://test-idp:9443', PLATFORM_OIDC_AUDIENCE: 'highered-image-test',
 PLATFORM_OIDC_JWKS_URI: 'https://test-idp:9443/jwks', PLATFORM_OIDC_ROLE_MAP_JSON: JSON.stringify({ registrars: 'registrar' }),
 NODE_EXTRA_CA_CERTS: '/fixture-ca.pem',
}
const certificate = join(fixture, 'certificate.pem')
const launch = async (name, extra = {}) => {
 const env = { ...config, ...extra }; containers.push(name)
 await docker(['run', '-d', '--name', name, '--network', network, '--read-only', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges:true', '--tmpfs', '/tmp:rw,noexec,nosuid,size=64m', '--health-interval', '1s', '--health-start-period', '1s', '--health-retries', '3', '--mount', `type=bind,source=${certificate},target=/fixture-ca.pem,readonly`, '-v', `${data}:/data`, '-v', `${checkpoints}:/checkpoints`, ...names(env), image], env)
 return name
}
const stopped = async name => {
 const end = Date.now() + 20000
 while (Date.now() < end) {
  const state = JSON.parse(await docker(['inspect', '--format', '{{json .State}}', name]))
  if (!state.Running) return state
  await delay(200)
 }
 throw Error('A refused configuration did not stop its container.')
}
try {
 const head = (await execute('git', ['rev-parse', 'HEAD'], { cwd: root })).stdout.trim()
 const dirty = Boolean((await execute('git', ['status', '--porcelain'], { cwd: root })).stdout.trim())
 const revision = head + (dirty ? '-working-tree' : '')
 await docker(['build', '--build-arg', `SOURCE_REVISION=${revision}`, '-t', image, '.']); built = true
 const imageId = await docker(['image', 'inspect', '--format', '{{.Id}}', image])
 assert.equal(await docker(['image', 'inspect', '--format', '{{.Config.User}}', image]), 'node')
 assert.equal(await docker(['run', '--rm', '--entrypoint', 'node', image, '-e', "const fs=require('fs');process.stdout.write(JSON.stringify(['.env','.env.local','.git','node_modules/vite'].map(p=>fs.existsSync('/app/'+p))))"]), '[false,false,false,false]')
 await chmod(fixture, 0o755)
 await writeFile(join(fixture, 'openssl.cnf'), '[req]\ndistinguished_name=dn\nx509_extensions=extensions\nprompt=no\n[dn]\nCN=test-idp\n[extensions]\nsubjectAltName=DNS:test-idp\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,digitalSignature,keyEncipherment,keyCertSign\n')
 await execute('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-config', join(fixture, 'openssl.cnf'), '-keyout', join(fixture, 'private.pem'), '-out', certificate], { maxBuffer: 1024 * 1024 })
 await chmod(certificate, 0o644)
 await writeFile(join(fixture, 'idp.mjs'), "import https from 'node:https';import fs from 'node:fs';import{createPublicKey}from'node:crypto';const privateMaterial=fs.readFileSync('/fixture/private.pem');const jwk=createPublicKey(privateMaterial).export({format:'jwk'});https.createServer({key:privateMaterial,cert:fs.readFileSync('/fixture/certificate.pem')},(_,res)=>{res.setHeader('content-type','application/json');res.end(JSON.stringify({keys:[{...jwk,kid:'local-fixture',alg:'RS256',use:'sig'}]}))}).listen(9443,'0.0.0.0',()=>console.log('ready'));")
 await chmod(join(fixture, 'idp.mjs'), 0o644)
 await docker(['network', 'create', '--internal', network]); networks.push(network)
 for (const volume of [data, checkpoints]) { await docker(['volume', 'create', volume]); volumes.push(volume) }
 const idp = `highered-idp-${suffix}`; containers.push(idp)
 await docker(['run', '-d', '--name', idp, '--network', network, '--network-alias', 'test-idp', '--user', `${process.getuid()}:${process.getgid()}`, '--read-only', '--cap-drop', 'ALL', '--mount', `type=bind,source=${fixture},target=/fixture,readonly`, '--entrypoint', 'node', image, '/fixture/idp.mjs'])
 const idpDeadline = Date.now() + 15000
 while (!(await logs(idp)).includes('ready')) {
  assert.ok(Date.now() < idpDeadline, 'The isolated TLS provider must be listening before production startup.')
  await delay(100)
 }
 const first = await launch(`highered-first-${suffix}`)
 const waitHealthy = async name => {
  const deadline = Date.now() + 30000
  while (Date.now() < deadline) {
   const state = JSON.parse(await docker(['inspect', '--format', '{{json .State}}', name]))
   if (!state.Running) throw Error(`Production image stopped before health: ${(await logs(name)).slice(-3000)}`)
   if (state.Health?.Status === 'healthy') return
   await delay(250)
  }
  throw Error('The non-root production image did not become healthy with environment configuration.')
 }
 await waitHealthy(first)
 assert.equal(await docker(['exec', first, 'id', '-u']), '1000')
 const health = JSON.parse(await docker(['exec', first, 'node', '-e', "fetch('http://127.0.0.1:8787/v1/platform/health').then(r=>r.json()).then(r=>process.stdout.write(JSON.stringify(r)))"]))
 assert.equal(health.status, 'ok')
 await docker(['stop', '-t', '10', first])
 await docker(['start', first])
 await waitHealthy(first)
 await docker(['stop', '-t', '10', first])
 const wrong = await launch(`highered-wrong-${suffix}`, { HIGHERED_INSTITUTION_ID: 'test-college-b', HIGHERED_INSTITUTION_NAME: 'Test College B' })
 assert.notEqual((await stopped(wrong)).ExitCode, 0)
 assert.match(await logs(wrong), /different institution identity/)
 for (const [setting, value] of [['PLATFORM_DEV_TOKENS', 'true'], ['PLATFORM_OIDC_STUB', 'true'], ['PLATFORM_DEMONSTRATION_DATA', 'true']]) {
  const invalid = await launch(`highered-invalid-${setting.toLowerCase().replaceAll('_', '-')}-${suffix}`, { [setting]: value })
  assert.notEqual((await stopped(invalid)).ExitCode, 0)
  assert.match(await logs(invalid), /refuse development tokens, simulated sign-in and demonstration data/)
 }
 await docker(['start', first]); await waitHealthy(first); await docker(['stop', '-t', '10', first])
 const report = { sourceRevision: revision, imageId, nodeUser: true, environmentOnly: true, productionHealthy: true, sameInstitutionRestart: true, foreignInstitutionRefused: true, developmentSettingsRefused: true, deployment: 'none' }
 const outputIndex = process.argv.indexOf('--output')
 if (outputIndex >= 0) { assert.ok(process.argv[outputIndex + 1]); await writeFile(process.argv[outputIndex + 1], JSON.stringify(report, null, 2) + '\n') }
 console.log(JSON.stringify(report))
} finally {
 for (const name of containers.reverse()) { try { await docker(['rm', '-f', name]) } catch {} }
 for (const name of volumes.reverse()) { try { await docker(['volume', 'rm', name]) } catch {} }
 for (const name of networks.reverse()) { try { await docker(['network', 'rm', name]) } catch {} }
 if (built) { try { await docker(['image', 'rm', image]) } catch {} }
 await rm(fixture, { recursive: true, force: true })
}
