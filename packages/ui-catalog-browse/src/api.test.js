import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { catalogBrowseBindings as bindings, createCatalogBrowseModule } from './module.js'
import { createFixtureSource } from './fixture.js'
import { browseOf, outcomeOf } from './model.js'

globalThis.CSS ??= { escape: (value) => String(value) }

// Step 8.83.4: on a configured platform the screens read only the browse contract, and answers that arrive late are ignored.
const sessionOf = (roles = ['student']) => ({ status: 200, json: async () => ({ actor: { id: 'person-a', roles } }) })
const rig = ({ source = createFixtureSource(), roles, hold } = {}) => {
  const calls = []
  const fetchImpl = async (url, options = {}) => {
    const parsed = new URL(url)
    const path = `${parsed.pathname}${parsed.search}`
    calls.push({ path, method: options.method || 'GET' })
    if (parsed.pathname.endsWith('session')) return sessionOf(roles)
    if (hold) { const held = hold(path); if (held) return held }
    const answer = source(path)
    return { status: answer.status, json: async () => answer.body }
  }
  const store = createHost({ modules: [createCatalogBrowseModule()], platform: { url: 'https://college.example', fetchImpl } })
  return { store, calls, source, state: () => store.getState(), html: () => renderAppHtml(store.getState(), store.meta) }
}
const settled = async (store) => { await store.ready; for (let n = 0; n < 5; n += 1) await new Promise((resolve) => setTimeout(resolve, 2)) }

test('a student opens browse: capabilities, results and instructors are read, then the first course is read', async () => {
  const { store, calls, html } = rig()
  await settled(store)
  const reads = calls.filter((call) => !call.path.includes('session')).map((call) => call.path.split('?')[0])
  assert.ok(reads.every((path) => path.startsWith('/v1/catalog/course-')), reads.join(','))
  assert.ok(calls.every((call) => call.method === 'GET'))
  assert.ok(calls.some((call) => call.path.includes('/course-detail')))
  assert.ok(calls.every((call) => !call.path.includes('session') || call.method === 'GET'))
  assert.match(html(), /data-cb-results/)
  assert.equal((html().match(/<h1[\s>]/g) || []).length, 1)
})

test('only the browse contract can be read, and nothing can be written', async () => {
  const { store, calls } = rig()
  await settled(store)
  const domain = createCatalogBrowseModule().platform.domain
  assert.equal(domain.allows('/v1/catalog/course-search?contract=highered.catalog.browse.v1&view=results', 'GET'), true)
  assert.equal(domain.allows('/v1/catalog/course-search?contract=highered.catalog.browse.v1&view=results', 'POST'), false)
  assert.equal(domain.allows('/v1/catalog/course-search?view=results&q=x', 'GET'), false)
  assert.equal(domain.allows('/v1/catalog/proposals', 'GET'), false)
  assert.equal(domain.allows('/v1/students/me?contract=highered.catalog.browse.v1', 'GET'), false)
  assert.equal(calls.filter((call) => call.method !== 'GET').length, 0)
})

test('a platform refusal reaches the screen as its reason, not as a generic failure', async () => {
  const source = createFixtureSource({ mode: 'unavailable', reason: 'release_not_bound' })
  const { store, html } = rig({ source })
  await settled(store)
  assert.match(html(), /data-cb-state="unavailable"/)
  assert.match(html(), /data-cb-reason="release_not_bound"/)
  assert.doesNotMatch(html(), /data-cb-results/)
})

test('a role the platform does not allow reads nothing', async () => {
  const { store, calls } = rig({ roles: ['someone-else'] })
  await settled(store)
  assert.equal(calls.filter((call) => !call.path.includes('session')).length, 0)
})

test('an answer for an earlier search never replaces the later one', async () => {
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const source = createFixtureSource()
  const { store, state } = rig({
    source,
    hold: (path) => (path.includes('view=results') && path.includes('q=calculus') ? gate.then(() => { const a = source(path); return { status: a.status, json: async () => a.body } }) : null),
  })
  await settled(store)
  const first = browseOf(state()).query
  store.setViewState({ catalogBrowse: { ...browseOf(state()), query: { ...first, q: 'calculus' } } })
  const slow = store.load()
  store.setViewState({ catalogBrowse: { ...browseOf(state()), query: { ...first, q: 'writing' } } })
  await store.load()
  release()
  await slow
  await settled(store)
  const shown = outcomeOf(state().resources['catalog-browse-results'], { requested: true })
  assert.equal(shown.kind, 'ok')
  assert.ok(shown.payload.results.length > 0 && shown.payload.results.every((row) => /^SYN WR/.test(row.code)))
  assert.deepEqual(browseOf(state()).query.q, 'writing')
})

test('a bound click action searches through the host and keeps one page title', async () => {
  const { store, html, state } = rig()
  await settled(store)
  bindings.click['cb-starter'](store, { dataset: { id: 'online' } }, { focusAfter() {} })
  await settled(store)
  assert.deepEqual(browseOf(state()).query.delivery, ['online'])
  assert.equal((html().match(/<h1[\s>]/g) || []).length, 1)
})
