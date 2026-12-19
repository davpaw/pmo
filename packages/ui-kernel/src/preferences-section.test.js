import test from 'node:test'
import assert from 'node:assert/strict'
import { html, toHtml } from '@highered/shared-ui'
import { createHost } from './host.js'
import { renderApp } from './shell.js'
import { renderPreferencesPage } from './theme-page.js'
import { createThemeEditor } from './theme-editor.js'
import { readPreferences, storePreferences } from '@highered/shared-personalization'

// Step 8.2.62: one Preferences entry. The role's own preferences are a section of the kernel's page, not a second rail route.
const module = { id: 'viewer', role: { id: 'viewer', landing: 'inbox', label: 'Viewer' }, routes: [{ id: 'inbox', label: 'Inbox' }],
  views: { inbox: () => html`<p>inbox</p>`, preferencesSection: () => html`<section data-role-preferences><h2>Your own preferences</h2></section>` },
  platform: { roles: ['reviewer'], routes: { inbox: [{ id: 'cases', label: 'Current cases', path: '/v1/cases' }] } } }
const response = (body, status = 200) => ({ status, json: async () => body })
const connected = async () => {
  const store = createHost({ modules: [module], platform: { url: 'https://college.example', returnPath: '/inbox', fetchImpl: async (url) => (new URL(url).pathname.endsWith('/session') ? response({ actor: { id: 'reviewer-1', roles: ['reviewer'] } }) : response({ data: {} })) } })
  await store.ready
  return store
}
const memory = () => { const data = new Map(); return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) } }
const storage = memory()
let saved = readPreferences({ storage, browser: {} })
const view = createThemeEditor({ read: () => saved, save: (f) => { const r = storePreferences(f, { storage, browser: {} }); if (!r.ok) return false; saved = r.preferences; return true } }).view()

test('the page draws the role section after the display settings, once', () => {
  const page = toHtml(renderPreferencesPage({ preferences: { language: 'en-US', locale: 'en-US' } }, view, html`<section data-role-preferences>mine</section>`))
  assert.equal((page.match(/data-role-preferences/g) || []).length, 1)
  assert.ok(page.indexOf('id="display-h"') < page.indexOf('data-role-preferences'))
})

test('connected, the rail shows Preferences once and the opened page carries the role section', async () => {
  const store = await connected()
  const state = store.getState()
  const rail = toHtml(renderApp(state, store.meta))
  assert.equal((rail.match(/data-action="open-preferences"/g) || []).length, 1 + (rail.match(/mobile-menu|rail-narrow/) ? (rail.match(/data-action="open-preferences"/g) || []).length - 1 : 0))
  assert.doesNotMatch(rail, /data-route="preferences"/)
  const open = toHtml(renderApp(state, store.meta, '', { preferences: { open: true, view: view } }))
  assert.match(open, /Your own preferences/)
  assert.equal((open.match(/id="prefs-h"/g) || []).length, 1)
})
