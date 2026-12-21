import { scenarioSnapshot } from './api.js'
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
import { schedulerModule, registrarSchedulerModule } from './index.js'
import { createScheduleService } from '@highered/schedule-optimizer'

const freePort = () => new Promise(resolve => {
  const server = net.createServer().listen(0, '127.0.0.1', () => {
    const port = server.address().port
    server.close(() => resolve(port))
  })
})

test('real scheduling proposals, independent review and modeled reads never publish sections', { timeout: 40000 }, async t => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const dir = await mkdtemp(join(tmpdir(), 'scheduler-api-'))
  const port = await freePort()
  const child = spawn(process.execPath, ['--import', 'data:text/javascript,process.loadEnvFile=()=>{}', 'scripts/serve-platform.mjs'], {
    cwd: root,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: 'test', PLATFORM_HOST: '127.0.0.1', PLATFORM_PORT: String(port), PLATFORM_DATA_DIR: dir, PLATFORM_DEV_TOKENS: 'true', PLATFORM_DEMONSTRATION_DATA: 'true', HIGHERED_DATABASE_URL: '', PLATFORM_OIDC_STUB: '', PLATFORM_OIDC_ISSUER: '', HIGHERED_INSTITUTION_POLICY_FILE: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  child.stdout.on('data', chunk => { output += chunk })
  child.stderr.on('data', () => {})
  const exited = new Promise(resolve => child.once('exit', resolve))
  t.after(async () => { child.kill(); await exited; await rm(dir, { recursive: true, force: true }) })
  const deadline = Date.now() + 30000
  while (!/^\s+exec-demo[^\n]+\n/m.test(output)) {
    assert.ok(child.exitCode === null && Date.now() < deadline, 'isolated platform starts')
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  await installAccessFixture(root,port,output)
  const tokenFor = id => new RegExp(`^\\s+${id}\\s+\\S+\\s+(\\S+)`, 'm').exec(output)?.[1]
  const modules = [schedulerModule, registrarSchedulerModule]
  const host = token => createHost({ modules, platform: { url: `http://127.0.0.1:${port}`, development: true, devToken: token } })
  const store = host(tokenFor('scheduler-demo'))
  await store.ready
  const record = store.getState().resources['scheduler-scenario']
  assert.equal(record.status, 'loaded')
  const data = record.data.data
  const snap = scenarioSnapshot
  const form = (values, dataset = {}) => ({ dataset, elements: { namedItem: name => ({ value: values[name] || '' }) } })
  const submit = (host, binding, values, dataset, action) => host.meta.bindings.submit[binding](host, form(values, dataset), { submitter: { value: action } })
  assert.equal((await submit(store, 'scheduler-propose', { rationale: 'Review the recorded baseline scenario.' }, { snapshot: snap(data) })).ok, true)
  assert.equal(store.getState().viewState.schedulerSend.snapshot, snap(data))
  const made = await submit(store, 'scheduler-confirm', {}, { snapshot: snap(data) })
  assert.equal(made.status, 202, JSON.stringify(made.body))
  const registrar = host(tokenFor('registrar-demo')); await registrar.ready
  const queued = registrar.getState().resources['scheduler-inbox'].data.queue.find(item => item.id === made.body.proposal.id)
  assert.ok(queued)
  assert.equal(queued.facts.scheduleReview.unassignedPct, data.unassignedPct)
  assert.equal(queued.facts.scheduleReview.gate.maxUnassignedPct, 2)
  const approved = await submit(registrar, 'scheduler-decision', { rationale: 'Reviewed the baseline evidence.' }, { id: queued.id, revision: queued.revision }, 'approve')
  assert.equal(approved.status, 200, JSON.stringify(approved.body))
  assert.equal(approved.body.proposal.status, 'approved')
  const handoff = await submit(registrar, 'scheduler-handoff', { rationale: 'Request independent office review.' }, { id: queued.id, revision: approved.body.proposal.revision })
  assert.equal(handoff.status, 202, JSON.stringify(handoff.body))
  assert.notEqual(handoff.body.proposal.status, 'executed')
  const ownApproval = await registrar.change(`/v1/platform/proposals/${handoff.body.proposal.id}/approve`, { rationale: 'Attempt to approve my own handoff.', baseRevision: handoff.body.proposal.revision })
  assert.equal(ownApproval.status, 403)
  // Derive a known fixture room, then read its impact through the real API.
  const fixture = createScheduleService()
  const room = fixture.rooms().find(room => fixture.simulate({ term: data.term, roomOutage: room.id }).unassignedPct > 0)
  assert.ok(room)
  await submit(store, 'scheduler-simulate', { term: data.term, demandPct: '100', roomOutage: room.id })
  const modeled = store.getState().detail.data.data
  assert.ok(modeled.unassignedPct > 0)
  assert.equal(store.getState().resources['scheduler-scenario'].data.data.basis, 'observed')
  assert.equal(store.prepareHandoff, undefined)
  assert.equal(store.requestScenario, undefined)
})
