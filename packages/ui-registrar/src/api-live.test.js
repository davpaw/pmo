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
import { registrarModule } from './index.js'

const freePort = () => new Promise(resolve => {
  const server = net.createServer().listen(0, '127.0.0.1', () => {
    const port = server.address().port
    server.close(() => resolve(port))
  })
})

const parseToken = (output, id) => new RegExp(`^\\s+${id}\\s+\\S+\\s+(\\S+)`, 'm').exec(output)?.[1]

test('registrar experience uses the real server, enforces role-scoped queue reads, and requires step-up for execution', { timeout: 40000 }, async t => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const dir = await mkdtemp(join(tmpdir(), 'experience-api-'))
  const port = await freePort()
  // The test process disables dotenv loading so no private developer settings are read.
  const child = spawn(process.execPath, ['--import', 'data:text/javascript,process.loadEnvFile=()=>{}', 'scripts/serve-platform.mjs'], {
    cwd: root,
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      NODE_ENV: 'test',
      PLATFORM_HOST: '127.0.0.1',
      PLATFORM_PORT: String(port),
      PLATFORM_DATA_DIR: dir,
      PLATFORM_DEV_TOKENS: 'true',
      PLATFORM_DEMONSTRATION_DATA: 'false',
      HIGHERED_DATABASE_URL: '',
      PLATFORM_OIDC_STUB: '',
      PLATFORM_OIDC_ISSUER: '',
      HIGHERED_INSTITUTION_POLICY_FILE: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  child.stdout.on('data', chunk => { output += chunk })
  child.stderr.on('data', () => {})
  const exited = new Promise(resolve => child.once('exit', resolve))
  t.after(async () => {
    child.kill()
    await exited
    await rm(dir, { recursive: true, force: true })
  })

  const deadline = Date.now() + 30000
  while (!/^\s+exec-demo[^\n]+\n/m.test(output)) {
    assert.ok(child.exitCode === null && Date.now() < deadline, 'isolated real platform starts')
    await new Promise(resolve => setTimeout(resolve, 50))
  }

  await installAccessFixture(root,port,output)
  const registrarToken = parseToken(output, 'registrar-demo')
  const schedulerToken = parseToken(output, 'scheduler-demo')
  assert.ok(registrarToken && schedulerToken)
  output = ''

  const base = `http://127.0.0.1:${port}`
  const call = (token, method, path, body) => fetch(`${base}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }).then(async response => ({ status: response.status, body: await response.json() }))

  const proposed = await call(schedulerToken, 'POST', '/v1/schedule-optimizer/planning-input', {
    summary: 'Open sections for projected demand.',
    payload: { sectionsToOpen: 3, seatsPerSection: 30 },
  })
  assert.equal(proposed.status, 202)
  const id = proposed.body.proposal.id

  const store = createHost({ modules: [registrarModule], platform: { url: base, development: true, devToken: registrarToken } })
  await store.ready
  assert.equal(store.getState().actor.id, 'registrar-demo')
  assert.equal(store.getState().role, 'registrar')
  const queued = store.getState().resources.inbox.data.queue.find(item => item.id === id)
  assert.ok(queued)

  const approved = await store.change(`/v1/platform/proposals/${id}/approve`, { rationale: 'Conflicts reviewed and accepted.', baseRevision: queued.revision })
  assert.equal(approved.status, 200)

  const executed = await store.change(`/v1/platform/proposals/${id}/execute`, { baseRevision: approved.body.proposal.revision })
  assert.equal(executed.status, 403)
  assert.equal(executed.body.error.code, 'STEP_UP_REQUIRED')

  assert.doesNotMatch(renderAppHtml(store.getState(), store.meta), /Alex Rivera|Fixture data/)
})
