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
import { createGovernanceApi, governanceResources } from './index.js'

const freePort = () => new Promise(resolve => { const server = net.createServer().listen(0, '127.0.0.1', () => { const port = server.address().port; server.close(() => resolve(port)) }) })
test('policy domain follows real server draft, simulation, independent review and publication', { timeout: 40000 }, async t => {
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
  const tokenFor = id => new RegExp(`^\\s+${id}\\s+\\S+\\s+(\\S+)`, 'm').exec(output)?.[1]
  const authorToken = tokenFor('author-demo'), reviewerToken = tokenFor('reviewer-1')
  assert.ok(authorToken && reviewerToken)
  output = ''
  const make = (roles, domain, token) => createHost({ modules: [{ id: 'policy-live', role: { id: 'workspace', label: 'Policy', landing: 'studio' }, routes: [{ id: 'studio', label: 'Studio' }], platform: { roles, domain, routes: { studio: [governanceResources.policies, governanceResources.drafts] } } }], platform: { url: `http://127.0.0.1:${port}`, development: true, devToken: token } })
  const domain = createGovernanceApi({ author: true })
  const author = make(['policy-author'], domain, authorToken)
  await author.ready
  const candidate = { id: 'test-review-limit', title: 'Review high amounts', kind: 'approval_threshold', effectiveFrom: '2035-01-01', conditions: [{ source: { path: 'request.amount' }, operator: 'gte', value: 50000 }], effect: 'require_approval', approverRole: 'registrar', explanation: 'Large amounts require review', authority: 'institution', objective: 'Review high amounts' }
  const first = await domain.submit(author, '/v1/platform/policies/drafts', { policy: candidate, changeNote: 'Establish review threshold' })
  assert.equal(first.status, 201, JSON.stringify(first.body))
  const path = `/v1/platform/policies/drafts/${first.body.draft.id}`
  assert.equal((await domain.submit(author, `${path}/publish`, {})).status, 409)
  assert.equal((await domain.submit(author, `${path}/simulate`, {})).status, 200)
  assert.equal((await domain.submit(author, `${path}/submit`, {})).status, 200)
  const reviewDomain = createGovernanceApi({ reviewer: true })
  const reviewer = make(['policy-reviewer'], reviewDomain, reviewerToken)
  await reviewer.ready
  const reviewed = await reviewDomain.submit(reviewer, `${path}/review`, { decision: 'approve', rationale: 'Independent review of the simulation' })
  assert.equal(reviewed.status, 200, JSON.stringify(reviewed.body))
  assert.equal(reviewed.body.draft.status, 'approved')
  // A confirmed refusal may be explicitly retried after independent approval.
  const publisher = author
  await publisher.refresh()
  const published = await domain.submit(publisher, `${path}/publish`, {})
  assert.equal(published.status, 200, JSON.stringify(published.body))
  assert.equal(published.body.policy.version, 1)
  assert.ok(publisher.getState().resources.policies.data.history.some(policy => policy.id === candidate.id))
  assert.doesNotMatch(renderAppHtml(publisher.getState(), publisher.meta), /Alex Rivera|Fixture data/)
})
