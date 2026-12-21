import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { POLICY_LIST_PREFIX, POLICY_REQUEST_MESSAGES, SAMPLE_POLICY_REQUEST, isPolicyList, policyRequestsOf, renderPolicyRequests } from './policy-requests.js'
import { registrarModule } from './index.js'

// Step 8.16.12: the registrar sees the Provost's policy-change request with its projection, opens the affected list only on their own action, and decides it in the inbox.
const state = (language = 'en') => ({ preferences: { language, locale: language === 'es' ? 'es-US' : 'en-US' } })
const flat = (html) => String(html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const LIST_PATH = `${POLICY_LIST_PREFIX}?kind=add_prerequisite&course=BIO301&prerequisite=BIO201&term=F26`
const PROJECTION = { sectionsInvolved: 2, enrolledNow: 3, affected: { value: 2 }, graduationDelay: { value: null, reason: 'no_degree_requirement_source' }, capacity: { value: null, reason: 'no_forecast_source' }, cost: { value: null, reason: 'no_cost_source' } }
const ITEM = { id: 'pc1', status: 'awaiting_approval', workUnitIds: ['highered.academics.policy-change'], expiresAt: '2999-01-01T00:00:00Z', revision: '1.0.0.0', steps: [{ workUnitId: 'highered.academics.policy-change', payload: { change: { kind: 'add_prerequisite', courseId: 'BIO301', prerequisiteId: 'BIO201' }, projection: PROJECTION, affectedStudents: { count: 2, listPath: LIST_PATH } } }] }

test('only well-formed policy-change requests are shown, and a list path must be the registrar list', () => {
  assert.deepEqual(policyRequestsOf(undefined), [])
  assert.equal(policyRequestsOf([ITEM]).length, 1)
  assert.equal(policyRequestsOf([{ ...ITEM, steps: [{ workUnitId: 'highered.records.record-correction', payload: {} }] }]).length, 0)
  assert.equal(policyRequestsOf([{ ...ITEM, steps: [{ workUnitId: 'highered.academics.policy-change', payload: { change: { courseId: 'X' } } }] }]).length, 0, 'no projection, no card')
  const hostile = { ...ITEM, steps: [{ workUnitId: 'highered.academics.policy-change', payload: { ...ITEM.steps[0].payload, affectedStudents: { listPath: 'https://evil.example/students' } } }] }
  assert.equal(policyRequestsOf([hostile])[0].listPath, null)
})

test('the card labels the projection, says not loaded, and names the student list only as an action', () => {
  const text = flat(toHtml(renderPolicyRequests(state(), { requests: policyRequestsOf([ITEM]) })))
  assert.match(text, /Add BIO201 as a prerequisite of BIO301/)
  assert.match(text, /From the Provost/); assert.match(text, /Projection only/)
  assert.match(text, /Not loaded: Graduation delay, Capacity, and Cost/); assert.match(text, /Affected students/)
  assert.doesNotMatch(text, /nothing changes by approval alone|The Provost proposes/, 'what approval does is explained by About this page')
  assert.doesNotMatch(text, /S-0001/, 'no student is shown until the registrar opens the list')
  assert.match(flat(toHtml(renderPolicyRequests(state(), { requests: [] }))), /None waiting/)
})

test('Spanish carries the same keys and renders', () => {
  assert.deepEqual(Object.keys(POLICY_REQUEST_MESSAGES['es-US']).sort(), Object.keys(POLICY_REQUEST_MESSAGES['en-US']).sort())
  assert.match(flat(toHtml(renderPolicyRequests(state('es'), { requests: [SAMPLE_POLICY_REQUEST], prototype: true, live: false }))), /Solo proyección/)
})

test('the prototype opens its sample list only for the registrar', async () => {
  const store = createHost({ modules: [registrarModule] })
  await store.ready
  assert.equal(store.openPolicyList('sample-policy-1').ok, true)
  assert.equal(store.openPolicyList('other').ok, false)
  assert.match(flat(renderAppHtml(store.getState(), store.meta)), /SAMPLE-0012/)
})

const response = (body, status = 200) => ({ status, json: async () => body })
const rig = () => {
  const seen = []
  const store = createHost({ modules: [registrarModule], platform: { url: 'https://college.example', fetchImpl: async (url, options = {}) => {
    const address = new URL(url)
    if (address.pathname.endsWith('/auth/session')) return response({ actor: { id: 'registrar-1', roles: ['registrar'] } })
    seen.push(address.pathname + address.search)
    if (address.pathname === '/v1/platform/inbox') return response({ queue: [ITEM], recent: [] })
    if (address.pathname === POLICY_LIST_PREFIX) return response({ label: 'projection', change: { kind: 'add_prerequisite', courseId: 'BIO301', prerequisiteId: 'BIO201' }, students: ['S-0001', 'S-0002'], count: 2, reason: null })
    return response({ proposals: [] })
  } } })
  return { store, seen }
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 60))

test('connected: the request shows from the inbox, the list is read only when the registrar opens it, and the list is the detail view', async () => {
  const { store, seen } = rig()
  await store.ready; await settle()
  const home = flat(renderAppHtml(store.getState(), store.meta))
  assert.match(home, /Add BIO201 as a prerequisite of BIO301/)
  assert.doesNotMatch(home, /Prototype: this request/)
  assert.ok(!seen.some((entry) => entry.startsWith(POLICY_LIST_PREFIX)), 'the list is not read until it is opened')
  await store.meta.bindings.click['policy-list-open-live'](store, { dataset: { id: 'pc1', path: LIST_PATH } }); await settle()
  assert.ok(seen.includes(LIST_PATH))
  const opened = flat(renderAppHtml(store.getState(), store.meta))
  assert.match(opened, /S-0002/); assert.match(opened, /opening is recorded/)
  assert.equal(isPolicyList(store.getState().detail?.data), true)
})

test('connected: a path that is not the registrar list is refused and nothing is read', async () => {
  const { store, seen } = rig()
  await store.ready; await settle()
  const out = await store.meta.bindings.click['policy-list-open-live'](store, { dataset: { id: 'pc1', path: '/v1/platform/proposals' } })
  assert.equal(out.ok, false)
  assert.ok(!seen.some((entry) => entry.startsWith('/v1/platform/proposals?')))
})
