import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { executiveModule } from './index.js'

// Step 8.16.4: the connected Forecast scenario runs against the platform's forecast read, and a saved scenario is the executive's own
// record filed and confirmed through the platform. The answers below are recorded from the server's handlers.
const CURRENT = {"found":true,"basis":"modeled","asOf":"2026-10-18T14:00:00.000Z","base":{"admits":3200,"yieldPct":31,"seats":1000,"tuition":14200,"aidPct":38,"seatsPerSection":60},"limits":{"aidPct":{"min":30,"max":50},"outreach":{"min":0,"max":3},"sections":{"min":0,"max":6}},"scenario":{"aidPct":38,"outreach":1,"sections":0},"clamped":[],"result":{"settings":{"aidPct":38,"outreach":1,"sections":0},"demand":992,"seats":1000,"expected":992,"unmet":0,"low":923,"high":1000,"yieldPct":31,"utilizationPct":99,"netRevenueM":10.9,"sectionsNeeded":0,"aidPoints":0,"outreachPoints":0},"current":{"settings":{"aidPct":38,"outreach":1,"sections":0},"demand":992,"seats":1000,"expected":992,"unmet":0,"low":923,"high":1000,"yieldPct":31,"utilizationPct":99,"netRevenueM":10.9,"sectionsNeeded":0,"aidPoints":0,"outreachPoints":0}}
const CHANGED = {"found":true,"basis":"modeled","asOf":"2026-10-18T14:00:00.000Z","base":{"admits":3200,"yieldPct":31,"seats":1000,"tuition":14200,"aidPct":38,"seatsPerSection":60},"limits":{"aidPct":{"min":30,"max":50},"outreach":{"min":0,"max":3},"sections":{"min":0,"max":6}},"scenario":{"aidPct":44,"outreach":1,"sections":0},"clamped":[],"result":{"settings":{"aidPct":44,"outreach":1,"sections":0},"demand":1078,"seats":1000,"expected":1000,"unmet":78,"low":1000,"high":1000,"yieldPct":33.7,"utilizationPct":100,"netRevenueM":10.5,"sectionsNeeded":2,"aidPoints":2.7,"outreachPoints":0},"current":{"settings":{"aidPct":38,"outreach":1,"sections":0},"demand":992,"seats":1000,"expected":992,"unmet":0,"low":923,"high":1000,"yieldPct":31,"utilizationPct":99,"netRevenueM":10.9,"sectionsNeeded":0,"aidPoints":0,"outreachPoints":0}}
const SAVED_RUN = {"settings":{"aidPct":44,"outreach":1,"sections":0},"demand":1078,"seats":1000,"expected":1000,"unmet":78,"low":1000,"high":1000,"yieldPct":33.7,"utilizationPct":100,"netRevenueM":10.5,"sectionsNeeded":2,"aidPoints":2.7,"outreachPoints":0}
const response = (body, status = 200) => ({ status, json: async () => body })
const rig = ({ saveStatus = 202, executeStatus = 200, scenarios = [], sentence = null } = {}) => {
  const seen = []
  const store = createHost({ modules: [executiveModule], platform: { url: 'https://college.example', fetchImpl: async (url, options = {}) => {
    const address = new URL(url), method = options.method ?? 'GET'
    if (address.pathname.endsWith('/auth/session')) return response({ actor: { id: 'exec-1', roles: ['executive'] } })
    seen.push({ path: address.pathname, search: address.search, method, body: options.body ? JSON.parse(options.body) : null })
    if (method === 'POST' && address.pathname === '/v1/enrollment/forecast-scenario') return saveStatus === 202 ? response({ proposal: { id: 'prop-1', revision: 'r1', status: 'awaiting_approval' } }, 202) : response({ error: { code: 'SCENARIO_LIMIT' } }, saveStatus)
    if (method === 'POST' && address.pathname.endsWith('/execute')) return executeStatus === 200 ? response({ proposal: { id: 'prop-1', status: 'executed' } }) : response({ error: { code: 'STEP_UP_REQUIRED' } }, executeStatus)
    if (address.pathname === '/v1/enrollment/forecast-sentence') return sentence ? sentence(address) : response({ error: { code: 'NOT_FOUND' } }, 404)
    if (address.pathname === '/v1/enrollment/forecast') return response({ data: address.searchParams.get('aidPct') === '44' ? CHANGED : CURRENT })
    if (address.pathname === '/v1/enrollment/saved-scenarios') return response({ data: { found: true, limit: 2, scenarios } })
    return response({ data: { found: true, columns: [], rows: [] } })
  } } })
  return { store, seen }
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 40))
const page = (store) => renderAppHtml(store.getState(), store.meta)
const flat = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const ui = { focusAfter() {} }
const change = (store, field, value) => store.meta.bindings.change['scenario-live'](store, { dataset: { field }, value: String(value) })

