import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, defineModule, renderAppHtml, roleOf, routeAllowed } from '@highered/ui-kernel'
import { html } from '@highered/shared-ui'
import { BROWSE_ROLES, BROWSE_ROUTE_IDS, composeDomain, withCatalogBrowse } from './module.js'
import { createFixtureSource } from './fixture.js'
import { browseOf, payloadOf, readsOf } from './model.js'

globalThis.CSS ??= { escape: (value) => String(value) }
// Step 8.83.6: the one browse implementation is composed into the existing student and advisor roles; nothing else is implied.
// Approval (G-039): the 8.83.1 prototype ("Prototype approved", 2026-12-17) and the owner's 2026-12-23 instruction "impl 8.83.2-8.83.6 on worktrees. commit and merge all".
const ownRead = { id: 'own.read', label: 'own read', path: '/v1/own/read' }
const base = (role, landing = 'home') => ({
  id: role, role: roleOf(role, landing), routes: [{ id: landing, label: 'Home', icon: 'H' }], views: { [landing]: () => html`<h1>Home</h1>` },
  platform: { roles: [role], domain: { viewState: true, allows: (path, method) => path === '/v1/own/write' && method === 'POST', readPath: () => null, bindings: { click: { own: () => ({ ok: true }) } } }, routes: { [landing]: [ownRead] } },
  grants: [],
})
const compose = (role, options = {}) => defineModule(withCatalogBrowse(base(role, role === 'advisor' ? 'inbox' : 'home'), { role, ...options }))

test('only the student and the advisor can take browsing, and only in their own module', () => {
  assert.deepEqual([...BROWSE_ROLES], ['student', 'advisor'])
  for (const role of ['registrar', 'catalog-manager', 'applicant', 'admin']) assert.throws(() => withCatalogBrowse({ ...base('student'), role: { id: role } }, { role }), /Catalog browsing is for student and advisor/)
  assert.throws(() => withCatalogBrowse(base('student'), { role: 'advisor' }), /serves student, not advisor/)
  assert.throws(() => withCatalogBrowse(base('student')), /not undefined/)
  assert.throws(() => withCatalogBrowse({ ...base('student'), routes: [{ id: 'browse' }, { id: 'home' }] }, { role: 'student' }), /already has the route browse/)
})

test('a composed role gains the two read-only routes, the one grant and the one part, and keeps what it had', () => {
  for (const role of BROWSE_ROLES) {
    const module = compose(role)
    assert.deepEqual(module.routes.map((route) => route.id), [module.role.landing, ...BROWSE_ROUTE_IDS])
    assert.equal(module.role.landing, role === 'advisor' ? 'inbox' : 'home', 'the landing route is unchanged')
    assert.deepEqual(module.grants, ['catalog.browse'])
    assert.deepEqual(module.platform.roles, [role])
    assert.ok(module.requires.some((part) => part.id === 'catalog-browse-state'))
    assert.deepEqual(module.platform.routes[module.role.landing], [ownRead])
    assert.deepEqual(module.platform.routes.compare.map((read) => read.id), ['catalog-browse-capabilities'])
    for (const route of module.routes.filter((item) => BROWSE_ROUTE_IDS.includes(item.id))) {
      assert.deepEqual(route.roles, [role])
      assert.equal(routeAllowed(route, { roles: [role] }), true)
      assert.equal(routeAllowed(route, { roles: ['registrar'] }), false, 'a person without the role does not see the route')
      assert.equal(routeAllowed(route, { roles: [role === 'student' ? 'advisor' : 'student'] }), false, 'the other learner role does not get it through this module')
    }
  }
})

test('the composed domain answers browse reads as browse and its own as before, and gains no write', () => {
  const domain = composeDomain(base('student').platform.domain)
  assert.equal(domain.allows('/v1/own/write', 'POST'), true)
  assert.equal(domain.allows('/v1/catalog/course-search?contract=highered.catalog.browse.v1&view=capabilities', 'GET'), true)
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) assert.equal(domain.allows('/v1/catalog/course-search?contract=highered.catalog.browse.v1&view=capabilities', method), false, method)
  assert.equal(domain.allows('/v1/catalog/releases', 'GET'), false, 'no management read is allowed')
  assert.equal(domain.allows('/v1/catalog/publish', 'POST'), false)
  assert.equal(domain.allowsRead('/v1/platform/catalog/browse-assist', 'POST'), true)
  assert.equal(domain.allowsRead('/v1/platform/catalog/browse-assist', 'GET'), false)
  assert.ok(domain.bindings.click.own && domain.bindings.click['cb-select'], 'both sets of controls are bound')
  assert.equal(composeDomain().allows('/v1/own/write', 'POST'), false)
})

test('browsing is composed with no edit, publish, enrol or release control and no management route', () => {
  for (const role of BROWSE_ROLES) {
    const store = createHost({ modules: [compose(role, { source: createFixtureSource() })] })
    for (const route of BROWSE_ROUTE_IDS) {
      store.navigate(route)
      const page = renderAppHtml(store.getState(), store.meta)
      assert.doesNotMatch(page, /data-action="(enroll|register|publish|assign|edit|save|delete|approve)/, `${role}/${route}`)
      assert.doesNotMatch(page, /Publication gate|Source review|Releases/, `${role}/${route}`)
    }
  }
})

test('the composed student reads and selects a course', () => {
  const store = createHost({ modules: [compose('student', { source: createFixtureSource() })] })
  store.navigate('browse')
  assert.equal(store.getState().route, 'browse')
  assert.equal(browseOf(store.getState()).courseId, 'MATH0220')
  assert.equal(payloadOf(readsOf(store.getState()).detail).course.code, 'MATH 0220')
  assert.match(renderAppHtml(store.getState(), store.meta), /data-cb-detail/)
  assert.equal(store.browseAct({ type: 'select', courseId: 'SYNWR101' }).ok, true)
  assert.equal(payloadOf(readsOf(store.getState()).detail).course.courseId, 'SYNWR101')
})

test('an advisor chooses a learner only through the host, and the address never names one', () => {
  const store = createHost({ modules: [compose('advisor', { source: createFixtureSource() })] })
  store.navigate('browse')
  assert.equal(browseOf(store.getState()).learnerId, '')
  store.browseAct({ type: 'learner', id: 'learner-1' })
  assert.equal(browseOf(store.getState()).learnerId, 'learner-1')
  const asked = JSON.stringify(browseOf(store.getState()).query)
  assert.doesNotMatch(asked, /learner-1/)
})

test('without a grant the composed actions refuse', () => {
  const spec = withCatalogBrowse(base('student'), { role: 'student', source: createFixtureSource() })
  const store = createHost({ modules: [defineModule({ ...spec, grants: [] })] })
  assert.equal(store.browseAct({ type: 'search', values: { q: 'x' } }).ok, false)
})

test('the student and the advisor share one part, so one host can hold both', () => {
  const [student, advisor] = [compose('student'), compose('advisor')]
  assert.equal(student.requires.at(-1), advisor.requires.at(-1))
  const source = createFixtureSource()
  assert.notEqual(compose('student', { source }).requires.at(-1), student.requires.at(-1))
  assert.equal(compose('student', { source }).requires.at(-1), compose('advisor', { source }).requires.at(-1))
  assert.doesNotThrow(() => createHost({ modules: [student, advisor] }))
})
