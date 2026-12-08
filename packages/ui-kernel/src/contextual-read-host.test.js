import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost } from './host.js'
import { renderAppHtml } from './shell.js'

// Step 8.1.9: typed, governed inputs for contextual reads in the shared intent flow.

const PARAMS = [
  { name: 'major', type: 'major', required: false, label: 'read.param.major' },
  { name: 'subject', type: 'subject', required: false, label: 'read.param.subject' },
  { name: 'accessReason', type: 'accessReason', required: false, label: 'read.param.accessReason' },
]
const SERVICE = { workUnitId: 'highered.programs.program-details', label: 'Inspect a program definition', effect: 'read', method: 'GET', path: '/v1/programs/program-details', parameters: PARAMS, parameterContract: '2026-12-08.contextual-read.v1' }
const PLAIN = { workUnitId: 'highered.academics.academic-plan', label: 'Show my plan', effect: 'read', method: 'GET', path: '/v1/academics/academic-plan' }
const module = { id: 'test', role: { id: 'viewer', landing: 'home', label: 'Viewer' }, routes: [{ id: 'home', label: 'Records' }], state: () => { throw Error('no seeds') }, platform: { roles: ['reader'], routes: { home: [] } } }
const response = (body, status = 200) => ({ status, json: async () => body })

/** A signed-in host. `service` is what the route answers; every call is recorded so a test can see what was sent. */
const rig = async ({ service = SERVICE, read = () => response({ data: { found: true, majorName: 'Theatre Arts, BA' } }), preferences } = {}) => {
  const calls = []
  const store = createHost({ modules: [module], ...(preferences ? { preferences } : {}), platform: { url: 'https://college.example', fetchImpl: async (url, options = {}) => {
    const u = new URL(url)
    calls.push({ method: options.method || 'GET', path: u.pathname + u.search })
    if (u.pathname.endsWith('session')) return response({ actor: { id: 'person-a', roles: ['reader'] } })
    if (u.pathname === '/v1/platform/ai/route') return response({ service, source: 'rules' })
    return read(u)
  } } })
  await store.ready
  return { store, calls }
}
const page = (store) => renderAppHtml(store.getState(), store.meta)

test('a routed read with typed inputs shows labelled fields, and nothing is read until the person confirms', async () => {
  const { store, calls } = await rig()
  await store.ask('What does the theatre major require?')
  const html = page(store)
  assert.match(html, /<form data-form="read-inputs">/)
  assert.match(html, /<label for="read-input-major">Program name<\/label>/)
  assert.match(html, /maxlength="120"/)
  assert.ok(!calls.some((call) => call.path.startsWith('/v1/programs')), 'the suggestion alone read nothing')
})

test('labels and messages follow the language of the person', async () => {
  const { store } = await rig({ preferences: { language: 'es-US', locale: 'es-US' } })
  await store.ask('¿Qué requiere la especialidad de teatro?')
  assert.match(page(store), /Nombre del programa/)
  assert.match(page(store), /Deja un campo vacío/)
})

test('a confirmed read calls only the registered path with the declared inputs, and makes no write', async () => {
  const { store, calls } = await rig()
  await store.ask('theatre')
  const sent = await store.submitSuggestion({ major: 'Theatre Arts, BA' })
  assert.equal(sent.status, 200)
  const reads = calls.filter((call) => call.path.startsWith('/v1/programs'))
  assert.deepEqual(reads, [{ method: 'GET', path: '/v1/programs/program-details?major=Theatre%20Arts%2C%20BA' }])
  assert.ok(!calls.some((call) => call.method !== 'GET' && call.path !== '/v1/platform/ai/route'), 'no proposal or other write')
  assert.match(page(store), /Theatre Arts/)
})

test('invalid inputs are refused on the page without a request, and the field is named and marked', async () => {
  const { store, calls } = await rig()
  await store.ask('theatre')
  for (const values of [{ major: '<img src=x onerror=1>' }, { major: 'https://evil.example' }, { path: '/v1/platform/consent' }, { major: 'x'.repeat(130) }]) {
    const refused = await store.submitSuggestion(values)
    assert.equal(refused.code, 'READ_PARAMETER_INVALID')
  }
  assert.ok(!calls.some((call) => call.path.startsWith('/v1/programs')), 'nothing was requested')
  const html = page(store)
  assert.match(html, /aria-invalid="true"/)
  assert.match(html, /role="alert"/)
  assert.doesNotMatch(html, /evil\.example|onerror=1>/)
})

test('naming another person needs a stated reason before any request is made', async () => {
  const { store, calls } = await rig()
  await store.ask('theatre')
  const refused = await store.submitSuggestion({ subject: 'P-0001' })
  assert.deepEqual(refused.fields, [{ field: 'accessReason', code: 'READ_PARAMETER_REQUIRED' }])
  assert.ok(!calls.some((call) => call.path.startsWith('/v1/programs')))
  const ok = await store.submitSuggestion({ subject: 'P-0001', accessReason: 'Reviewing the application file' })
  assert.equal(ok.status, 200)
  assert.ok(calls.some((call) => call.path === '/v1/programs/program-details?accessReason=Reviewing%20the%20application%20file&subject=P-0001'))
})

test('the server refusal is shown truthfully and the unit is not treated as delivered', async () => {
  const { store } = await rig({ read: () => response({ error: { code: 'ROLE_REQUIRED', message: 'no' } }, 403) })
  await store.ask('theatre')
  await store.submitSuggestion({ major: 'Theatre Arts, BA' })
  assert.notEqual(store.getState().submission.status, 'loaded')
  assert.doesNotMatch(page(store), /Theatre Arts, BA\b.*found/)
})

test('a forged service path, or one that already carries a query, is never called', async () => {
  for (const path of ['/v1/programs/program-details?major=A&url=http://evil.example', 'https://evil.example/v1/x', '/other']) {
    const { store, calls } = await rig({ service: { ...SERVICE, path } })
    await store.ask('x')
    const result = await store.submitSuggestion({ major: 'Theatre Arts, BA' })
    assert.equal(result.code, 'INVALID_SERVICE', path)
    assert.ok(!calls.some((call) => call.path.includes('evil') || call.path === '/other'))
  }
})

test('an identity refresh clears the pending inputs and the result', async () => {
  const { store } = await rig()
  await store.ask('theatre')
  await store.submitSuggestion({ major: 'Theatre Arts, BA' })
  assert.match(page(store), /Theatre Arts/)
  await store.refresh()
  assert.equal(store.getState().suggestion, null)
  assert.equal(store.getState().submission, null)
  assert.doesNotMatch(page(store), /Theatre Arts, BA|read-inputs/)
})

test('a reply that arrives after the records were invalidated is ignored, and an identity change is refused while a read is in flight', async () => {
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const { store } = await rig({ read: async () => { await gate; return response({ data: { found: true, majorName: 'LATE' } }) } })
  await store.ask('theatre')
  const pending = store.submitSuggestion({ major: 'Theatre Arts, BA' })
  assert.equal((await store.refresh()).code, 'BUSY')
  store.requireRecordRefresh()
  release()
  await pending
  assert.doesNotMatch(page(store), /LATE/)
})

test('a read with no declared inputs keeps its one-click flow and old behaviour', async () => {
  const { store, calls } = await rig({ service: PLAIN, read: () => response({ data: { found: true, plan: 'x' } }) })
  await store.ask('my plan')
  assert.doesNotMatch(page(store), /data-form="read-inputs"/)
  assert.match(page(store), /data-action="api-submit"/)
  await store.submitSuggestion()
  assert.ok(calls.some((call) => call.path === '/v1/academics/academic-plan'))
})
