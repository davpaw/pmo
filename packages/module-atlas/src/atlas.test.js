import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { atlasHostView, createAtlasHostView } from './atlas.js'

// Rendering fixtures explicitly omit authentication; gateway refusal is tested separately.
const host = () => createHost({ modules: [], hostViews: [{ ...createAtlasHostView({ suiteUrl: 'http://localhost:5180/' }), keyChallenge: false }] })

test('Atlas starts directly without a role, supports each layout and returns to Atlas on reset', () => {
  const store = host()
  assert.deepEqual([store.getState().role, store.getState().hostView], [null, 'atlas'])
  assert.deepEqual(store.meta.roles, [])
  for (const layout of ['matrix', 'roles', 'modules', 'screens', 'packages']) {
    assert.equal(store.setAtlasLayout(layout).ok, true)
    assert.match(renderAppHtml(store.getState(), store.meta), new RegExp(`data-mode="${layout}" aria-pressed="true"`))
  }
  store.setAtlasQuery('zzzz-no-result')
  assert.match(renderAppHtml(store.getState(), store.meta), /Nothing matches/)
  store.reset()
  assert.equal(store.getState().hostView, 'atlas')
  assert.equal(store.getState().atlas.query, '')
  assert.equal(store.can('anything'), false)
  assert.equal(store.setRole('institution-admin').ok, false)
  assert.equal(store.navigate('home').ok, false)
})

test('standalone screen links reach the suite, while embedding keeps suite-relative links', () => {
  for (const [view, expected] of [[createAtlasHostView({ suiteUrl: 'https://example.edu/suite/' }), 'https://example.edu/suite/#/student/'], [atlasHostView, '#/student/']]) {
    const store = createHost({ hostViews: [{ ...view, keyChallenge: false }] })
    store.setAtlasLayout('screens')
    assert.ok(renderAppHtml(store.getState(), store.meta).includes(`href="${expected}`))
    store.openDrawer('atlas-cell', 'dorms|student')
    assert.ok(renderAppHtml(store.getState(), store.meta).includes(`href="${expected}`))
  }
  for (const suiteUrl of ['javascript:alert(1)', 'https://user:password@example.edu/']) assert.throws(() => createAtlasHostView({ suiteUrl }), /HTTP/)
})

test('standalone platform entry enforces the same audience on refresh and never shows delivery details', async () => {
  let roles = ['institution-admin']
  const requests = []
  const store = createHost({ modules: [], hostViews: [atlasHostView], platform: {
    url: 'https://college.example',
    fetchImpl: async url => { requests.push(new URL(url).pathname); return { status: roles.includes('institution-admin') ? 200 : 403, json: async () => ({ actor: { id: 'viewer', roles }, authentication: 'atlas-key' }) } },
  } })
  assert.doesNotMatch(renderAppHtml(store.getState(), store.meta), /Module by role|atlas-matrix/)
  await store.ready
  assert.equal(store.getState().hostView, 'atlas')
  assert.equal(store.getState().role, null)
  assert.match(renderAppHtml(store.getState(), store.meta), /atlas-matrix/)
  assert.doesNotMatch(renderAppHtml(store.getState(), store.meta), /plan steps complete|Demo routes|data-mode="packages"/)
  store.openDrawer('atlas-cell', 'dorms|student')
  assert.doesNotMatch(renderAppHtml(store.getState(), store.meta), /Completed steps|Open steps|Data source/)
  roles = ['student']
  await store.refresh()
  assert.equal(store.getState().identity.status, 'denied')
  assert.equal(store.getState().hostView, null)
  assert.equal(store.getState().drawer, null)
  assert.equal(store.openHostView('atlas').ok, false)
  assert.doesNotMatch(renderAppHtml(store.getState(), store.meta), /atlas-matrix|plan steps complete/)
  assert.deepEqual([...new Set(requests)], ['/v1/platform/atlas/session'])
})

test('a route label supplied as a message is recorded by its key and shown by the Atlas as that key', async () => {
  const { routeLabel } = await import('@highered/ui-kernel')
  const { screenLabelOf } = await import('./state-labels.js')
  const page = (label) => ({ id: 'decisions', label, href: '#/policy/decisions' })
  const first = routeLabel('route.decisions', { 'en-US': 'Decisions', 'es-US': 'Decisiones' })
  const renamed = routeLabel('route.decisions', { 'en-US': 'Rulings', 'es-US': 'Fallos' })
  // The generator writes route.label with JSON.stringify: renaming the words leaves the registry unchanged.
  assert.equal(JSON.stringify(page(first)), JSON.stringify(page(renamed)))
  assert.deepEqual(JSON.parse(JSON.stringify(page(first))).label, { messageKey: 'route.decisions' })
  assert.equal(screenLabelOf(JSON.parse(JSON.stringify(first))), 'route.decisions')
  assert.equal(screenLabelOf('Decisions'), 'Decisions')
})

// 8.14.40: a Home entry shares the existing housing workspace; eligibility is unchanged.
test('housing Home and Housing retain dorms workspace ownership', async () => {
  const { ROUTE_MODULES } = await import('../../../src/contracts/module-atlas.js')
  assert.deepEqual(ROUTE_MODULES['housing-coordinator'], { 'housing-home': 'dorms', housing: 'dorms' })
})

// 8.20.14: the policy Home sits beside the Overview, which stays recorded; eligibility is unchanged.
test('policy Home is recorded beside the Overview and the other policy routes', async () => {
  const { ROUTE_MODULES } = await import('../../../src/contracts/module-atlas.js')
  assert.deepEqual(Object.keys(ROUTE_MODULES.policy), ['policy-home', 'studio', 'policy-library', 'policy-drafts', 'policy-simulation', 'policy-findings', 'policy-review', 'policy-history'])
  assert.equal(ROUTE_MODULES.policy['policy-home'], ROUTE_MODULES.policy.studio)
})
