import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { CATALOG_UNAVAILABLE, catalogApi, catalogManagerModule, registrarCatalogModule } from './index.js'

// Step 5.2.19: the catalog pilot on the platform API, with a scripted server.
const URL_BASE = 'https://college.example'
const SEEDED = /v2026\.10\.18-draft|v2026\.08\.30|NPHS1520|Alex Rivera|Fixture data|Send to the registrar/
const response = (body, status = 200) => ({ status, json: async () => body })
const MANAGER = { id: 'catalog-person', roles: ['catalog-manager'] }
const REGISTRAR = { id: 'registrar-person', roles: ['registrar'] }

/** A host on a scripted server. `routes` maps "METHOD path" (or path for GET) to a body, a [status, body] pair or a function. */
const rig = (actor, routes = {}) => {
  const calls = []
  const store = createHost({
    modules: [catalogManagerModule, registrarCatalogModule],
    platform: {
      url: URL_BASE,
      fetchImpl: async (url, options = {}) => {
        const path = new URL(url).pathname
        const method = options.method || 'GET'
        calls.push({ method, path, body: options.body ? JSON.parse(options.body) : undefined })
        if (path === '/v1/platform/auth/session') return actor === 401 ? response({ error: { code: 'AUTHENTICATION_REQUIRED' } }, 401) : response({ actor })
        const handler = routes[`${method} ${path}`] ?? (method === 'GET' ? routes[path] : undefined)
        const value = typeof handler === 'function' ? await handler(options) : handler
        if (value === undefined) return response({ error: { code: 'NOT_FOUND', message: 'No such route.' } }, 404)
        return Array.isArray(value) ? response(value[1], value[0]) : response(value)
      },
    },
  })
  return { store, calls, writes: () => calls.filter((call) => call.method !== 'GET') }
}
const page = (store) => renderAppHtml(store.getState(), store.meta)
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
const form = (values = {}, dataset = {}) => ({ dataset, elements: { namedItem: (name) => (name in values ? { value: values[name] } : null) } })
const submit = (store, kind, values, dataset, decision) => store.meta.bindings.submit[kind](store, form(values, dataset), { submitter: { value: decision } })

const PUBLISHED = { data: { release: 'server-release-7', total: 2, rows: [] } }
const proposal = (overrides = {}) => ({ id: 'prop-41', status: 'awaiting_approval', workUnitIds: ['highered.catalog.release-publication'], revision: '1.2.0.0', expiresAt: '2026-12-11T12:00:00Z', decision: { outcome: 'requires_approval', requiredApprovals: [{ role: 'registrar' }], denials: [] }, ...overrides })

test('configured mode shows only server catalog records and builds no local catalog actions', async () => {
  const { store, writes } = rig(MANAGER, { '/v1/catalog/course-search': PUBLISHED, '/v1/platform/proposals': { proposals: [proposal(), proposal({ id: 'other', workUnitIds: ['highered.finances.payment-plan'] })] } })
  await store.ready
  await settle()
  const markup = page(store)
  assert.equal(store.getState().role, 'catalog-manager')
  assert.match(markup, /server-release-7/)
  assert.match(markup, /prop-41/)
  assert.match(markup, /Waiting for the registrar/)
  assert.doesNotMatch(markup, /data-proposal="other"/, 'requests from other domains are not shown here')
  assert.doesNotMatch(markup, SEEDED)
  assert.match(markup, new RegExp(CATALOG_UNAVAILABLE.releases.slice(0, 40)))
  for (const name of ['requestPublication', 'setPublicationRules', 'decide']) assert.equal(store[name], undefined, `${name} must not exist in configured mode`)
  assert.equal(writes().length, 0)
})

