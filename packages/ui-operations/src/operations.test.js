import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { campusDashboard, operationsModule, serviceHealth } from './index.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const standalone = () => createHost({ modules: [operationsModule], clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)

test('the operations module runs alone, as the admin role, on the health screen', () => {
  const store = standalone()
  assert.equal(store.getState().role, 'admin')
  assert.equal(store.getState().route, 'ops')
  assert.deepEqual(store.meta.routes.admin.map((route) => route.id), ['ops', 'studio'])
  assert.match(page(store), /Operations/)
})

test('a fault breaks the chain, pauses writes, and recovery needs a reason', () => {
  const store = standalone()
  assert.equal(store.injectFault().ok, true)
  assert.equal(store.getState().platform.mode, 'degraded')
  assert.equal(verifyLedger(store.getState().ledger).ok, false)
  assert.match(page(store), /paused/i)
  assert.equal(store.injectFault().code, 'NOT_READY')
  assert.equal(store.recover('').code, 'ACCESS_REASON_REQUIRED')
  assert.equal(store.recover('Restored from the nightly backup').ok, true)
  assert.equal(store.getState().platform.mode, 'normal')
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
  assert.equal(store.getState().ledger.at(-1).action, 'platform.recovered')
})

test('while paused, policy review is blocked too', () => {
  const store = standalone()
  store.injectFault()
  assert.equal(store.reviewDraft('draft-x', 'approve', 'fine').ok, false)
})

test('recovering when nothing is wrong is refused', () => {
  const store = standalone()
  assert.equal(store.recover('no reason needed').code, 'NOT_READY')
})

test('service health reflects the degraded mode', () => {
  assert.equal(serviceHealth('normal').every((service) => service.status === 'up'), true)
  const degraded = serviceHealth('degraded')
  assert.equal(degraded.find((service) => service.id === 'ledger').status, 'failed')
  assert.equal(degraded.find((service) => service.id === 'proposals').status, 'read-only')
})

test('Operations can review policy but cannot author it', () => {
  const store = standalone()
  assert.equal(store.can('policy.review'), true)
  assert.equal(store.can('policy.author'), false)
  assert.equal(store.createDraft('pol-overload', 20).code, 'POLICY_DENIED')
})

test('the operations screen shows campus space, with the exceptions that need attention', () => {
  const html = page(standalone())
  assert.match(html, /Campus space/)
  assert.match(html, /Gamma Hall is closed/)
  assert.match(html, /Second floor rooms unavailable/)
  assert.match(html, /Buildings not fully open/)
})

test('the campus dashboard puts the closed building, the double booking and the late repair first', () => {
  const board = campusDashboard()
  assert.deepEqual(board.exceptions.map((item) => item.kind).slice(0, 3), ['building-closed', 'double-booked', 'maintenance-overdue'])
  assert.deepEqual(board.notRecorded, [])
  assert.equal(board.kpis.roomsInUse, 2, 'AH-101 and BH-201 have a class from 10:00 to 11:00')
})

const response = (body, status = 200) => ({ status, json: async () => body })
const connected = (roles, handler) => createHost({
  modules: [operationsModule],
  platform: {
    url: 'https://college.example',
    fetchImpl: async (url, options) => url.endsWith('/auth/session')
      ? response({ actor: { id: 'signed-in-person', roles } })
      : handler(new URL(url).pathname, options),
  },
})

test('connected operations uses server health, integrity and facility records without demo recovery', async () => {
  const paths = []
  const store = connected(['institution-admin'], (path) => {
    paths.push(path)
    if (path.endsWith('/health')) return response({ status: 'degraded' })
    if (path.endsWith('/verify')) return response({ ok: false, brokenAt: 8 })
    return response({ found: true, buildings: [{ name: 'Server Hall', status: 'closed', maintenance: [] }] })
  })
  await store.ready
  assert.deepEqual(paths, ['/v1/platform/health', '/v1/platform/audit/verify', '/v1/operations/facility-status'])
  assert.equal(store.getState().remote, true)
  assert.match(page(store), /Server Hall|server hall/i)
  assert.match(page(store), /Recovery and fault injection are not available/)
  assert.match(page(store), /combined campus exception board is not available/)
  assert.doesNotMatch(page(store), /Inject a ledger fault|Recover from backup|Gamma Hall/)
  assert.equal(typeof store.injectFault, 'undefined')
  assert.equal(typeof store.recover, 'undefined')
  assert.match(page(store), /href="#main"/)
})

test('connected policy review uses server draft ids once and never grants an admin reviewer powers', async () => {
  let writes = 0
  const handler = (path, options) => {
    if (options.method === 'POST') { writes++; return response({ draft: { id: 'server-draft', status: 'approved' } }) }
    return response(path.endsWith('/drafts')
      ? { drafts: [{ id: 'server-draft', status: 'in-review', policy: { title: 'Server policy' } }] }
      : { active: [] })
  }
  const reviewer = connected(['policy-reviewer'], handler)
  await reviewer.ready
  reviewer.navigate('studio')
  await reviewer.load()
  assert.match(page(reviewer), /data-form="api-policy-review" data-id="server-draft"/)
  assert.deepEqual([...page(reviewer).matchAll(/name="decision" value="([a-z]+)"/g)].map((match) => match[1]), ['approve', 'reject'])
  const domain = reviewer.meta.platform.admin.domain
  const path = '/v1/platform/policies/drafts/server-draft/review'
  assert.equal((await domain.submit(reviewer, path, { decision: 'approve', rationale: 'Independent review' })).status, 200)
  await domain.submit(reviewer, path, { decision: 'approve', rationale: 'Independent review' })
  assert.equal(writes, 1)
  assert.equal(domain.allows('/v1/platform/policies/drafts/server-draft/publish', 'POST'), false)

  const admin = connected(['institution-admin'], handler)
  await admin.ready
  admin.navigate('studio')
  await admin.load()
  assert.doesNotMatch(page(admin), /data-form="api-policy-review"/)
  const refused = await admin.meta.platform.admin.domain.submit(admin, path, { decision: 'approve', rationale: 'No role' })
  assert.equal(refused.code, 'ROLE_REQUIRED')
})

test('connected read failures and expired sessions do not show demonstration facts', async () => {
  for (const status of [206, 403, 404, 503]) {
    const store = connected(['institution-admin'], () => response({ error: { code: `HTTP_${status}` } }, status))
    await store.ready
    assert.doesNotMatch(page(store), /Gamma Hall|Inject a ledger fault|Recover from backup/)
  }
  const offline = connected(['institution-admin'], () => { throw Error('offline') })
  await offline.ready
  assert.doesNotMatch(page(offline), /Gamma Hall|Inject a ledger fault/)
  const expired = connected(['institution-admin'], () => response({ error: { code: 'SESSION_EXPIRED' } }, 401))
  await expired.ready
  assert.equal(expired.getState().actor, null)
  assert.doesNotMatch(page(expired), /Gamma Hall|Inject a ledger fault/)
})
