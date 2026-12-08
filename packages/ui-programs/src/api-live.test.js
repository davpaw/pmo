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
import { curriculumLeadModule, committeeModule, deanModule } from './index.js'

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

test('programs on the real server keep routing and decisions authoritative and never execute locally', { timeout: 40000 }, async (t) => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const dir = await mkdtemp(join(tmpdir(), 'programs-api-'))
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
  const leadToken = parseToken(output, 'curriculum-demo'), committeeToken = parseToken(output, 'committee-demo'), deanToken = parseToken(output, 'dean-demo')
  assert.ok(leadToken && committeeToken && deanToken)
  output = ''
  const modules = [curriculumLeadModule, committeeModule, deanModule]
  const platform = devToken => ({ url: `http://127.0.0.1:${port}`, development: true, devToken })
  const lead = createHost({ modules, platform: platform(leadToken) })
  await lead.ready
  assert.equal(lead.getState().role, 'curriculum-lead')
  assert.equal(lead.setRole('dean').ok, false)
  const revision = lead.getState().resources['programs-map'].data.data.revisions[0]
  const values = { reference: revision.id, rationale: 'Review the published requirement impact.' }
  const made = await submit(lead, 'programs-propose', values, { kind: 'requirement-change' })
  assert.equal(made.status, 202, JSON.stringify(made.body))
  const proposal = made.body.proposal
  assert.ok(proposal.id)
  assert.equal((await submit(lead, 'programs-propose', values, { kind: 'requirement-change' })).body.proposal.id, proposal.id)
  const reviewers = proposal.decision.requiredApprovals.map(item => item.role)
  assert.ok(reviewers.includes('dean') || reviewers.includes('curriculum-committee'))
  const reviewer = createHost({ modules, platform: platform(reviewers.includes('dean') ? deanToken : committeeToken) })
  await reviewer.ready
  const queued = reviewer.getState().resources['programs-inbox'].data.queue.find(item => item.id === proposal.id)
  assert.ok(queued)
  const decision = await submit(reviewer, 'programs-decision', { rationale: 'The recorded impact is acceptable.' }, { id: queued.id, revision: queued.revision }, 'approve')
  assert.equal(decision.status, 200, JSON.stringify(decision.body))
  assert.ok(['approved', 'awaiting_approval'].includes(decision.body.proposal.status))
  assert.equal((await submit(reviewer, 'programs-decision', { rationale: 'Again.' }, { id: queued.id, revision: queued.revision }, 'approve')).code, 'PROPOSAL_CHANGED')
  assert.doesNotMatch(page(reviewer), /value="execute"|Alex Rivera|Fixture data/)
  assert.match(page(reviewer), /Approval is not execution/)
})