test('missing, denied, partial, expired-session and unavailable reads never show seeded data and never write', async () => {
  const cases = {
    missing: [200, { data: { found: false, message: 'No release.' } }],
    denied: [403, { error: { code: 'FORBIDDEN', message: 'Not your workspace.' } }],
    partial: [200, { data: { release: 'server-release-7', partial: true, missing: ['rows'] } }],
    unavailable: [501, { error: { code: 'NOT_IMPLEMENTED' } }],
    failed: [503, { error: { code: 'UNAVAILABLE' } }],
  }
  for (const [name, value] of Object.entries(cases)) {
    const { store, writes } = rig(MANAGER, { '/v1/catalog/course-search': value, '/v1/platform/proposals': value })
    await store.ready
    await settle()
    for (const route of ['releases', 'source-review', 'publication-gate']) {
      store.navigate(route)
      await settle()
      assert.doesNotMatch(page(store), SEEDED, `${name}/${route}`)
    }
    assert.equal(writes().length, 0, name)
  }
  const expired = rig(401)
  await expired.store.ready
  assert.equal(expired.store.getState().actor, null)
  assert.deepEqual(expired.store.getState().resources, {})
  assert.match(page(expired.store), /Sign in with your college/)
  assert.doesNotMatch(page(expired.store), SEEDED)
  const lapsed = rig(MANAGER, { '/v1/catalog/course-search': PUBLISHED, '/v1/platform/proposals': [401, { error: { code: 'AUTHENTICATION_REQUIRED' } }] })
  await lapsed.store.ready
  await settle()
  assert.equal(lapsed.store.getState().actor, null, 'a session that ends during a read clears the person and the records')
  assert.doesNotMatch(page(lapsed.store), /server-release-7|data-form="catalog-api/)
})

test('a person with no catalog role reads nothing and is offered no catalog action', async () => {
  const { store, calls } = rig({ id: 'student-person', roles: ['student'] })
  await store.ready
  assert.equal(store.getState().identity.status, 'denied')
  assert.equal(calls.filter((call) => call.path !== '/v1/platform/auth/session').length, 0)
  assert.doesNotMatch(page(store), /data-form="catalog-api/)
  assert.equal((await submit(store, 'catalog-api-publication', { releaseId: 'r', summary: 'Publish it.' })).code, 'ROLE_REQUIRED')
})

test('a publication request is one server proposal; repeat submission sends nothing more and shows the server id and state', async () => {
  let created = 0
  const { store, writes } = rig(MANAGER, {
    '/v1/catalog/course-search': PUBLISHED,
    '/v1/platform/proposals': () => ({ proposals: created ? [proposal()] : [] }),
    'POST /v1/catalog/release-publication': () => { created++; return [202, { proposal: proposal() }] },
  })
  await store.ready
  await settle()
  assert.match(page(store), /data-form="catalog-api-publication"/)
  const values = { releaseId: 'draft-9', summary: 'Conflicts were resolved with the department.' }
  assert.equal((await submit(store, 'catalog-api-publication', { ...values, summary: '' })).code, 'INVALID_INPUT')
  const [first, second] = await Promise.all([submit(store, 'catalog-api-publication', values), submit(store, 'catalog-api-publication', values)])
  await submit(store, 'catalog-api-publication', values)
  assert.equal(created, 1)
  assert.equal(first.status, 202)
  assert.equal(second.status, 202)
  assert.deepEqual(writes()[0].body, { summary: values.summary, payload: { releaseId: 'draft-9' } })
  const markup = page(store)
  assert.match(markup, /Server request <strong>prop-41<\/strong>: Waiting for the registrar/)
  assert.doesNotMatch(markup, SEEDED)
})

test('a request the server gate refuses says so, changes nothing locally, and may be submitted again', async () => {
  let posts = 0
  const { store } = rig(MANAGER, {
    '/v1/catalog/course-search': PUBLISHED,
    '/v1/platform/proposals': { proposals: [] },
    'POST /v1/catalog/release-publication': () => { posts++; return [403, { error: { code: 'POLICY_DENIED', message: 'The draft has more open conflicts than the gate allows.' } }] },
  })
  await store.ready
  await settle()
  const values = { releaseId: 'draft-9', summary: 'Please publish.' }
  assert.equal((await submit(store, 'catalog-api-publication', values)).status, 403)
  assert.match(page(store), /publication gate refused this request/)
  assert.match(page(store), /more open conflicts than the gate allows/)
  assert.match(page(store), /You have no publication requests on file/)
  await submit(store, 'catalog-api-publication', values)
  assert.equal(posts, 2, 'a refusal is not held, so the person can try again after fixing the cause')
})

test('a source review request goes to the server with the course and field', async () => {
  const { store, writes } = rig(MANAGER, {
    '/v1/catalog/course-search': PUBLISHED,
    '/v1/platform/proposals': { proposals: [] },
    'POST /v1/catalog/source-review': [202, { proposal: proposal({ id: 'prop-src', workUnitIds: ['highered.catalog.source-review'] }) }],
  })
  await store.ready
  store.navigate('source-review')
  await settle()
  assert.match(page(store), /data-form="catalog-api-source-review"/)
  assert.match(page(store), new RegExp(CATALOG_UNAVAILABLE.conflicts.slice(0, 40)))
  assert.equal((await submit(store, 'catalog-api-source-review', { courseId: 'MATH0220', field: 'credits', summary: 'Registrar says 4, department says 3.' })).status, 202)
  assert.deepEqual(writes()[0], { method: 'POST', path: '/v1/catalog/source-review', body: { summary: 'Registrar says 4, department says 3.', payload: { courseId: 'MATH0220', field: 'credits' } } })
  assert.match(page(store), /prop-src/)
})

test('the gate screen in configured mode shows the server outcome and offers no local rule change', async () => {
  for (const actor of [MANAGER, REGISTRAR]) {
    const { store } = rig(actor, { '/v1/platform/inbox': { queue: [], recent: [] }, '/v1/platform/proposals': { proposals: [proposal({ status: 'rejected', decision: { denials: [{ code: 'GATE', reason: 'Three open conflicts; the gate allows none.' }] } })] } })
    await store.ready
    store.navigate('publication-gate')
    await settle()
    const markup = page(store)
    assert.match(markup, new RegExp(CATALOG_UNAVAILABLE.gateSettings.slice(0, 40)))
    assert.match(markup, /Three open conflicts; the gate allows none/)
    assert.doesNotMatch(markup, /data-form="publication-rules"/)
    assert.doesNotMatch(markup, SEEDED)
  }
})

test('the registrar decides with the server proposal id and revision; stale decisions and wrong roles are refused', async () => {
  let revision = '1.2.0.0'
  const decided = []
  const { store, writes } = rig(REGISTRAR, {
    '/v1/platform/inbox': () => ({ queue: revision === '1.2.0.0' ? [proposal({ revision })] : [], recent: revision === '1.2.0.0' ? [] : [proposal({ status: 'approved', revision })] }),
    '/v1/platform/proposals': { proposals: [] },
    'POST /v1/platform/proposals/prop-41/approve': (options) => { decided.push(JSON.parse(options.body)); revision = '1.3.1.0'; return { proposal: proposal({ status: 'approved', revision }) } },
    'POST /v1/platform/proposals/prop-41/execute': [403, { error: { code: 'STEP_UP_REQUIRED', message: 'Sign in with recent multi-factor verification before executing.' } }],
  })
  await store.ready
  await settle()
  assert.equal(store.getState().role, 'registrar')
  let markup = page(store)
  assert.match(markup, /data-form="catalog-api-decision" data-id="prop-41" data-revision="1.2.0.0"/)
  assert.match(markup, /<label for="catalog-reason-prop-41">/)
  assert.equal((await submit(store, 'catalog-api-decision', { rationale: 'Fine.' }, { id: 'prop-41', revision: '0.9' }, 'approve')).code, 'PROPOSAL_CHANGED', 'a stale screen is not sent')
  assert.equal((await submit(store, 'catalog-api-decision', { rationale: '' }, { id: 'prop-41', revision: '1.2.0.0' }, 'approve')).code, 'RATIONALE_REQUIRED')
  assert.equal((await submit(store, 'catalog-api-decision', { rationale: 'Fine.' }, { id: 'prop-41', revision: '1.2.0.0' }, 'publish-now')).code, 'INVALID_ACTION')
  assert.equal(writes().length, 0)
  const values = { rationale: 'Conflicts are accepted credit differences.' }
  await Promise.all([submit(store, 'catalog-api-decision', values, { id: 'prop-41', revision: '1.2.0.0' }, 'approve'), submit(store, 'catalog-api-decision', values, { id: 'prop-41', revision: '1.2.0.0' }, 'approve')])
  assert.equal(decided.length, 1, 'a repeated decision is sent once')
  assert.deepEqual(decided[0], { rationale: values.rationale, baseRevision: '1.2.0.0' })
  markup = page(store)
  assert.match(markup, /Approved, not yet carried out/)
  assert.match(markup, /value="execute"/)
  assert.equal((await submit(store, 'catalog-api-decision', {}, { id: 'prop-41', revision: '1.3.1.0' }, 'execute')).status, 403)
  assert.match(page(store), /Nothing is confirmed/)
  assert.match(page(store), /multi-factor verification/)
  const manager = rig(MANAGER, { '/v1/catalog/course-search': PUBLISHED, '/v1/platform/proposals': { proposals: [] } })
  await manager.store.ready
  assert.equal((await submit(manager.store, 'catalog-api-decision', values, { id: 'prop-41', revision: '1.2.0.0' }, 'approve')).code, 'ROLE_REQUIRED')
  assert.equal(manager.store.setRole('registrar').ok, false, 'a catalog manager cannot open the registrar workspace')
})

test('a server refusal of a stale decision asks the registrar to read the request again', async () => {
  const { store } = rig(REGISTRAR, {
    '/v1/platform/inbox': { queue: [proposal()], recent: [] },
    '/v1/platform/proposals': { proposals: [] },
    'POST /v1/platform/proposals/prop-41/reject': [409, { error: { code: 'PROPOSAL_CHANGED', message: 'This proposal changed after you opened it.' } }],
  })
  await store.ready
  await settle()
  assert.equal((await submit(store, 'catalog-api-decision', { rationale: 'Too many conflicts.' }, { id: 'prop-41', revision: '1.2.0.0' }, 'reject')).status, 409)
  assert.match(page(store), /changed before your decision reached the server/)
})

test('controls may use only catalog proposal and decision paths', () => {
  assert.equal(catalogApi.allows('/v1/catalog/release-publication', 'POST'), true)
  assert.equal(catalogApi.allows('/v1/catalog/source-review', 'POST'), true)
  assert.equal(catalogApi.allows('/v1/platform/proposals/prop-41/approve', 'POST'), true)
  assert.equal(catalogApi.allows('/v1/platform/proposals/prop-41/execute', 'POST'), true)
  assert.equal(catalogApi.allows('/v1/catalog/release-publication', 'PUT'), false)
  assert.equal(catalogApi.allows('/v1/catalog/publication-rules', 'POST'), false)
  assert.equal(catalogApi.allows('/v1/platform/proposals/prop-41/approve/../x', 'POST'), false)
  assert.equal(catalogApi.allows('/v1/platform/consent', 'PUT'), false)
})

test('every configured-mode control has a label tied to it', async () => {
  const { store } = rig(MANAGER, { '/v1/catalog/course-search': PUBLISHED, '/v1/platform/proposals': { proposals: [] } })
  await store.ready
  for (const route of ['releases', 'source-review']) {
    store.navigate(route)
    await settle()
    const markup = page(store)
    const ids = [...markup.matchAll(/<(?:input|textarea)[^>]*\bid="([^"]+)"/g)].map((match) => match[1]).filter((id) => id.startsWith('catalog-'))
    assert.ok(ids.length >= 2, route)
    for (const id of ids) assert.match(markup, new RegExp(`<label for="${id}">`), `${route}: ${id}`)
    assert.match(markup, /<form[^>]+id="catalog-api-[a-z-]+-form"/, 'focus returns to the form after a submit')
  }
})

test('with no API URL the labelled local demonstration still runs, with its own actions and no network', () => {
  let fetched = 0
  const store = createHost({ modules: [catalogManagerModule, registrarCatalogModule], clock: () => new Date('2026-10-18T14:00:00Z'), platform: { url: undefined, fetchImpl: () => { fetched++ } } })
  assert.equal(store.meta.mode, 'demo')
  assert.equal(typeof store.requestPublication, 'function')
  const markup = page(store)
  assert.match(markup, /Fixture data, no network/)
  assert.match(markup, /v2026\.10\.18-draft/)
  assert.doesNotMatch(markup, /data-form="catalog-api/)
  assert.equal(store.requestPublication('v2026.10.18-draft').code, 'PUBLICATION_BLOCKED')
  assert.equal(fetched, 0)
})
