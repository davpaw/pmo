import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { recruitingModule, enrollmentManagerModule, talentLeadModule } from './index.js'

const modules = [recruitingModule, enrollmentManagerModule, talentLeadModule]
const response = (body, status = 200) => ({ status, json: async () => body })
const form = (values, dataset = {}) => ({ dataset, elements: { namedItem: name => ({ value: values[name] ?? '' }) } })
const connected = (roles, handler) => createHost({ modules, platform: { url: 'https://college.example', fetchImpl: async (url, options) => url.endsWith('/auth/session') ? response({ actor: { id: 'recruiting-person', roles } }) : handler(new URL(url).pathname + new URL(url).search, options) } })
const page = store => renderAppHtml(store.getState(), store.meta)

test('connected roles load their server data and never construct the seeded campaign store', async () => {
  const expected = { recruiter: '/v1/recruiting/cohort', 'enrollment-manager': '/v1/platform/inbox', 'talent-lead': '/v1/platform/inbox' }
  for (const [role, path] of Object.entries(expected)) {
    const seen = []
    const store = connected([role], request => { seen.push(request); return response(request.endsWith('/inbox') ? { queue: [], recent: [] } : { data: { found: true, size: 12345, byStage: { consented: 12345 } } }) })
    await store.ready
    assert.equal(store.getState().role, role)
    assert.deepEqual(seen, [path])
    assert.equal(typeof store.createCampaign, 'undefined')
    assert.doesNotMatch(page(store), /Sent to .* contacts|Prospect P-/)
    assert.match(page(store), role === 'recruiter' ? /12,345/ : /No campaign decisions are waiting/)
  }
})

test('recruiter reads an authorized target and submits one governed campaign proposal', async () => {
  const calls = []
  const store = connected(['recruiter'], (path, options) => {
    calls.push({ path, method: options.method, body: options.body && JSON.parse(options.body) })
    if (options.method === 'POST') return response({ proposal: { id: 'campaign-1', status: 'awaiting_approval' } }, 202)
    return response(path.includes('/proposals') ? { proposals: [] } : { data: { found: true, size: 12, excludedNoConsent: 3 } })
  })
  await store.ready
  await store.meta.bindings.submit['recruiting-target'](store, form({ targetKind: 'international', channel: 'email' }))
  assert.equal(calls.at(-1).path, '/v1/recruiting/cohort?targetKind=international&channel=email')
  assert.match(page(store), /excluded No Consent|excluded no consent/i)
  store.navigate('campaigns')
  await new Promise(resolve => setTimeout(resolve, 20))
  const binding = store.meta.bindings.submit['recruiting-campaign']
  const input = form({ targetKind: 'international', summary: 'Invite consenting international prospects' })
  await binding(store, input)
  await binding(store, input)
  assert.equal(calls.filter(call => call.method === 'POST').length, 1)
  assert.deepEqual(calls.find(call => call.method === 'POST'), { path: '/v1/recruiting/campaign', method: 'POST', body: { summary: 'Invite consenting international prospects', payload: { targetKind: 'international' } } })
  assert.match(page(store), /campaign-1/); assert.match(page(store), /awaiting_approval/)
  assert.match(page(store), /does not send a message/)
})

test('only server-assigned campaign decisions can be made with the current revision', async () => {
  const item = { id: 'campaign-2', revision: 'r2', status: 'awaiting_approval', workUnitIds: ['highered.recruiting.campaign'] }
  const unrelated = { id: 'other-2', revision: 'r2', status: 'awaiting_approval', workUnitIds: ['highered.student-aid.aid-appeal'] }
  const writes = []
  const handler = (path, options) => {
    if (options.method === 'POST') { writes.push(path); return response({ proposal: { id: item.id, status: 'approved' } }) }
    return response({ queue: [item, unrelated], recent: [] })
  }
  const manager = connected(['enrollment-manager'], handler)
  await manager.ready
  assert.match(page(manager), /campaign-2/)
  assert.doesNotMatch(page(manager), /other-2/)
  assert.match(page(manager), /data-form="recruiting-decision" data-id="campaign-2" data-revision="r2"/)
  assert.deepEqual([...page(manager).matchAll(/name="decision" value="([a-z]+)"/g)].map((match) => match[1]), ['approve', 'reject'])
  assert.doesNotMatch(page(manager), /class="btn" name="decision"/)
  const binding = manager.meta.bindings.submit['recruiting-decision']
  const input = form({ rationale: 'Reviewed consent and audience' }, { id: item.id, revision: item.revision })
  await binding(manager, input, { submitter: { value: 'approve' } })
  await binding(manager, input, { submitter: { value: 'approve' } })
  assert.deepEqual(writes, ['/v1/platform/proposals/campaign-2/approve'])
  assert.equal((await binding(manager, form({ rationale: 'Reason' }, { id: item.id, revision: 'old' }), { submitter: { value: 'reject' } })).code, 'PROPOSAL_CHANGED')
  const recruiter = connected(['recruiter'], handler)
  await recruiter.ready
  assert.equal((await recruiter.meta.bindings.submit['recruiting-decision'](recruiter, input, { submitter: { value: 'approve' } })).code, 'ROLE_REQUIRED')
})

test('partial, denied, missing, unavailable and expired reads never show a local audience', async () => {
  for (const status of [206, 403, 404, 503]) {
    const store = connected(['recruiter'], () => response({ error: { code: `HTTP_${status}` } }, status))
    await store.ready
    assert.doesNotMatch(page(store), /Prospect P-|Sent to .* contacts/)
  }
  const denied = connected(['student'], () => response({ data: { found: true } }))
  await denied.ready
  assert.equal(denied.getState().identity.status, 'denied')
  const expired = connected(['recruiter'], () => response({ error: { code: 'SESSION_EXPIRED' } }, 401))
  await expired.ready
  assert.equal(expired.getState().actor, null)
})

test('missing and partial proposal reads cannot create a campaign; offline data cannot approve it', async () => {
 for (const body of [{ data: { found: false, notLoaded: true } }, { partial: true, proposals: [] }, { data: { loaded: false } }]) {
  let writes = 0
  const store = connected(['recruiter'], (path, options) => { if (options.method === 'POST') writes++; return response(body) })
  await store.ready; store.navigate('campaigns'); await new Promise(resolve => setTimeout(resolve, 0))
  assert.doesNotMatch(page(store), /data-form="recruiting-campaign"/)
  assert.equal((await store.meta.bindings.submit['recruiting-campaign'](store, form({ targetKind: 'student', summary: 'A request.' }))).code, 'NOT_READY')
  assert.equal(writes, 0)
 }
})
test('aggregate counts follow preferences and the audience projection excludes person rows', async () => {
 const store = connected(['recruiter'], () => response({ data: { found: true, size: 12345, prospects: [{ name: 'PRIVATE AUDIENCE CANARY' }], ids: ['private-id'], byStage: { consented: 12345 } } }))
 await store.ready
 assert.match(page(store), /12,345/); assert.doesNotMatch(page(store), /PRIVATE AUDIENCE CANARY|private-id/)
 store.setPreferences({ language: 'es-US', locale: 'de-DE', textSize: 1.25, reducedMotion: true })
 assert.match(page(store), /12\.345/); assert.match(page(store), /Consultar audiencia autorizada/)
 store.setConnection(false)
 assert.equal((await store.meta.bindings.submit['recruiting-target'](store, form({ targetKind: 'student', channel: 'email' }))).code, 'NOT_READY')
})
