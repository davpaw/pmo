import assert from 'node:assert/strict'
import test from 'node:test'
import { createHost, renderApp, routeLabel } from './index.js'
import { html, toHtml } from '@highered/shared-ui'

// Step 8.2.10: every connected route has exactly one page h1; a module's own h1 is not doubled.
const response = (body, status = 200) => ({ status, json: async () => body })
const label = (key, en, es) => routeLabel(key, { 'en-US': en, 'es-US': es })
const mod = {
  id: 'heading', role: { id: 'viewer', landing: 'home', label: 'Viewer' },
  routes: [{ id: 'home', label: label('r.home', 'Home', 'Inicio') }, { id: 'own', label: 'Own screen' }, { id: 'plain', label: 'Plain screen' }],
  views: { own: () => html`<h1>My own title</h1><p>Body</p>`, plain: () => html`<p>No heading here</p>` },
  state: () => { throw Error('no seeds') },
  platform: { roles: ['reader'], routes: { home: [{ id: 'records', label: 'your records', path: '/v1/records' }] }, screens: { own: true, plain: true } },
}
const rig = async (route, preferences) => {
  const store = createHost({ modules: [mod], ...(preferences ? { preferences } : {}), platform: { url: 'https://college.example', fetchImpl: async (url) => {
    const u = new URL(url)
    if (u.pathname.endsWith('session')) return response({ actor: { id: 'person-a', roles: ['reader'] } })
    return response({ data: { rows: [] } })
  } } })
  await store.ready
  if (route) store.navigate(route)
  return toHtml(renderApp(store.getState(), store.meta, '', { narrow: false }))
}
const h1s = (out) => [...out.matchAll(/<h1[^>]*>(.*?)<\/h1>/g)].map((m) => m[1])

test('a resource-drawn route gets the route label as its one h1, before the card h2', async () => {
  const out = await rig('home')
  assert.deepEqual(h1s(out), ['Home'])
  assert.ok(out.indexOf('<h1') < out.indexOf('<h2'))
})

test('the page h1 follows the language preference', async () => {
  assert.deepEqual(h1s(await rig('home', { language: 'es-US' })), ['Inicio'])
})

test('a module that draws its own h1 does not get a second one', async () => {
  assert.deepEqual(h1s(await rig('own')), ['My own title'])
})

test('a module screen without a heading gets the route label as h1', async () => {
  assert.deepEqual(h1s(await rig('plain')), ['Plain screen'])
})
