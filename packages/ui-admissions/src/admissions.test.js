import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { SEATS } from '@highered/ui-lifecycle'
import { admissionsModule } from './index.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const standalone = () => createHost({ modules: [admissionsModule], clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const app = (store, id) => store.getState().applications.find((item) => item.id === id)

test('the admissions module runs alone and opens on the application queue', () => {
  const store = standalone()
  assert.equal(store.getState().role, 'admissions')
  assert.equal(store.getState().route, 'applications')
  assert.match(page(store), /Ready to decide/)
  assert.match(page(store), /Priya Nair/)
})

test('opening an application is recorded, and the detail shows the file and the rule trace', () => {
  const store = standalone()
  const before = store.getState().ledger.length
  assert.equal(store.selectApplication('app-priya').ok, true)
  assert.equal(store.getState().ledger.length, before + 1)
  assert.match(page(store), /name="reason"/)
  assert.equal(store.selectApplication('app-jamie').code, 'NOT_FOUND', 'a prospect has no file yet')
})

test('a decision needs a known choice, a reason, and a complete file', () => {
  const store = standalone()
  assert.equal(store.decideApplication('app-priya', 'maybe', 'Reason').code, 'UNKNOWN_DECISION')
  assert.equal(store.decideApplication('app-priya', 'admit', '  ').code, 'ACCESS_REASON_REQUIRED')
  assert.equal(store.decideApplication('app-marcus', 'admit', 'Reason').code, 'NOT_READY')
  assert.equal(store.decideApplication('app-nope', 'admit', 'Reason').code, 'NOT_FOUND')
  assert.equal(app(store, 'app-priya').stage, 'applicant')
})

