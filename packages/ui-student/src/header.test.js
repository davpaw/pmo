import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, defineModule, html, renderAppHtml } from '@highered/ui-kernel'
import { studentModule, STUDENT_ROUTES } from './index.js'

const view = store => renderAppHtml(store.getState(), store.meta)
const other = defineModule({ id: 'other-header-fixture', role: { id: 'other', label: 'Other', person: 'Synthetic operator', title: 'Fixture', landing: 'home' }, routes: [{ id: 'home', label: 'Home' }], views: { home: () => html`<h1>Other role</h1>` } })
const rig = async ({ readOnly = false, authenticated = true } = {}) => {
  const calls = []
  const module = { ...studentModule, platform: { ...studentModule.platform, readOnly } }
  const store = createHost({ modules: [module], platform: { url: 'http://localhost:9876', development: true, fetchImpl: async (url, request) => {
    calls.push({ url, request })
    const session = url.endsWith('/auth/session')
    return { status: session && !authenticated ? 401 : 200, json: async () => session ? { actor: { id: 'synthetic-student', roles: ['student'] } } : { data: { found: false } } }
  } } })
  await store.ready
  return { store, calls }
}

test('the student keeps the compact header for narrow screens with its navigation/settings in the menu, adds the rail for desktop (8.27.27), and a module that names no layout gets the compact default (8.52.8)', () => {
  const store = createHost({ modules: [studentModule, other] })
  const out = view(store), header = out.slice(out.indexOf('<header'), out.indexOf('</header>'))
  assert.match(header, /compact-topbar/)
  assert.equal((out.match(/id="intent-input"/g) || []).length, 1)
  assert.match(header, /id="header-menu"/)
  for (const route of STUDENT_ROUTES) assert.ok(header.includes(`data-route="${route.id}"`))
  for (const id of ['theme-select', 'language-select', 'text-size-select', 'motion-select', 'role-select']) assert.ok(header.includes(`id="${id}"`))
  assert.match(out, /<aside class="ds-rail"/)
  assert.match(out, /class="ds-shell"/)
  store.setRole('other')
  const regular = view(store)
  assert.match(regular, /compact-topbar/)
  assert.match(regular.slice(0, regular.indexOf('</header>')), /id="header-menu"/)
  assert.equal((regular.match(/id="intent-input"/g) || []).length, 1)
})

test('connected, signed-out and read-only student states keep one gated header field', async () => {
  for (const options of [{}, { authenticated: false }, { readOnly: true }]) {
    const { store, calls } = await rig(options)
    const out = view(store)
    assert.equal((out.match(/id="intent-input"/g) || []).length, 1)
    const field = out.match(/<input id="intent-input"[^>]+>/)[0]
    const disabled = options.authenticated === false || options.readOnly
    assert.equal(/\bdisabled\b/.test(field), Boolean(disabled))
    assert.doesNotMatch(out, /Alex Rivera|Fixture data/)
    if (disabled) {
      const before = calls.length
      assert.equal((await store.ask('A protected request')).ok, false)
      assert.equal(calls.length, before)
    }
  }
})
