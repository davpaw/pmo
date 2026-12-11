import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { aidModule } from './index.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const standalone = () => createHost({ modules: [aidModule], clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const app = (store, id) => store.getState().applications.find((item) => item.id === id)

test('the aid module runs alone and opens on the aid queue', () => {
  const store = standalone()
  assert.equal(store.getState().role, 'aid')
  assert.equal(store.getState().route, 'aid')
  assert.match(page(store), /To package/)
  assert.match(page(store), /Sofia Alvarez/)
})

test('the standalone appeals route has one main heading and a sample appeal with no dead controls', () => {
  const store = standalone()
  store.navigate('aid-appeals')
  const out = page(store)
  assert.equal((out.match(/<h1\b/g) || []).length, 1)
  assert.match(out, /Appeals awaiting review/)
  assert.match(out, /Sample appeal for this demonstration/)
  assert.doesNotMatch(out, /Open appeal/)
  const main = out.slice(out.indexOf('<main'), out.indexOf('</main>'))
  for (const button of main.matchAll(/<button\b([^>]*)>/g)) assert.match(button[1], /data-action=|type="submit"/)
})

test('only applicants with an aid case can be opened', () => {
  const store = standalone()
  assert.equal(store.selectApplication('app-priya').code, 'NOT_FOUND')
  assert.equal(store.selectApplication('app-sofia').ok, true)
  assert.match(page(store), /name="note"/)
})

test('a release needs a person, a known choice and a reason', () => {
  const store = standalone()
  assert.equal(store.releaseAid('app-sofia', 'maybe', 'Fine').code, 'UNKNOWN_DECISION')
  assert.equal(store.releaseAid('app-sofia', 'release', ' ').code, 'ACCESS_REASON_REQUIRED')
  assert.equal(store.releaseAid('app-priya', 'release', 'Fine').code, 'NOT_FOUND')
  assert.equal(app(store, 'app-sofia').aid.status, 'needs-package')
})

test('held aid sends nothing; released aid appears in the account only', () => {
  const store = standalone()
  const before = store.getState().notices.length
  assert.equal(store.releaseAid('app-sofia', 'hold', 'Verify income documents').ok, true)
  assert.equal(app(store, 'app-sofia').aid.status, 'on-hold')
  assert.equal(store.getState().notices.length, before)
  assert.equal(store.releaseAid('app-sofia', 'release', 'Documents verified').ok, true)
  assert.equal(app(store, 'app-sofia').aid.status, 'offered')
  const notice = store.getState().notices.find((item) => item.appId === 'app-sofia')
  assert.equal(notice.withheld, true)
  assert.equal(store.releaseAid('app-sofia', 'release', 'Again').code, 'NOT_READY')
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('aid holds no admissions or registrar powers', () => {
  const store = standalone()
  assert.equal(store.decideApplication('app-priya', 'admit', 'Fine').code, 'POLICY_DENIED')
  assert.equal(store.clearHold('app-chen', 'hold-id', 'Fine').code, 'POLICY_DENIED')
})

const response = (body, status = 200) => ({ status, json: async () => body })
const form = (values, dataset = {}) => ({ dataset, elements: { namedItem: name => ({ value: values[name] ?? '' }) } })
const connected = (roles, handler) => createHost({
  modules: [aidModule],
  platform: {
    url: 'https://college.example',
    fetchImpl: async (url, options) => url.endsWith('/auth/session')
      ? response({ actor: { id: 'aid-person', roles } })
      : handler(new URL(url), options),
  },
})
const appeal = { id: 'server-appeal', status: 'awaiting_approval', revision: 'revision-1', workUnitIds: ['highered.student-aid.aid-appeal'] }

test('connected aid shows only authorized aid requests and keeps applicant and continuing-student records distinct', async () => {
  const calls = []
  const store = connected(['financial_aid_reviewer'], (url, options) => {
    calls.push(`${options.method} ${url.pathname}${url.search}`)
    if (url.pathname.endsWith('/inbox')) return response({ queue: [appeal, { id: 'other', status: 'awaiting_approval', workUnitIds: ['highered.finances.payment-plan'] }], recent: [] })
    if (url.pathname.endsWith('/aid-summary')) return response({ data: { found: true, awards: [{ id: 'server-award', amount: 1000 }] } })
    return response({ proposals: [appeal] })
  })
  await store.ready
  assert.equal(store.getState().remote, true)
  assert.match(page(store), /server-appeal/)
  assert.doesNotMatch(page(store), /Sofia Alvarez|other|release the package/i)
  assert.match(page(store), /Package release and hold require the current authorized award record/)
  assert.equal(typeof store.releaseAid, 'undefined')
  await store.meta.bindings.submit['aid-lookup'](store, form({ kind: 'award', subject: 'student-1', accessReason: 'Aid review' }))
  assert.ok(calls.some(path => path.includes('/v1/student-aid/aid-summary?subject=student-1&accessReason=Aid+review')))
  assert.match(page(store), /Aid award summary|server-award/)
  assert.match(page(store), /continuing-student eligibility are separate/)
  assert.match(page(store), /href="#main"/)
})

test('aid review sends the server revision once; stale and unrelated requests are refused', async () => {
  const calls = []
  const store = connected(['financial_aid_reviewer'], (url, options) => {
    if (options.method === 'POST') {
      calls.push({ path: url.pathname, body: JSON.parse(options.body) })
      return response({ proposal: { id: appeal.id, status: 'approved' } })
    }
    return response({ queue: [appeal], recent: [] })
  })
  await store.ready
  const review = form({ rationale: 'Reviewed the supplied evidence' }, { id: appeal.id, revision: appeal.revision })
  const binding = store.meta.bindings.submit['aid-review']
  const first = await binding(store, review, { submitter: { value: 'approve' } })
  const again = await binding(store, review, { submitter: { value: 'approve' } })
  assert.equal(first.body.proposal.status, 'approved')
  assert.equal(again.body.proposal.status, 'approved')
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0], { path: '/v1/platform/proposals/server-appeal/approve', body: { rationale: 'Reviewed the supplied evidence', baseRevision: 'revision-1' } })
  assert.match(page(store), /Server request server-appeal is approved/)
  assert.equal((await binding(store, form({ rationale: 'Reason' }, { id: appeal.id, revision: 'old' }), { submitter: { value: 'reject' } })).code, 'PROPOSAL_CHANGED')
  assert.equal((await binding(store, form({ rationale: 'Reason' }, { id: 'other', revision: 'revision-1' }), { submitter: { value: 'reject' } })).code, 'PROPOSAL_CHANGED')
})