test('the sliders run against the server forecast, with its basis and as-of, and the server\'s own figures', async () => {
  const { store, seen } = rig()
  await store.ready; await settle()
  assert.ok(seen.some((call) => call.path === '/v1/enrollment/forecast' && call.search === ''))
  const out = flat(page(store))
  assert.match(out, /Basis: modeled estimate from admit, yield and seat counts\. Data as of Oct 18, 2026\./)
  assert.match(out, /Scenario: 38%\. Current: 38%\./)
  assert.match(out, /Scale: |Outreach/)
  assert.match(out, /Expected enrolled\s+992/)
  await change(store, 'aidPct', 44); await settle()
  assert.ok(seen.some((call) => call.path === '/v1/enrollment/forecast' && new URLSearchParams(call.search).get('aidPct') === '44'), 'the read carries the slider setting')
  assert.match(flat(page(store)), /Scenario: 44%\. Current: 38%\./)
  assert.match(flat(page(store)), /At the current settings: 992/)
})

test('reset returns the read to the current settings', async () => {
  const { store, seen } = rig()
  await store.ready; await settle()
  await change(store, 'aidPct', 44); await settle()
  await store.meta.bindings.click['scenario-reset-live'](store); await settle()
  assert.equal(seen.at(-3).path === '/v1/enrollment/forecast' || seen.at(-2).path === '/v1/enrollment/forecast' || seen.at(-1).path === '/v1/enrollment/forecast', true)
  assert.match(flat(page(store)), /Scenario: 38%\. Current: 38%\./)
})

test('saving files a request as the signed-in session and confirms it as the owner, with no person in the payload', async () => {
  const { store, seen } = rig()
  await store.ready; await settle()
  await change(store, 'aidPct', 44); await settle()
  await store.meta.bindings.click['scenario-save-live'](store, { dataset: {} }, ui); await settle()
  const posts = seen.filter((call) => call.method === 'POST')
  assert.equal(posts.length, 2)
  assert.equal(posts[0].path, '/v1/enrollment/forecast-scenario')
  assert.equal(posts[0].body.subject, 'exec-1')
  assert.deepEqual(posts[0].body.payload.settings, { aidPct: 44, outreach: 1, sections: 0 })
  assert.equal(Object.keys(posts[0].body.payload).sort().join(), 'label,settings')
  assert.equal(posts[1].path, '/v1/platform/proposals/prop-1/execute')
  assert.equal(posts[1].body.baseRevision, 'r1')
  assert.match(flat(page(store)), /Your scenario was saved\./)
})

test('a refusal is shown in words and the sliders stay where they were', async () => {
  for (const [options, words] of [[{ saveStatus: 403 }, /Two scenarios are already saved/], [{ executeStatus: 403 }, /multi-factor verification/]]) {
    const { store } = rig(options)
    await store.ready; await settle()
    await change(store, 'aidPct', 44); await settle()
    await store.meta.bindings.click['scenario-save-live'](store, { dataset: {} }, ui); await settle()
    assert.match(flat(page(store)), words)
    assert.match(flat(page(store)), /Scenario: 44%\./)
  }
})

