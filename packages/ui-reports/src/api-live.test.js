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
import { institutionalResearchModule } from './index.js'

const freePort = () => new Promise(resolve => {
  const server = net.createServer().listen(0, '127.0.0.1', () => {
    const port = server.address().port
    server.close(() => resolve(port))
  })
})

test('Reports on a real platform designs, saves and requests independent publication without local completion', { timeout: 40000 }, async t => {
 const root = fileURLToPath(new URL('../../../', import.meta.url)), dir = await mkdtemp(join(tmpdir(), 'reports-api-')), port = await freePort()
 const child = spawn(process.execPath, ['--import', 'data:text/javascript,process.loadEnvFile=()=>{}', 'scripts/serve-platform.mjs'], { cwd: root, env: { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: 'test', PLATFORM_HOST: '127.0.0.1', PLATFORM_PORT: String(port), PLATFORM_DATA_DIR: dir, PLATFORM_DEV_TOKENS: 'true', PLATFORM_DEMONSTRATION_DATA: 'false', HIGHERED_DATABASE_URL: '', PLATFORM_OIDC_STUB: '', PLATFORM_OIDC_ISSUER: '', HIGHERED_INSTITUTION_POLICY_FILE: '' }, stdio: ['ignore', 'pipe', 'pipe'] })
 let output = ''; child.stdout.on('data', chunk => { output += chunk }); child.stderr.on('data', () => {})
 const exited = new Promise(resolve => child.once('exit', resolve)); t.after(async () => { child.kill(); await exited; await rm(dir, { recursive: true, force: true }) })
 const deadline = Date.now() + 30000
 while (!/^\s+exec-demo[^\n]+\n/m.test(output)) { assert.ok(child.exitCode === null && Date.now() < deadline, 'isolated platform starts'); await new Promise(resolve => setTimeout(resolve, 50)) }
  await installAccessFixture(root,port,output)
 const token = /^\s+research-demo\s+\S+\s+(\S+)/m.exec(output)?.[1]; assert.ok(token); output = ''
 const store = createHost({ modules: [institutionalResearchModule], platform: { url: `http://127.0.0.1:${port}`, development: true, devToken: token } }); await store.ready
 assert.equal(store.getState().resources['reports-library'].data.reports.length, 0)
 const input = values => ({ dataset: {}, elements: { namedItem: name => ({ value: values[name] || '' }) } })
 const designed = await store.meta.bindings.submit['reports-design'](store, input({ question: 'Show housing occupancy by building.' }))
 assert.equal(designed.status, 200); assert.equal(designed.body.design.status, 'ok')
 assert.match(renderAppHtml(store.getState(), store.meta), /Server draft/)
 const saved = await store.meta.bindings.click['reports-save'](store); assert.equal(saved.status, 201, JSON.stringify(saved.body))
 const report = saved.body.report
 assert.equal(report.state, 'draft'); assert.equal(store.designReport, undefined)
 const form = { ...input({ rationale: 'Independent review of purpose and suppression.' }), dataset: { id: report.id, version: String(report.version) } }
 const made = await store.meta.bindings.submit['reports-request'](store, form, { submitter: { value: 'report-build' } })
 assert.equal(made.status, 202, JSON.stringify(made.body)); assert.equal(made.body.proposal.status, 'awaiting_approval')
 assert.equal((await store.meta.bindings.submit['reports-request'](store, form, { submitter: { value: 'report-build' } })).body.proposal.id, made.body.proposal.id)
 assert.equal(store.getState().resources['reports-library'].data.reports[0].state, 'draft')
})
