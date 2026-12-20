import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { POLICY_CHANGE_MESSAGES, POLICY_CHANGE_PATHS, renderPolicyChange, requestBody, sampleProjection } from './policy-change.js'
import { executiveModule } from './index.js'

// Step 8.16.11: the Provost's policy-change screen. The prototype uses a labelled sample; the connected screen shows the server's projection and files its request.
const state = (language = 'en') => ({ preferences: { language, locale: language === 'es' ? 'es-US' : 'en-US' } })
const flat = (html) => String(html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

test('the sample projection is a projection with unsourced figures not loaded, never zero', () => {
  const out = sampleProjection({ course: 'BIO 301', prerequisite: 'BIO 201' }).result
  assert.equal(out.label, 'projection')
  assert.equal(out.affected.value, 31)
  for (const name of ['graduationDelay', 'capacity', 'cost']) assert.equal(out[name].value, null, name)
  assert.deepEqual(sampleProjection({ course: 'CHEM 201', prerequisite: 'CHEM 101' }).result.affected, { value: null, reason: 'no_completion_records' })
  assert.equal(sampleProjection({ course: 'ZZZ 9', prerequisite: 'BIO 201' }).error, 'COURSE_UNKNOWN')
  assert.equal(sampleProjection({ course: 'BIO 301', prerequisite: 'bio301' }).error, 'PREREQUISITE_SELF')
  assert.equal(sampleProjection({ course: '', prerequisite: 'BIO 201' }).error, 'COURSE_REQUIRED')
})

test('the panel labels the projection, says not loaded, and sends nothing but the change', () => {
  const entered = { course: 'BIO 301', prerequisite: 'BIO 201' }
  const text = flat(toHtml(renderPolicyChange(state(), { form: entered, result: sampleProjection(entered).result })))
  assert.match(text, /A projection, not a decision/)
  assert.match(text, /Prototype: figures here come from sample data/)
  assert.match(text, /Graduation delay\s+not loaded/)
  assert.match(text, /Send to the registrar/)
  assert.deepEqual(Object.keys(requestBody(entered).payload).sort(), ['course', 'kind', 'prerequisite'], 'no figure from the screen is sent')
  const sent = flat(toHtml(renderPolicyChange(state(), { form: entered, result: sampleProjection(entered).result, sent: true })))
  assert.match(sent, /Nothing changes until the registrar decides/)
  assert.doesNotMatch(sent, /Send to the registrar/)
})

test('Spanish carries the same keys and renders', () => {
  assert.deepEqual(Object.keys(POLICY_CHANGE_MESSAGES['es-US']).sort(), Object.keys(POLICY_CHANGE_MESSAGES['en-US']).sort())
  const entered = { course: 'BIO 301', prerequisite: 'BIO 201' }
  assert.match(flat(toHtml(renderPolicyChange(state('es'), { form: entered, result: sampleProjection(entered).result }))), /Una proyección, no una decisión/)
})

test('the prototype runs and sends through the module actions', async () => {
  const store = createHost({ modules: [executiveModule] })
  await store.ready
  store.runPolicyChange({ course: 'BIO 301', prerequisite: 'BIO 201' })
  assert.equal(store.getState().policyChange.result.affected.value, 31)
  assert.equal(store.runPolicyChange({ course: 'ZZZ 9', prerequisite: 'BIO 201' }).ok, false)
  assert.equal(store.getState().policyChange.error, 'COURSE_UNKNOWN')
  assert.equal(store.sendPolicyChange().ok, false, 'nothing to send without a projection')
  store.runPolicyChange({ course: 'BIO 301', prerequisite: 'BIO 201' })
  assert.equal(store.sendPolicyChange().ok, true)
  assert.equal(store.getState().policyChange.sent, true)
})

const response = (body, status = 200) => ({ status, json: async () => body })
const IMPACT = { label: 'projection', notice: 'A projection', change: { kind: 'add_prerequisite', courseId: 'BIO301', prerequisiteId: 'BIO201' }, term: 'F26', sectionsInvolved: 2, enrolledNow: 3, affected: { value: 2, basis: 'x' }, graduationDelay: { value: null, reason: 'no_degree_requirement_source' }, capacity: { value: null, reason: 'no_forecast_source' }, cost: { value: null, reason: 'no_cost_source' } }
const rig = ({ filed = 202 } = {}) => {
  const seen = []
  const store = createHost({ modules: [executiveModule], platform: { url: 'https://college.example', fetchImpl: async (url, options = {}) => {
    const address = new URL(url), method = options.method ?? 'GET'
    if (address.pathname.endsWith('/auth/session')) return response({ actor: { id: 'exec-1', roles: ['executive'] } })
    seen.push({ path: address.pathname, search: address.search, method, body: options.body ? JSON.parse(options.body) : null })
    if (address.pathname === POLICY_CHANGE_PATHS.impact) return address.searchParams.get('course') === 'ZZZ9' ? response({ error: { code: 'COURSE_UNKNOWN' } }, 404) : response(IMPACT)
    if (method === 'POST' && address.pathname === POLICY_CHANGE_PATHS.request) return filed === 202 ? response({ proposal: { id: 'p1', status: 'awaiting_approval' } }, 202) : response({ error: { code: 'ROLE_REQUIRED' } }, 403)
    return response({ data: { found: true, columns: [], rows: [] } })
  } } })
  return { store, seen }
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 40))
const form = (course, prerequisite) => ({ elements: { namedItem: (name) => ({ value: name === 'course' ? course : prerequisite }) } })

test('connected: the server projection is shown, a refusal keeps what was typed, and sending files only the change', async () => {
  const { store, seen } = rig()
  await store.ready; await settle()
  await store.meta.bindings.submit['policy-change-live'](store, form('ZZZ9', 'BIO 201')); await settle()
  assert.match(flat(renderAppHtml(store.getState(), store.meta)), /No published section or enrollment names that course/)
  await store.meta.bindings.submit['policy-change-live'](store, form('BIO 301', 'BIO 201')); await settle()
  const shown = flat(renderAppHtml(store.getState(), store.meta))
  assert.match(shown, /Students enrolled now: 3/)
  assert.match(shown, /Students with no recorded completion of the prerequisite: 2/)
  assert.doesNotMatch(shown, /Prototype: figures here come from sample data/)
  await store.meta.bindings.click['policy-change-send-live'](store); await settle()
  const post = seen.find((call) => call.method === 'POST' && call.path === POLICY_CHANGE_PATHS.request)
  assert.deepEqual(post.body.payload, { kind: 'add_prerequisite', course: 'BIO 301', prerequisite: 'BIO 201' })
  assert.match(flat(renderAppHtml(store.getState(), store.meta)), /Nothing changes until the registrar decides/)
})

test('connected: a refused request says so and is not shown as sent', async () => {
  const { store } = rig({ filed: 403 })
  await store.ready; await settle()
  await store.meta.bindings.submit['policy-change-live'](store, form('BIO 301', 'BIO 201')); await settle()
  await store.meta.bindings.click['policy-change-send-live'](store); await settle()
  const shown = flat(renderAppHtml(store.getState(), store.meta))
  assert.match(shown, /The request was not sent/)
  assert.doesNotMatch(shown, /Nothing changes until the registrar decides/)
})
