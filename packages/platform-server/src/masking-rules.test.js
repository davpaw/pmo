import { rmSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createModelGateway, resolveModelConfig } from '@highered/model-gateway'
import { createDictionaryStore } from './dictionary-store.js'
import { createMaskingRulesProvider } from './masking-rules.js'
import { createHarness } from './test-harness.js'

// Step 7.10.50: the college's dictionary masking rules reach the live path, and a failure never means no masking.

const attr = (name, extra = {}) => ({ name, type: 'string', cardinality: 'one', description: 'A definition field.', classification: 'identity', personalData: true, authority: 'college', retention: 'P7Y', protection: { kind: 'mask', mask: { rule: 'full' } }, ...extra })
const entity = (attributes, id = 'person') => ({ id, kind: 'delivered', module: 'people', workspace: 'people', title: 'Person definition', description: 'Describes the person record.', status: 'approved', version: 1, owner: 'registrar', source: 'college', supply: 'import', holdsPersonalData: true, changesOverTime: false, businessKeys: ['permit_no'], attributes })
const dictionary = (...attributes) => ({ version: 1, namespace: 'x_test_', types: [], extensions: [], entities: [entity([attr('permit_no', { pattern: '^PRM-\\d{5}$' }), ...attributes])] })
const memory = () => { const map = new Map(); return { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, String(value)), removeItem: (key) => map.delete(key), map } }

const ENV = {
  HIGHERED_AI_PRIMARY_BASE_URL: 'https://primary.example/v1', HIGHERED_AI_PRIMARY_API_KEY: 'sk-platform-test-key-2222', HIGHERED_AI_PRIMARY_MODEL: 'text-a',
  HIGHERED_AI_PRIMARY_AGREEMENT_REFERENCE: 'agreement://test/primary',
}
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const chooses = (id) => json({ choices: [{ message: { content: JSON.stringify({ workUnitId: id, confidence: 0.9, clarify: null }) } }] })
const AIROUTER = { HIGHERED_AI_AIROUTER_ENABLED: 'true', HIGHERED_AI_AIROUTER_BASE_URL: 'https://airouter.example', HIGHERED_AI_AIROUTER_TOKEN: 'tok-airouter-test-3333', HIGHERED_AI_AIROUTER_AGREEMENT_REFERENCE: 'agreement://test/airouter' }
const gatewayWith = (seen, env = ENV) => createModelGateway({ config: resolveModelConfig(env), fetch: async (url, init) => { seen.push(JSON.parse(init.body)); return String(url).includes('airouter.example') ? json({ reply: 'ok' }) : chooses('highered.academics.academic-plan') } })
const sentText = (call) => JSON.stringify(call)

test('a personal-data pattern attribute in the published dictionary becomes a masking rule, and a new version refreshes it without a restart', () => {
  const storage = memory()
  const store = createDictionaryStore({ storage })
  const provider = createMaskingRulesProvider({ storage })
  assert.deepEqual(provider.rules(), [])
  assert.equal(provider.status().reason, 'no_dictionary')
  store.load(dictionary())
  assert.equal(provider.rules().length, 1)
  assert.equal(provider.status().source, 'dictionary')
  assert.equal(provider.status().dictionaryVersion, 1)
  store.load(dictionary(attr('badge_no', { pattern: '^BDG-\\d{6}$' })))
  assert.equal(provider.rules().length, 2)
  assert.equal(provider.status().dictionaryVersion, 2)
  assert.doesNotMatch(JSON.stringify(provider.status()), /PRM-|BDG-|\\d/, 'status holds names and counts, never a pattern or a value')
})

test('a dictionary that cannot be read falls back to the delivered rules and says so, and a blip keeps the rules already known', () => {
  const storage = memory()
  const store = createDictionaryStore({ storage })
  store.load(dictionary())
  const provider = createMaskingRulesProvider({ storage })
  assert.equal(provider.rules().length, 1)
  const getItem = storage.getItem
  storage.getItem = () => { throw new Error('disk gone') }
  assert.equal(provider.rules().length, 1, 'rules already known stay while the store blips')
  assert.equal(provider.status().source, 'last-known')
  assert.equal(provider.status().reason, 'store_unavailable')
  storage.getItem = getItem
  assert.equal(provider.status().source, 'dictionary')
  const fresh = createMaskingRulesProvider({ storage: { getItem: () => { throw new Error('x') }, setItem: () => {} } })
  assert.deepEqual(fresh.rules(), [])
  assert.equal(fresh.status().source, 'delivered')
  assert.equal(createMaskingRulesProvider({}).status().reason, 'no_store')
})