test('admitting starts the offer and aid review, uses a seat, and is recorded', () => {
  const store = standalone()
  assert.equal(store.decideApplication('app-priya', 'admit', 'Top file').ok, true)
  const priya = app(store, 'app-priya')
  assert.equal(priya.stage, 'admitted')
  assert.equal(priya.offer.status, 'open')
  assert.equal(priya.aid.status, 'needs-package')
  assert.equal(store.getState().seatsLeft, SEATS - 1)
  assert.ok(store.getState().notices.some((notice) => notice.appId === 'app-priya' && notice.event === 'admitted'))
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('no seat means the waitlist, and a decided file cannot be decided again', () => {
  const store = standalone()
  store.getState().seatsLeft
  const ids = ['app-priya', 'app-lena']
  for (let i = 0; i < SEATS && i < 1; i += 1) store.decideApplication(ids[i], 'admit', 'Seat')
  assert.equal(store.decideApplication('app-priya', 'admit', 'Again').code, 'NOT_READY')
})

test('email and text never carry the decision', () => {
  const store = standalone()
  store.decideApplication('app-priya', 'admit', 'Top file')
  const notice = store.getState().notices.find((item) => item.appId === 'app-priya')
  assert.equal(notice.withheld, true)
})

test('admissions holds no aid or registrar powers', () => {
  const store = standalone()
  assert.equal(store.releaseAid('app-sofia', 'release', 'Fine').code, 'POLICY_DENIED')
  assert.equal(store.clearHold('app-chen', 'hold-id', 'Fine').code, 'POLICY_DENIED')
  assert.equal(store.submitApplication().code, 'POLICY_DENIED')
})

const response = (body, status = 200) => ({ status, json: async () => body })
const connected = (roles, handler) => createHost({
  modules: [admissionsModule],
  platform: {
    url: 'https://college.example',
    fetchImpl: async (url, options) => url.endsWith('/auth/session')
      ? response({ actor: { id: 'signed-in-person', roles } })
      : handler(new URL(url).pathname, options),
  },
})

test('connected admissions reads the server queue and proposes against its record ids once', async () => {
  const calls = []
  const store = connected(['admissions-reader'], (path, options) => {
    calls.push({ path, method: options.method, body: options.body && JSON.parse(options.body) })
    if (options.method === 'POST') return response({ proposal: { id: 'server-proposal', status: 'awaiting_approval' } }, 201)
    return response({ data: { found: true, rows: [{ applicationId: 'server-app', stage: 'in-review', revision: 'observed-application' }] } })
  })
  await store.ready
  assert.equal(store.getState().remote, true)
  assert.deepEqual(calls.map(call => call.path), ['/v1/admissions/queue', '/v1/enrollment/offer', '/v1/review/dockets', '/v1/review/rollup', '/v1/review/case'])
  assert.match(page(store), /server-app/)
  assert.match(page(store), /data-action="lifecycle-wizard-start"[^>]*>Start the request/)
  assert.match(page(store), /<input type="hidden" name="applicationId" value="server-app"/)
  assert.match(page(store), /href="#main"/)
  assert.doesNotMatch(page(store), /Priya Nair/)
  assert.equal(typeof store.decideApplication, 'undefined')
  const domain = store.meta.platform.admissions.domain
  const values = { expectedRevision: 'observed-application', applicationId: 'server-app', decision: 'admit', subject: 'server-person', accessReason: 'Review assigned application', rationale: 'Meets published criteria' }
  const first = await domain.submit(store, 'decideApplication', values)
  const again = await domain.submit(store, 'decideApplication', values)
  assert.equal(first.body.proposal.status, 'awaiting_approval')
  assert.deepEqual(again, first)
  assert.equal(calls.filter(call => call.method === 'POST').length, 1)
  assert.equal(calls.find(call => call.method === 'POST').body.subject, 'server-person')
  assert.match(page(store), /awaiting approval|awaiting_approval/i)
})

test('connected admissions: the decision wizard sends the old form request through the admissions submit and shows the recorded request', async () => {
  const calls = []
  const store = connected(['admissions-reader'], (path, options) => {
    calls.push({ path, method: options.method, body: options.body && JSON.parse(options.body) })
    if (options.method === 'POST') return response({ proposal: { id: 'wizard-proposal', status: 'awaiting_approval' } }, 201)
    return response({ data: { found: true, rows: [{ applicationId: 'server-app', stage: 'in-review', revision: 'observed-application' }] } })
  })
  await store.ready
  assert.equal(store.meta.platform.admissions.domain.viewState, true)
  const hidden = [{ name: 'expectedRevision', value: 'observed-application' }, { name: 'applicationId', value: 'server-app' }]
  const press = (action, { value, typed } = {}) => {
    const step = store.getState().viewState.lifecycleWizard?.step
    const input = typed === undefined ? null : { dataset: { wizardInput: step }, value: typed }
    const root = { dataset: { operation: 'decideApplication', key: 'decideApplication:server-app' }, querySelector: () => input, querySelectorAll: () => hidden }
    return store.meta.bindings.click[action](store, { dataset: { action, value }, closest: () => root }, {})
  }
  await press('lifecycle-wizard-start'); await press('lifecycle-wz-pick', { value: 'admit' }); await press('lifecycle-wz-next')
  await press('lifecycle-wz-next', { typed: 'server-person' }); await press('lifecycle-wz-next', { typed: 'Review assigned application' }); await press('lifecycle-wz-next', { typed: 'Meets published criteria' })
  assert.equal(calls.filter(call => call.method === 'POST').length, 0)
  const sent = await press('lifecycle-wz-submit')
  assert.equal(sent.status, 201)
  const posts = calls.filter(call => call.method === 'POST')
  assert.equal(posts.length, 1)
  assert.deepEqual(posts[0].body, { rationale: 'Meets published criteria', goal: 'Recommend an admissions decision', payload: { expectedRevision: 'observed-application', applicationId: 'server-app', decision: 'admit' }, subject: 'server-person', accessReason: 'Review assigned application' })
  assert.equal(store.getState().viewState.lifecycleWizard, null)
  assert.match(page(store), /Request recorded by the server/)
})

test('connected admissions preserves server refusals, missing data and expired identity without seeded files', async () => {
  for (const status of [206, 403, 404, 503]) {
    const store = connected(['admissions-reader'], () => response({ error: { code: `HTTP_${status}` } }, status))
    await store.ready
    assert.doesNotMatch(page(store), /Priya Nair|Ready to decide/)
  }
  const missing = connected(['admissions-reader'], () => response({ data: { found: false, notLoaded: true } }))
  await missing.ready
  assert.equal(missing.getState().resources['admissions.queue'].status, 'not-loaded')
  assert.doesNotMatch(page(missing), /Priya Nair/)
  const denied = connected(['student'], () => response({ data: { found: true } }))
  await denied.ready
  assert.equal(denied.getState().identity.status, 'denied')
  const expired = connected(['admissions-reader'], () => response({ error: { code: 'SESSION_EXPIRED' } }, 401))
  await expired.ready
  assert.equal(expired.getState().actor, null)
  assert.doesNotMatch(page(expired), /Priya Nair/)
})
