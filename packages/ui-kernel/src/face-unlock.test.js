import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { createHost } from './host.js'
import { renderFaceUnlockSection } from './face-unlock.js'
import { SHELL_MESSAGES } from './shell-copy.js'
import './face-unlock-copy.js'

const module = { id: 'test', role: { id: 'viewer', landing: 'home', label: 'Viewer' }, routes: [{ id: 'home', label: 'Records' }], state: () => { throw Error('Seed state must never be constructed') }, platform: { roles: ['reader'], routes: { home: [{ id: 'records', label: 'Records', path: '/v1/records' }] } } }
const response = (body, status = 200) => ({ status, json: async () => body })
const PASSKEYS = [{ id: 'k1', label: 'Sam\'s <b>laptop</b>', createdAt: '2026-12-01T10:00:00.000Z', lastUsedAt: '2026-12-17T14:12:00.000Z', transports: ['internal'] }, { id: 'k2', label: 'Phone', createdAt: '2026-12-02T10:00:00.000Z', lastUsedAt: null, transports: [] }]
const rig = (handler) => createHost({ modules: [module], platform: { url: 'https://college.example', fetchImpl: async (url, options) => handler(new URL(url).pathname, options) } })
const view = (state) => toHtml(renderFaceUnlockSection({ remote: true, preferences: { language: 'en-US', locale: 'en-US' }, ...state }))

test('every Face unlock string is in en-US and es-US with the same keys', () => {
  const keys = (language) => Object.keys(SHELL_MESSAGES[language]).filter((key) => key.startsWith('face.')).sort()
  assert.deepEqual(keys('es-US'), keys('en-US'))
  assert.ok(keys('en-US').length >= 14)
  for (const language of ['en-US', 'es-US']) for (const key of keys(language)) assert.ok(SHELL_MESSAGES[language][key].length > 3, `${language} ${key}`)
})

test('the section lists devices with escaped labels and locale dates, and removes one by id', () => {
  const markup = view({ faceUnlock: { status: 'ready', passkeys: PASSKEYS, notice: null, turnOnUrl: 'https://college.example/v1/platform/auth/login?returnTo=x' } })
  assert.match(markup, /<h2 id="face-h" class="eyebrow">Face unlock<\/h2>/)
  assert.match(markup, /Sam&#39;s &lt;b&gt;laptop&lt;\/b&gt;|Sam's &lt;b&gt;laptop&lt;\/b&gt;/)
  assert.doesNotMatch(markup, /<b>laptop/)
  assert.match(markup, /Last used Dec 17, 2026/)
  assert.match(markup, /Not used yet/)
  assert.equal((markup.match(/data-action="face-unlock-remove"/g) || []).length, 2)
  assert.match(markup, /data-id="k1"/)
  assert.match(markup, /id="face-unlock-turn-on"><a class="ds-button ds-button--secondary" href="https:\/\/college\.example\/v1\/platform\/auth\/login\?returnTo=x"/)
  const spanish = view({ preferences: { language: 'es-US', locale: 'es-US' }, faceUnlock: { status: 'ready', passkeys: PASSKEYS, notice: null } })
  assert.match(spanish, /Desbloqueo facial/)
  assert.match(spanish, /Último uso: 17 dic 2026/)
})

test('loading, empty, failed and notice states are plain, and a platform without passkeys shows nothing', () => {
  assert.match(view({ faceUnlock: { status: 'loading', passkeys: [] } }), /role="status">Loading your devices/)
  assert.match(view({ faceUnlock: { status: 'ready', passkeys: [], notice: null } }), /No device has face unlock yet/)
  assert.match(view({ faceUnlock: { status: 'failed', passkeys: [] } }), /role="alert">Your devices could not be loaded[\s\S]*data-action="face-unlock-load"/)
  assert.match(view({ faceUnlock: { status: 'ready', passkeys: [], notice: 'removed' } }), /role="status">Removed\. That device needs the college login again/)
  assert.match(view({ faceUnlock: { status: 'ready', passkeys: [], notice: 'removeFailed' } }), /role="alert">It was not removed/)
  assert.equal(view({ faceUnlock: { status: 'disabled', passkeys: [] } }), '')
  assert.equal(view({}), '')
  assert.equal(view({ remote: false, faceUnlock: { status: 'ready', passkeys: PASSKEYS } }), '', 'the local demo has no passkeys')
})

test('the host loads the person\'s devices, removes one, and hides the section when the server has no passkeys', async () => {
  let list = PASSKEYS.map((item) => ({ ...item }))
  const calls = []
  const store = rig((path, options) => {
    calls.push(`${options?.method ?? 'GET'} ${path}`)
    if (path.endsWith('/auth/session')) return response({ actor: { id: 'person-a', roles: ['reader'] } })
    if (path === '/v1/platform/auth/passkeys') return response({ enabled: true, passkeys: list })
    if (path === '/v1/platform/auth/passkeys/remove') { const { id } = JSON.parse(options.body); const before = list.length; list = list.filter((item) => item.id !== id); return before === list.length ? response({ error: { code: 'PASSKEY_NOT_FOUND' } }, 404) : response({ removed: true }) }
    return response({ data: {} })
  })
  await store.ready
  await store.loadFaceUnlock()
  assert.equal(store.getState().faceUnlock.status, 'ready')
  assert.deepEqual(store.getState().faceUnlock.passkeys.map((item) => item.id), ['k1', 'k2'])
  assert.match(store.getState().faceUnlock.turnOnUrl, /^https:\/\/college\.example\/v1\/platform\/auth\/login\?returnTo=%2Fv1%2Fplatform%2Fauth%2Fsign-in%3Foffer%3D1%26ask%3D1%26returnTo%3D%252F$/)
  assert.equal((await store.removeFaceUnlock('k1')).ok, true)
  assert.deepEqual(store.getState().faceUnlock.passkeys.map((item) => item.id), ['k2'])
  assert.equal(store.getState().faceUnlock.notice, 'removed')
  assert.equal((await store.removeFaceUnlock('k1')).ok, false, 'a device that is already gone is reported, not hidden')
  assert.equal(store.getState().faceUnlock.notice, 'removeFailed')
  assert.equal((await store.removeFaceUnlock('')).ok, false)
  assert.ok(calls.includes('POST /v1/platform/auth/passkeys/remove'))
  assert.equal(store.meta.bindings.click['face-unlock-remove'] !== undefined, true)

  const off = rig((path) => path.endsWith('/auth/session') ? response({ actor: { id: 'person-a', roles: ['reader'] } }) : path === '/v1/platform/auth/passkeys' ? response({ error: { code: 'NOT_FOUND' } }, 404) : response({ data: {} }))
  await off.ready
  await off.loadFaceUnlock()
  assert.equal(off.getState().faceUnlock.status, 'disabled')
  const down = rig((path) => path.endsWith('/auth/session') ? response({ actor: { id: 'person-a', roles: ['reader'] } }) : path === '/v1/platform/auth/passkeys' ? response({}, 500) : response({ data: {} }))
  await down.ready
  await down.loadFaceUnlock()
  assert.equal(down.getState().faceUnlock.status, 'failed')
})
