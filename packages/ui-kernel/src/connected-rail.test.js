import assert from 'node:assert/strict'
import test from 'node:test'
import { createHost, renderApp } from './index.js'
import { toHtml } from '@highered/shared-ui'

// Step 8.2.16: the connected host renders the same brand bar and left rail as the demonstration host from 768px.
const response = (body, status = 200) => ({ status, json: async () => body })
const mod = () => ({
  id: 'conn', role: { id: 'viewer', landing: 'home', label: 'Viewer', person: 'Pat', title: 'Viewer' },
  routes: [{ id: 'home', label: 'Home' }, { id: 'money', label: 'Money' }],
  state: () => { throw Error('no seeds') },
  platform: { roles: ['reader'], routes: { home: [{ id: 'records', label: 'your records', path: '/v1/records' }], money: [] } },
})
const rig = async (actor = { id: 'person-a', roles: ['reader'] }) => {
  const store = createHost({ modules: [mod()], platform: { url: 'https://college.example', fetchImpl: async url => {
    const u = new URL(url)
    if (u.pathname.endsWith('session')) return actor ? response({ actor }) : response({ error: { code: 'UNAUTHENTICATED' } }, 401)
    return response({ data: { rows: [] } })
  } } })
  await store.ready
  return store
}
const page = store => toHtml(renderApp(store.getState(), store.meta, '', {}))
const railOf = out => out.slice(out.indexOf('<aside class="ds-rail"'), out.indexOf('</aside>', out.indexOf('<aside class="ds-rail"')))
const count = (source, pattern) => (source.match(pattern) || []).length

test('a signed-in person gets the brand bar and the rail: cards, ask, navigation, refresh and the Preferences item', async () => {
  const out = page(await rig())
  const rail = railOf(out)
  assert.equal(count(out, /class="brand-bar"/g), 1)
  assert.doesNotMatch(out.slice(out.indexOf('class="brand-bar"'), out.indexOf('</header>', out.indexOf('class="brand-bar"'))), /<(button|select|a|input)\b/)
  assert.match(rail, /class="rail-portal"/)
  assert.match(rail, /class="rail-person" data-private/)
  assert.match(rail, /person-a/)
  assert.doesNotMatch(rail, /ask-first-input|data-form="ask"/, 'the ask box is not in the rail (8.2.20)')
  const main = out.slice(out.indexOf('<main class="ds-main"'))
  assert.match(main, /class="ask-first"[\s\S]*id="ask-first-input"/)
  assert.ok(main.indexOf('id="ask-first-input"') < main.indexOf('<h1'), 'the ask box opens the main column')
  assert.match(rail, /data-route="money"/)
  assert.match(rail, /data-action="api-refresh"/)
  assert.match(rail, /data-action="open-preferences"/)
  assert.doesNotMatch(rail, /id="wide-theme-select"/, "the display choices left the rail for the Preferences page (8.2.37)")
  assert.match(out, /class="topbar compact-topbar"/)
  assert.match(out, /rail-narrow/)
  assert.equal(count(out, /id="main"/g), 1)
  const ids = [...out.matchAll(/ id="([^"]+)"/g)].map(match => match[1])
  assert.deepEqual(ids.filter((id, index) => ids.indexOf(id) !== index), [])
})

test('without a session the rail says so, has no ask box and the main column offers sign in', async () => {
  const out = page(await rig(null))
  assert.doesNotMatch(out, /ask-first-input/)
  assert.match(railOf(out), /role="status"/)
  assert.match(out, /class="ds-button ds-button--secondary" href=/)
})