test('saved scenarios are listed with the server\'s runs next to the sliders, and one is removed through the platform', async () => {
  const saved = [{ id: 'scn-1', label: 'More aid', settings: { aidPct: 44, outreach: 1, sections: 0 }, savedAt: '2026-12-12T10:00:00Z', result: SAVED_RUN }]
  const { store, seen } = rig({ scenarios: saved })
  await store.ready; await settle()
  const out = flat(page(store))
  assert.match(out, /Saved 1: More aid/); assert.match(out, /On the sliders/)
  assert.match(out, new RegExp(SAVED_RUN.expected.toLocaleString('en-US')))
  await store.meta.bindings.click['scenario-remove-live'](store, { dataset: { id: 'scn-1' } }, ui); await settle()
  const removal = seen.filter((call) => call.method === 'POST')[0]
  assert.deepEqual(removal.body.payload, { remove: 'scn-1' })
  assert.equal(removal.body.subject, 'exec-1')
})

test('a refused or expired read shows words and no scenario', async () => {
  const store = createHost({ modules: [executiveModule], platform: { url: 'https://college.example', fetchImpl: async (url) => (new URL(url).pathname.endsWith('/auth/session') ? response({ actor: { id: 'exec-1', roles: ['executive'] } }) : response({ error: { code: 'ACCESS_POLICY_DENIED' } }, 403)) } })
  await store.ready; await settle()
  assert.doesNotMatch(flat(page(store)), /Expected enrolled|data-connected-scenario/)
  assert.doesNotMatch(page(store), /data-connected-scenario/)
})

const form = (sentence) => ({ elements: { namedItem: (name) => (name === 'sentence' ? { value: sentence } : null) } })
const ask = (store, sentence) => store.meta.bindings.submit['scenario-sentence-live'](store, form(sentence))
const MODEL = { found: true, basis: 'model-suggestion', settings: { aidPct: 44, outreach: 1, sections: 1 }, current: { aidPct: 38, outreach: 1, sections: 0 }, changes: ['aidPct', 'sections'], clamped: [] }

test('a sentence is read by the model on the server and shown as a suggestion; nothing changes until it is applied', async () => {
  const { store, seen } = rig({ sentence: () => response({ data: MODEL }) })
  await store.ready; await settle()
  await ask(store, 'raise aid to 44 and open one more section'); await settle()
  const call = seen.find((item) => item.path === '/v1/enrollment/forecast-sentence')
  const params = new URLSearchParams(call.search)
  assert.deepEqual([params.get('aidPct'), params.get('outreach'), params.get('sections')], ['38', '1', '0'])
  const out = flat(page(store))
  assert.match(out, /Suggested: aid discount 44%/); assert.match(out, /Read by the model on the server\. Nothing has changed until you apply it\./)
  assert.match(out, /Scenario: 38%\. Current: 38%\./, 'the sliders are unchanged')
  assert.equal(seen.filter((item) => new URLSearchParams(item.search).get('aidPct') === '44' && item.path === '/v1/enrollment/forecast').length, 0)
  await store.meta.bindings.click['scenario-apply-live'](store); await settle()
  assert.match(flat(page(store)), /Scenario: 44%\. Current: 38%\./)
  assert.doesNotMatch(flat(page(store)), /Suggested:/)
})

test('with no model the plain rules read the sentence and the page says so; an unrelated sentence says it names no control', async () => {
  const { store } = rig({ sentence: () => response({ data: { found: false, code: 'ASSISTANT_OFFLINE', message: 'x' } }) })
  await store.ready; await settle()
  await ask(store, 'raise the aid discount to 44%'); await settle()
  assert.match(flat(page(store)), /Suggested: aid discount 44%/); assert.match(flat(page(store)), /model is not available, so this was read by the plain rules/)
  await ask(store, 'how is the weather'); await settle()
  assert.match(flat(page(store)), /does not name the aid discount, outreach or extra sections/)
  await store.meta.bindings.click['scenario-dismiss-live'](store); await settle()
  assert.doesNotMatch(flat(page(store)), /does not name/)
})

test('an unserved unit (no model connection on the server) falls back the same way, and dismissing keeps the sliders', async () => {
  const { store } = rig()
  await store.ready; await settle()
  await ask(store, 'open one more section'); await settle()
  assert.match(flat(page(store)), /plain rules/)
  await store.meta.bindings.click['scenario-dismiss-live'](store); await settle()
  assert.match(flat(page(store)), /Scenario: 38%\. Current: 38%\./)
})
