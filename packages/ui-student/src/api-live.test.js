import {readFileSync as readAccessFixture} from 'node:fs'
// Explicit synthetic policy data is independently reviewed through the real authenticated API.
const installAccessFixture=async(root,port,output)=>{
 const token=id=>new RegExp(`^\\s+${id}\\s+\\S+\\s+(\\S+)`,'m').exec(output)?.[1]
 const policy=JSON.parse(readAccessFixture(`${root}/packages/platform-server/src/access-policy.test-fixture.json`,'utf8'))
 const call=async(credential,path,body)=>{const response=await fetch(`http://127.0.0.1:${port}/v1/platform/access-policy/${path}`,{method:'POST',headers:{authorization:`Bearer ${credential}`,'content-type':'application/json'},body:JSON.stringify(body)});const result=await response.json();assert.ok(response.ok,`Fixture access setup: ${response.status} ${result.error?.code}`);return result}
 const {draft}=await call(token('admin-demo'),'drafts',{policy,changeNote:'Explicit synthetic regression policy; never a live default.'})
 await call(token('reviewer-1'),`drafts/${draft.id}/review`,{expectedRevision:draft.revision,rationale:'Independent review of the synthetic regression access matrix.'})
 await call(token('admin-demo'),`drafts/${draft.id}/publish`,{expectedRevision:draft.revision})
}
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import net from 'node:net'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { studentModule } from './index.js'

const freePort = () => new Promise(resolve => { const server = net.createServer().listen(0, '127.0.0.1', () => { const port = server.address().port; server.close(() => resolve(port)) }) })
test('student experience uses the real launcher and server authorization with no seeded fallback', { timeout: 40000 }, async t => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const dir = await mkdtemp(join(tmpdir(), 'experience-api-'))
  const port = await freePort()
  // The test process disables dotenv loading so no private developer settings are read.
  const child = spawn(process.execPath, ['--import', 'data:text/javascript,process.loadEnvFile=()=>{}', 'scripts/serve-platform.mjs'], { cwd: root, env: { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: 'test', PLATFORM_HOST: '127.0.0.1', PLATFORM_PORT: String(port), PLATFORM_DATA_DIR: dir, PLATFORM_DEV_TOKENS: 'true', PLATFORM_DEMONSTRATION_DATA: 'false', HIGHERED_DATABASE_URL: '', PLATFORM_OIDC_STUB: '', PLATFORM_OIDC_ISSUER: '', HIGHERED_INSTITUTION_POLICY_FILE: '' }, stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  child.stdout.on('data', chunk => { output += chunk })
  child.stderr.on('data', () => {})
  const exited = new Promise(resolve => child.once('exit', resolve))
  t.after(async () => { child.kill(); await exited; await rm(dir, { recursive: true, force: true }) })
  const deadline = Date.now() + 30000
  while (!/^\s+exec-demo[^\n]+\n/m.test(output)) { assert.ok(child.exitCode === null && Date.now() < deadline, 'isolated real platform starts'); await new Promise(resolve => setTimeout(resolve, 50)) }
  await installAccessFixture(root,port,output)
  const token = /^\s+student-full\s+\S+\s+(\S+)/m.exec(output)?.[1]
  assert.ok(token)
  output = ''
  const store = createHost({ modules: [studentModule], platform: { url: `http://127.0.0.1:${port}`, development: true, devToken: token } })
  await store.ready
  assert.equal(store.getState().actor.id, 'student-full')
  store.navigate('money'); await store.load()
  assert.ok(Object.values(store.getState().resources).every(item => ['not-loaded', 'no-result', 'loaded'].includes(item.status)))
  assert.doesNotMatch(renderAppHtml(store.getState(), store.meta), /Alex Rivera|Fixture data/)
  store.navigate('trust'); await store.load()
  assert.equal((await store.change('/v1/platform/consent', { scopes: ['ai-context:guidance'] }, 'PUT')).status, 200)
  assert.deepEqual(store.getState().resources.consent.data.scopes, ['ai-context:guidance'])
  const denial = await fetch(`http://127.0.0.1:${port}/v1/finances/account-balance?subject=another-student`, { headers: { authorization: `Bearer ${token}` } })
  assert.equal(denial.status, 403)
  const proposals = await fetch(`http://127.0.0.1:${port}/v1/platform/inbox`, { headers: { authorization: `Bearer ${token}` } }).then(r => r.json())
  assert.deepEqual(proposals.queue, [])
  // Step 8.27.9: the Support screen draws from the real server and sends a request through the governed appointment path.
  store.navigate('academic-support'); await store.load()
  let support = renderAppHtml(store.getState(), store.meta)
  assert.match(support, /data-support/); assert.doesNotMatch(support, /Fixture data|not yet connected/)
  assert.match(support, /You have no support requests/)
  const priorFormData = globalThis.FormData
  globalThis.FormData = class { get(name) { return { type: 'tutoring', need: 'I am failing calculus', share: 'on' }[name] ?? null } }
  try {
    await store.meta.bindings.submit['support-request'](store, {}, { submitter: { value: 'review' } })
    assert.match(renderAppHtml(store.getState(), store.meta), /data-support-review/)
    assert.deepEqual(await store.meta.bindings.click['support-send'](store), { ok: true })
  } finally { globalThis.FormData = priorFormData }
  support = renderAppHtml(store.getState(), store.meta)
  assert.match(support, /data-support-request=/); assert.match(support, /Waiting for a decision/); assert.match(support, /data-support-notice="sent"/)
  // Step 8.27.11: the Money screen draws from the real server. The launcher holds no account for this identity, so it says so
  // plainly and offers no pay or plan; the figures and the requests are covered with the platform's own shapes in money.test.js.
  store.navigate('money'); await store.load()
  const money = renderAppHtml(store.getState(), store.meta)
  assert.match(money, /data-money-status="none"/); assert.match(money, /No bill is on file for you/)
  assert.doesNotMatch(money, /Alex Rivera|Fixture data|not yet connected|data-money-actions/)
  // Step 8.27.14: Degree progress draws from the real audit read; this identity has no academic record, so it says so plainly.
  store.navigate('progress'); await store.load()
  const degree = renderAppHtml(store.getState(), store.meta)
  assert.match(degree, /data-degree-status="(none|unavailable)"/); assert.doesNotMatch(degree, /Biology|Alex Rivera|Fixture data|not yet connected|data-degree-whatif/)
})