test('the number of rules from a dictionary is bounded, and what is over the bound is listed, not silently dropped', () => {
  const storage = memory()
  const store = createDictionaryStore({ storage })
  store.load(dictionary(...Array.from({ length: 55 }, (_, i) => attr(`code_${i}`, { pattern: `^Q${String(i).padStart(2, '0')}-\\d{4}$` }))))
  const provider = createMaskingRulesProvider({ storage })
  assert.equal(provider.rules().length, 50)
  assert.equal(provider.status().rules, 50)
  assert.equal(provider.status().problems.filter((item) => item.reason === 'over_rule_limit').length, 6)
})

test('the gateway masks a college identifier in understand and complete once the server supplies its rules, and still masks the delivered kinds when the provider fails', async () => {
  const seen = []
  const gateway = gatewayWith(seen)
  const catalog = [{ id: 'highered.academics.academic-plan', label: 'Change my plan', examples: ['change my plan'] }]
  await gateway.understand({ text: 'change my plan, permit PRM-12345 and e@school.edu', catalog })
  assert.doesNotMatch(sentText(seen[0]), /\[id\]/, 'no college rules yet: the permit is not recognised as an identifier')
  assert.doesNotMatch(sentText(seen[0]), /e@school\.edu/, 'the delivered email rule always applies')
  const storage = memory(); createDictionaryStore({ storage }).load(dictionary())
  gateway.setMaskingRules(createMaskingRulesProvider({ storage }).rules)
  seen.length = 0
  await gateway.understand({ text: 'change my plan, permit PRM-12345', catalog })
  assert.doesNotMatch(sentText(seen[0]), /PRM-12345/)
  assert.match(sentText(seen[0]), /permit \[id\]/, 'masked by the college rule, not by the name heuristic')
  await gateway.complete({ system: 'Reply briefly.', user: 'my permit is PRM-12345', freeText: true })
  assert.doesNotMatch(sentText(seen[1]), /PRM-12345/)
  gateway.setMaskingRules(() => { throw new Error('provider broke') })
  seen.length = 0
  await gateway.complete({ system: 'Reply briefly.', user: 'write to e@school.edu or +1 (555) 867 5309', freeText: true })
  assert.doesNotMatch(sentText(seen[0]), /e@school\.edu|867 5309/, 'a failing provider falls back to the delivered rules, never to none')
})

test('on the server, a college identifier never reaches the model through route or relay, and an operator sees which rules apply', async (t) => {
  const seen = []
  const h = createHarness({ apiOptions: { modelGateway: gatewayWith(seen, { ...ENV, ...AIROUTER }) } })
  t.after(() => rmSync(h.dir, { recursive: true, force: true }))
  h.api.dictionary.store.load(dictionary())
  await h.call('student-1', 'PUT', '/v1/platform/consent', { body: { scopes: ['ai-context:guidance'] } })
  const routed = await h.call('student-1', 'POST', '/v1/platform/ai/route', { body: { text: 'change my plan, my permit is PRM-12345' } })
  assert.equal(routed.status, 200)
  assert.equal(seen.length, 1)
  assert.match(sentText(seen[0]), /my permit is \[id\]/, 'masked by the college rule, not by the name heuristic')
  const relayed = await h.call('student-1', 'POST', '/v1/platform/ai/complete', { body: { operation: 'chat', history: [{ role: 'user', content: 'permit PRM-12345 please' }] } })
  assert.ok(relayed.status < 500, JSON.stringify(relayed.body))
  assert.ok(seen.length >= 1)
  for (const call of seen) assert.doesNotMatch(sentText(call), /PRM-12345/)
  assert.match(sentText(seen.at(-1)), /permit \[id\] please/, 'the relayed history was masked by the college rule')
  const status = await h.call('admin-1', 'GET', '/v1/platform/ai')
  assert.equal(status.status, 200)
  assert.equal(status.body.masking.source, 'dictionary')
  assert.equal(status.body.masking.rules, 1)
  assert.doesNotMatch(JSON.stringify(status.body.masking), /PRM-/)
})
