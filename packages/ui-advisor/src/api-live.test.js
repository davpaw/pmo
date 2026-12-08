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
import { advisorModule } from './index.js'

const freePort = () => new Promise(resolve => { const server = net.createServer().listen(0, '127.0.0.1', () => { const port = server.address().port; server.close(() => resolve(port)) }) })
test('advisor experience reads and decides real server proposals without executing on approval', { timeout: 40000 }, async t => {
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
  const tokens = Object.fromEntries([...output.matchAll(/^\s+(\S+-(?:demo|full))\s+\S+\s+(\S+)\s*$/gm)].map(match => [match[1], match[2]]))
  output = ''
  const base = `http://127.0.0.1:${port}`
  const call = (actor, path, body) => fetch(`${base}${path}`, { method: 'POST', headers: { authorization: `Bearer ${tokens[actor]}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(async response => ({ status: response.status, body: await response.json() }))
  const made = await call('student-full', '/v1/registration/schedule-plan', { utterance: 'Please help plan my schedule' })
  assert.equal(made.status, 202)
  const id = made.body.proposal.id
  const store = createHost({ modules: [advisorModule], platform: { url: base, development: true, devToken: tokens['advisor-demo'] } })
  await store.ready
  assert.equal(store.getState().actor.id, 'advisor-demo')
  const proposal = store.getState().resources.inbox.data.queue.find(item => item.id === id)
  assert.ok(proposal)
  assert.doesNotMatch(renderAppHtml(store.getState(), store.meta), /Dana Whitfield|Fixture data/)
  const decided = await store.change(`/v1/platform/proposals/${id}/approve`, { baseRevision: proposal.revision, rationale: 'Reviewed the student request.' })
  assert.equal(decided.status, 200)
  const current = store.getState().resources.inbox.data.recent.find(item => item.id === id)
  assert.equal(current.status, 'approved')
  const executed = await store.change(`/v1/platform/proposals/${id}/execute`, { baseRevision: current.revision })
  assert.equal(executed.status, 403)
  assert.equal(executed.body.error.code, 'STEP_UP_REQUIRED')
})
