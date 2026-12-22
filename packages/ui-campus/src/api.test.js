import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import {
  housingCoordinatorModule, diningManagerModule, parkingManagerModule,
  safetyResponderModule, eventsModeratorModule, studentAffairsModule,
} from './index.js'

const modules = [housingCoordinatorModule, diningManagerModule, parkingManagerModule, safetyResponderModule, eventsModeratorModule, studentAffairsModule]
const response = (body, status = 200) => ({ status, json: async () => body })
const form = (values, dataset = {}) => ({ dataset, elements: { namedItem: name => ({ value: values[name] ?? '' }) } })
const connected = (roles, handler) => createHost({ modules, platform: { url: 'https://college.example', fetchImpl: async (url, options) => url.endsWith('/auth/session') ? response({ actor: { id: 'campus-person', roles } }) : handler(new URL(url).pathname, options) } })
const page = store => renderAppHtml(store.getState(), store.meta)

test('each connected campus role loads only its own server route and no seeded campus screen', async () => {
  const expected = {
    'housing-coordinator': ['/v1/housing/available-rooms', '/v1/housing/roommate-matches', '/v1/platform/inbox'],
    'dining-manager': ['/v1/dining/menu', '/v1/platform/inbox'],
    'parking-manager': ['/v1/parking/availability', '/v1/platform/inbox'],
    'safety-responder': ['/v1/safety/incident-status', '/v1/safety/disclosure-requests', '/v1/platform/inbox'],
    'events-moderator': ['/v1/platform/proposals', '/v1/campus-life/moderation-queue'],
    'student-affairs': ['/v1/platform/inbox'],
  }
  for (const [role, paths] of Object.entries(expected)) {
    const seen = []
    const store = connected([role], (path) => {
      seen.push(path)
      return response(path.endsWith('/inbox') ? { queue: [], recent: [] } : { data: { found: true, marker: `server-${role}` } })
    })
    await store.ready
    assert.equal(store.getState().role, role)
    assert.deepEqual(seen, paths)
    if (role === 'housing-coordinator') {
      assert.equal(store.getState().route, 'housing-home')
      assert.match(page(store), /Open Housing/)
      assert.doesNotMatch(page(store), /server-housing-coordinator/)
      store.navigate('housing'); await store.load()
    }
    assert.match(page(store), new RegExp(`server-${role}|No decisions for this office`))
    assert.doesNotMatch(page(store), /Inject a ledger fault|Gamma Hall|Sofia Alvarez/)
    assert.equal(typeof store.setHousingRule, 'undefined')
  }
})

test('student affairs decides only assigned campus proposals using the revision seen', async () => {
  const proposal = { id: 'message-1', status: 'awaiting_approval', revision: 'revision-1', workUnitIds: ['highered.campus-life.campus-message'] }
  const unrelated = { id: 'other-1', status: 'awaiting_approval', revision: 'revision-1', workUnitIds: ['highered.student-aid.aid-appeal'] }
  const writes = []
  const handler = (path, options) => {
    if (options.method === 'POST') { writes.push({ path, body: JSON.parse(options.body) }); return response({ proposal: { id: proposal.id, status: 'approved' } }) }
    return response({ queue: [proposal, unrelated], recent: [] })
  }
  const affairs = connected(['student-affairs'], handler)
  await affairs.ready
  assert.match(page(affairs), /message-1/)
  assert.doesNotMatch(page(affairs), /other-1/)
  assert.match(page(affairs), /data-form="campus-decision" data-id="message-1" data-revision="[^"]+"/)
  assert.deepEqual([...page(affairs).matchAll(/name="decision" value="([a-z]+)"/g)].map((match) => match[1]), ['approve', 'reject'])
  assert.doesNotMatch(page(affairs), /class="btn" name="decision"/)
  const binding = affairs.meta.bindings.submit['campus-decision']
  const input = form({ rationale: 'Reviewed audience and screening' }, { id: proposal.id, revision: proposal.revision })
  await binding(affairs, input, { submitter: { value: 'approve' } })
  await binding(affairs, input, { submitter: { value: 'approve' } })
  assert.deepEqual(writes, [{ path: '/v1/platform/proposals/message-1/approve', body: { rationale: 'Reviewed audience and screening', baseRevision: 'revision-1' } }])
  assert.match(page(affairs), /Server request message-1 is approved/)
  assert.equal((await binding(affairs, form({ rationale: 'Reason' }, { id: proposal.id, revision: 'old' }), { submitter: { value: 'reject' } })).code, 'PROPOSAL_CHANGED')

  const moderator = connected(['events-moderator'], handler)
  await moderator.ready
  assert.equal((await moderator.meta.bindings.submit['campus-decision'](moderator, input, { submitter: { value: 'approve' } })).code, 'PROPOSAL_CHANGED')
  assert.equal(writes.length, 1)
})

test('moderator announcements remain proposals and cannot publish directly', async () => {
  const writes = []
  const store = connected(['events-moderator'], (path, options) => {
    if (options.method === 'POST') { writes.push({ path, body: JSON.parse(options.body) }); return response({ proposal: { id: 'announcement-1', status: 'awaiting_approval' } }, 202) }
    return response({ data: { found: true, reports: [] } })
  })
  await store.ready
  assert.match(page(store), /Submit an announcement for review/)
  const binding = store.meta.bindings.submit['campus-announcement']
  const input = form({ summary: 'Fall cookout announcement for residents' })
  await binding(store, input)
  await binding(store, input)
  assert.equal(writes.length, 1)
  assert.deepEqual(writes[0], { path: '/v1/campus-life/campus-message', body: { summary: 'Fall cookout announcement for residents' } })
  assert.match(page(store), /announcement-1 is awaiting_approval/)
  assert.match(page(store), /this does not publish a message/i)
})

test('connected campus read failures, denied roles and expired sessions never reveal local records', async () => {
  for (const status of [206, 403, 404, 503]) {
    const store = connected(['safety-responder'], () => response({ error: { code: `HTTP_${status}` } }, status))
    await store.ready
    assert.doesNotMatch(page(store), /Gamma Hall|Inject a ledger fault|Sofia Alvarez/)
  }
  const denied = connected(['student'], () => response({ data: { found: true } }))
  await denied.ready
  assert.equal(denied.getState().identity.status, 'denied')
  const expired = connected(['safety-responder'], () => response({ error: { code: 'SESSION_EXPIRED' } }, 401))
  await expired.ready
  assert.equal(expired.getState().actor, null)
  assert.doesNotMatch(page(expired), /Gamma Hall|Inject a ledger fault/)
})
