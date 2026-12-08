import test from 'node:test'
import assert from 'node:assert/strict'
import { loadPlanData } from './load-plan-data.js'

test('public JSON loading preserves complete plan data and same-origin credentials', async () => {
  const value = { version: 1, steps: [{ id: '1.1.1', notes: 'retained history' }] }
  const got = await loadPlanData('/pmo/assets/plan-hash.json', { fetchImpl: async (url, options) => {
    assert.equal(url, '/pmo/assets/plan-hash.json');assert.deepEqual(options, { credentials: 'same-origin' })
    return { ok: true, json: async () => value }
  } })
  assert.deepEqual(got, value)
})
test('missing, malformed and invalid required assets fail closed with a safe accessible error', async () => {
  for (const fetchImpl of [async () => { throw Error('private transport detail') }, async () => ({ ok: false }), async () => ({ ok: true, json: async () => { throw Error('malformed') } }), async () => ({ ok: true, json: async () => [] })]) {
    const attributes = {}, app = { textContent: '', setAttribute: (key, value) => { attributes[key] = value } }
    await assert.rejects(loadPlanData('/missing', { fetchImpl, documentObject: { getElementById: () => app } }), /Required public PMO data/)
    assert.equal(attributes.role, 'alert');assert.match(app.textContent, /Reload/);assert.doesNotMatch(app.textContent, /private transport/)
  }
})
