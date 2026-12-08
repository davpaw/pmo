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
import { createLifecycleApi, lifecycleResources } from './index.js'

const freePort = () => new Promise(resolve => { const server = net.createServer().listen(0, '127.0.0.1', () => { const port = server.address().port; server.close(() => resolve(port)) }) })
test('lifecycle adapter submits a real governed proposal and reloads only server outcomes', { timeout: 40000 }, async t => {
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
  const domain = createLifecycleApi({ actions: ['acceptOffer'] })
  const module = { id: 'lifecycle-test', role: { id: 'self', label: 'Applicant', landing: 'offer' }, routes: [{ id: 'offer', label: 'Offer' }], platform: { roles: ['student'], domain, routes: { offer: [lifecycleResources['enrollment.offer']] } } }
  const store = createHost({ modules: [module], platform: { url: `http://127.0.0.1:${port}`, development: true, devToken: token } })
  await store.ready
  assert.equal(store.getState().actor.id, 'student-full')
  const before = JSON.stringify(store.getState().resources)
  const result = await domain.submit(store, 'acceptOffer', { rationale: 'Please review my offer acceptance.', expectedRevision: store.getState().resources['enrollment.offer'].data.data.revision })
  assert.ok([200, 202].includes(result.status), JSON.stringify(result.body))
  assert.ok(result.body.proposal.id)
  assert.notEqual(result.body.proposal.status, 'executed')
  const again = await domain.submit(store, 'acceptOffer', { rationale: 'Please review my offer acceptance.', expectedRevision: store.getState().resources['enrollment.offer'].data.data.revision })
  assert.equal(again.body.proposal.id, result.body.proposal.id)
  assert.equal(JSON.stringify(store.getState().resources), before)
  assert.doesNotMatch(renderAppHtml(store.getState(), store.meta), /Alex Rivera|Fixture data/)
})
