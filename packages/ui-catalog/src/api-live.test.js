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
import { catalogManagerModule, registrarCatalogModule } from './index.js'

const freePort = () => new Promise((resolve) => {
  const server = net.createServer().listen(0, '127.0.0.1', () => {
    const port = server.address().port
    server.close(() => resolve(port))
  })
})

const parseToken = (output, id) => new RegExp(`^\\s+${id}\\s+\\S+\\s+(\\S+)`, 'm').exec(output)?.[1]
const form = (values = {}, dataset = {}) => ({ dataset, elements: { namedItem: (name) => (name in values ? { value: values[name] } : null) } })
const submit = (store, kind, values, dataset, decision) => store.meta.bindings.submit[kind](store, form(values, dataset), { submitter: { value: decision } })
const page = (store) => renderAppHtml(store.getState(), store.meta)

test('catalog journey on the real server: the gate is applied by the server, requests are proposals, the registrar decides, execution needs step-up', { timeout: 40000 }, async (t) => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const dir = await mkdtemp(join(tmpdir(), 'catalog-api-'))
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
      // The server's own demonstration catalog has open conflicts, so its publication gate must refuse the draft.
      PLATFORM_DEMONSTRATION_DATA: 'true',
      HIGHERED_DATABASE_URL: '',
      PLATFORM_OIDC_STUB: '',
      PLATFORM_OIDC_ISSUER: '',
      HIGHERED_INSTITUTION_POLICY_FILE: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  child.stdout.on('data', (chunk) => { output += chunk })
  child.stderr.on('data', () => {})
  const exited = new Promise((resolve) => child.once('exit', resolve))
  t.after(async () => {
    child.kill()
    await exited
    await rm(dir, { recursive: true, force: true })
  })

  const deadline = Date.now() + 30000
  while (!/^\s+exec-demo[^\n]+\n/m.test(output)) {
    assert.ok(child.exitCode === null && Date.now() < deadline, 'isolated real platform starts')
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  await installAccessFixture(root,port,output)
  const catalogToken = parseToken(output, 'catalog-demo')
  const registrarToken = parseToken(output, 'registrar-demo')
  assert.ok(catalogToken && registrarToken)
  output = ''
  const base = `http://127.0.0.1:${port}`
  const modules = [catalogManagerModule, registrarCatalogModule]

  const manager = createHost({ modules, platform: { url: base, development: true, devToken: catalogToken } })
  await manager.ready
  assert.equal(manager.getState().actor.id, 'catalog-demo')
  assert.equal(manager.getState().role, 'catalog-manager')
  assert.equal(manager.getState().resources['catalog-published'].status, 'loaded')
  assert.equal(manager.setRole('registrar').ok, false, 'the catalog manager cannot open the registrar workspace')

  const refused = await submit(manager, 'catalog-api-publication', { releaseId: 'v2026.10.18-draft', summary: 'Publish the reviewed draft.' })
  assert.equal(refused.status, 403)
  assert.equal(refused.body.error.code, 'POLICY_DENIED')
  assert.match(page(manager), /publication gate refused this request/)

  manager.navigate('source-review')
  await new Promise((resolve) => setTimeout(resolve, 50))
  const values = { courseId: 'NPHS1520', field: 'credits', summary: 'Registrar import says 4 credits; the department says 3.' }
  const made = await submit(manager, 'catalog-api-source-review', values)
  assert.equal(made.status, 202, JSON.stringify(made.body))
  const id = made.body.proposal.id
  assert.equal((await submit(manager, 'catalog-api-source-review', values)).body.proposal.id, id, 'a repeated submission returns the first answer and makes no second proposal')
  assert.match(page(manager), new RegExp(`Server request <strong>${id}</strong>`))

  const registrar = createHost({ modules, platform: { url: base, development: true, devToken: registrarToken } })
  await registrar.ready
  assert.equal(registrar.getState().role, 'registrar')
  const queued = registrar.getState().resources['catalog-decisions'].data.queue.find((item) => item.id === id)
  assert.ok(queued, 'the request waits in the registrar inbox')
  assert.match(page(registrar), new RegExp(`data-id="${id}" data-revision="${queued.revision.replace(/\./g, '\\.')}"`))
  const approved = await submit(registrar, 'catalog-api-decision', { rationale: 'The department value is correct.' }, { id, revision: queued.revision }, 'approve')
  assert.equal(approved.status, 200, JSON.stringify(approved.body))
  assert.equal(approved.body.proposal.status, 'approved')
  assert.equal((await submit(registrar, 'catalog-api-decision', { rationale: 'Again.' }, { id, revision: queued.revision }, 'reject')).code, 'PROPOSAL_CHANGED', 'a decision from an out-of-date screen is not sent')
  const executed = await submit(registrar, 'catalog-api-decision', {}, { id, revision: approved.body.proposal.revision }, 'execute')
  assert.equal(executed.status, 403)
  assert.equal(executed.body.error.code, 'STEP_UP_REQUIRED')
  assert.doesNotMatch(page(registrar), /Alex Rivera|Fixture data/)
})
