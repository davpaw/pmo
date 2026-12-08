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
import { supportCoachModule, idOfficeModule, departmentAdminModule, accessAdminModule } from './index.js'

const freePort = () => new Promise(resolve => {
  const server = net.createServer().listen(0, '127.0.0.1', () => {
    const port = server.address().port
    server.close(() => resolve(port))
  })
})

test('all four Services roles use a real unpublished platform; published staff supports a governed access request', { timeout: 60000 }, async t => {
 const root = fileURLToPath(new URL('../../../', import.meta.url)), dir = await mkdtemp(join(tmpdir(), 'services-api-')), port = await freePort()
 const child = spawn(process.execPath, ['--import', 'data:text/javascript,process.loadEnvFile=()=>{}', 'scripts/serve-platform.mjs'], { cwd: root, env: { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: 'test', PLATFORM_HOST: '127.0.0.1', PLATFORM_PORT: String(port), PLATFORM_DATA_DIR: dir, PLATFORM_DEV_TOKENS: 'true', PLATFORM_DEMONSTRATION_DATA: 'false', HIGHERED_DATABASE_URL: '', PLATFORM_OIDC_STUB: '', PLATFORM_OIDC_ISSUER: '', HIGHERED_INSTITUTION_POLICY_FILE: '' }, stdio: ['ignore', 'pipe', 'pipe'] })
 let output = ''; child.stdout.on('data', chunk => { output += chunk }); child.stderr.on('data', () => {})
 const exited = new Promise(resolve => child.once('exit', resolve)); t.after(async () => { child.kill(); await exited; await rm(dir, { recursive: true, force: true }) })
 const deadline = Date.now() + 30000
 while (!/^\s+exec-demo[^\n]+\n/m.test(output)) { assert.ok(child.exitCode === null && Date.now() < deadline, 'isolated platform starts'); await new Promise(resolve => setTimeout(resolve, 50)) }
  await installAccessFixture(root,port,output)
 const token = id => { const value = new RegExp(`^\\s+${id}\\s+\\S+\\s+(\\S+)`, 'm').exec(output)?.[1]; assert.ok(value); return value }
 const url = `http://127.0.0.1:${port}`
 const call = async (who, path, body) => { const response = await fetch(url + path, { method: 'POST', headers: { authorization: `Bearer ${token(who)}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: response.status, body: await response.json() } }
 const publish = async (entity, rows) => { const staged = await call('admin-demo', '/v1/platform/imports', { entity, rows }); assert.equal(staged.status, 201, JSON.stringify(staged.body)); const done = await call('steward-demo', `/v1/platform/imports/${staged.body.import.id}/publish`, { rationale: 'Reviewed public test source records.' }); assert.equal(done.status, 200, JSON.stringify(done.body)) }
 for (const [module, who, role] of [[supportCoachModule, 'coach-demo', 'support-coach'], [idOfficeModule, 'id-office-demo', 'id-office'], [departmentAdminModule, 'dept-admin-demo', 'department-admin'], [accessAdminModule, 'access-demo', 'access-admin']]) {
  const store = createHost({ modules: [module], platform: { url, development: true, devToken: token(who) } }); await store.ready
  assert.equal(store.getState().role, role)
  assert.doesNotMatch(renderAppHtml(store.getState(), store.meta), /Waiting more than 7 days|E0001|S1000001|Beatriz Lowell/)
  assert.equal(store.requestRole, undefined); assert.equal(store.setIssueRule, undefined)
 }
 await publish('terms', [{ term_code: 'F26', name: 'Fall 2026', start_date: '2026-08-24', end_date: '2026-12-18' }])
 await publish('programs', [{ program_code: 'CS', title: 'Computer Science' }])
 await publish('students', [{ student_id: 'service-student', first_name: 'Test', last_name: 'Student', email: 'student@college.example', program_code: 'CS', term_code: 'F26', status: 'active' }])
 await publish('staff', [{ staff_id: 'service-staff', name: 'Published Staff', email: 'staff@college.example', role: 'advisor', department: 'Science' }])
 await publish('role_assignments', [{ staff_id: 'service-staff', role: 'advisor', scope: 'Science', granted_date: '2026-01-01', status: 'active' }])
 await publish('advising_relationships', [{ student_id: 'service-student', advisor_id: 'service-staff', kind: 'primary', status: 'active' }])
 const store = createHost({ modules: [departmentAdminModule], platform: { url, development: true, devToken: token('dept-admin-demo') } }); await store.ready
 const form = (values, dataset = {}) => ({ dataset, elements: { namedItem: name => ({ value: values[name] || '' }) } })
 await store.meta.bindings.submit['services-lookup'](store, form({ subject: 'service-staff', accessReason: 'Review this department role assignment.' }))
 assert.equal(store.getState().detail.status, 'loaded')
 const made = await store.meta.bindings.submit['services-request'](store, form({ role: 'advisor', scope: 'Science', action: 'remove', rationale: 'Review removal of this published assignment.' }, { operation: 'people.role-request' }))
 assert.equal(made.status, 202, JSON.stringify(made.body)); assert.equal(made.body.proposal.status, 'awaiting_approval')
 assert.match(renderAppHtml(store.getState(), store.meta), /awaiting_approval/)
})
