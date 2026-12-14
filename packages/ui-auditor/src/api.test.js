import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { auditorModule } from './index.js'
import { auditApi } from './api.js'
const response = (body, status = 200) => ({ status, json: async () => body })
const rig = (read, roles = ['auditor']) => {
  const calls = []
  const store = createHost({ modules: [auditorModule], platform: { url: 'https://college.example', fetchImpl: async (url, options) => {
    calls.push({ path: new URL(url).pathname, method: options.method })
    return url.endsWith('/session') ? response({ actor: { id: 'reader', roles } }) : read(url)
  } } })
  return { store, calls }
}
test('audit shows server redaction and incomplete history and refuses every write entry point', async () => {
  const { store, calls } = rig(() => response({ entries: [{ seq: 4, hash: 'earlier', restricted: true }], head: 'latest', protectedCounts: { health: 1 } }))
  await store.ready
  const markup = renderAppHtml(store.getState(), store.meta)
  assert.match(markup, /Incomplete history/)
  assert.match(markup, /Protected counts/)
  assert.match(markup, /redacted by the server/)
  // 8.77.22: the auditor has the shell's ask box, which only finds and explains; it offers no write, propose or approve control.
  assert.match(markup, /data-form="ask"/)
  assert.doesNotMatch(markup, /data-action="api-submit"|Preview retention|Alex Rivera/)
  assert.doesNotMatch(markup, /data-action="(?:approve|propose|submit-suggestion|decide)[^"]*"/)
  const count = calls.length
  for (const result of [await store.ask('change it'), await store.submitSuggestion(), await store.change('/v1/platform/retention/disposal', {})]) assert.equal(result.code, 'READ_ONLY')
  assert.equal(calls.length, count)
  assert.ok(calls.every(call => !call.method || call.method === 'GET'))
  await store.loadDetail('/v1/platform/audit?after=4')
  assert.equal(calls.length, count + 1)
  assert.match(markup, /<label>Read entries after sequence/)
})
test('unauthorized identity makes no evidence reads; failures never fall back to demonstration data', async () => {
  const denied = rig(() => { throw Error('must not read') }, ['student'])
  await denied.store.ready
  assert.equal(denied.calls.length, 1)
  for (const status of [401, 403, 503]) {
    const { store } = rig(() => response({ error: { code: 'REFUSED' } }, status))
    await store.ready
    const markup = renderAppHtml(store.getState(), store.meta)
    assert.doesNotMatch(markup, /data-form="audit-page"|Alex Rivera|Preview retention/)
    if (status === 401) assert.equal(store.getState().actor, null)
  }
})
test('audit restricts detail paths and escapes evidence; bounded records report truncation', async () => {
  assert.equal(auditApi.allows('/v1/platform/audit?after=2', 'GET'), true)
  for (const path of ['/v1/platform/audit/../retention', '/v1/platform/audit?after=-1', '/v1/platform/audit?after=1&after=2', '/v1/platform/retention/disposal']) assert.equal(auditApi.allows(path, 'GET'), false)
  assert.equal(auditApi.allows('/v1/platform/audit', 'POST'), false)
  const entries = Array.from({ length: 101 }, (_, i) => ({ seq: i + 1, hash: '<script>bad</script>' }))
  const { store } = rig(() => response({ entries, head: entries.at(-1).hash }))
  await store.ready
  const markup = renderAppHtml(store.getState(), store.meta)
  assert.match(markup, /Showing 100 of 101 items/)
  assert.match(markup, /Incomplete history/)
  assert.doesNotMatch(markup, /<script>/)
})

test('the auditor ask box never proposes or writes (8.77.22)', async () => {
  const { store, calls } = rig(() => response({ entries: [], head: 'h', protectedCounts: {} }))
  await store.ready
  const count = calls.length
  const write = await store.ask('approve the retention disposal')
  assert.equal(write.code, 'READ_ONLY')
  assert.equal(calls.length, count, 'asking sends no request')
  assert.ok(calls.every(call => !call.method || call.method === 'GET'))
})