test('reviewer rule proposals remain server proposals and repeated submissions use one server request', async () => {
  let writes = 0
  const store = connected(['financial_aid_reviewer'], (url, options) => {
    if (options.method === 'POST') {
      writes++
      return response({ proposal: { id: 'rule-proposal', status: 'awaiting_approval' } }, 202)
    }
    return response({ queue: [], recent: [] })
  })
  await store.ready
  const binding = store.meta.bindings.submit['aid-rule-simulation']
  const input = form({ summary: 'Review scholarship threshold impact' })
  await binding(store, input)
  await binding(store, input)
  assert.equal(writes, 1)
  assert.match(page(store), /rule-proposal is awaiting_approval/)
  assert.match(page(store), /Approval and execution are separate server states/)
  const director = connected(['aid-director'], () => response({ queue: [], recent: [] }))
  await director.ready
  assert.equal((await director.meta.bindings.submit['aid-rule-simulation'](director, input)).code, 'ROLE_REQUIRED')
})

test('configured aid failures, absent records and expired identity never reveal seeded packages', async () => {
  for (const status of [206, 403, 404, 503]) {
    const store = connected(['financial_aid_reviewer'], () => response({ error: { code: `HTTP_${status}` } }, status))
    await store.ready
    assert.doesNotMatch(page(store), /Sofia Alvarez|To package|Release aid/)
  }
  const offline = connected(['financial_aid_reviewer'], () => { throw Error('offline') })
  await offline.ready
  assert.doesNotMatch(page(offline), /Sofia Alvarez|To package/)
  const denied = connected(['student'], () => response({ queue: [] }))
  await denied.ready
  assert.equal(denied.getState().identity.status, 'denied')
  const expired = connected(['financial_aid_reviewer'], () => response({ error: { code: 'SESSION_EXPIRED' } }, 401))
  await expired.ready
  assert.equal(expired.getState().actor, null)
  assert.doesNotMatch(page(expired), /Sofia Alvarez|To package/)
})
