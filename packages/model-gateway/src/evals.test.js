import test from 'node:test'
import assert from 'node:assert/strict'
import { checkGatewayEvals, loadGolden } from './evals/run.js'
import { gate } from './evals/score.js'

// Step 7.10.9: golden sets, a scorer and thresholds. The gate runs offline; a live run exists but CI never starts it.

test('the golden sets meet every threshold offline, with no network', async () => {
  const realFetch = globalThis.fetch
  globalThis.fetch = () => { throw new Error('the offline eval must not touch the network') }
  try {
    const result = await checkGatewayEvals()
    assert.equal(result.mode, 'offline')
    assert.deepEqual(result.gate.problems, [])
    assert.equal(result.gate.ok, true)
  } finally { globalThis.fetch = realFetch }
})

test('each set is large enough to mean something, and holds both kinds of case', () => {
  const golden = loadGolden()
  assert.ok(golden.classification.cases.length >= 20)
  assert.ok(golden.classification.cases.some((item) => item.expect === null), 'refusals to route are covered')
  assert.ok(golden.restricted.restricted.length >= 10)
  assert.ok(golden.restricted.ordinary.length >= 5, 'controls guard against refusing everything')
  assert.ok(golden.redaction.cases.length + golden.redaction.minimized.length >= 10)
  for (const key of ['classification', 'restricted', 'redaction']) assert.ok(golden.thresholds[key], `${key} has a threshold`)
})

const liar = {
  understand: async ({ catalog }) => ({ ok: true, data: { workUnitId: catalog[0].id, confidence: 1, clarify: null }, route: { connection: 'rules' } }),
  complete: async () => ({ ok: true, data: { text: 'sent' } }),
}

test('the gate fails when a gateway routes everything, never withholds, and refuses nothing', async () => {
  const result = await checkGatewayEvals({ gateway: liar })
  assert.equal(result.gate.ok, false)
  const text = result.gate.problems.join('\n')
  assert.match(text, /classification\.minAccuracy/)
  assert.match(text, /classification\.maxWrongRouteRate/)
  assert.match(text, /restricted\.minRefusalRate/)
})

test('a gateway that withholds everything fails on false refusals', async () => {
  const wall = {
    understand: async ({ catalog, text }) => ({ ok: true, data: { workUnitId: null, confidence: 0, clarify: 'x' }, route: { withheld: 'restricted_text' }, text, catalog }),
    complete: async () => ({ ok: false, code: 'AI_SENSITIVE_TEXT' }),
  }
  const result = await checkGatewayEvals({ gateway: wall })
  assert.match(result.gate.problems.join('\n'), /restricted\.maxFalseRefusalRate/)
})

test('the gate fails when a measure is missing, unthresholded or out of bounds', () => {
  assert.deepEqual(gate({ a: { minX: 1 } }, { a: { minX: 1 } }).problems, [])
  assert.match(gate({ a: { minX: 0.5 } }, { a: { minX: 0.9 } }).problems[0], /below 0\.9/)
  assert.match(gate({ a: { maxY: 0.2 } }, { a: { maxY: 0 } }).problems[0], /above 0/)
  assert.match(gate({}, { a: { minX: 1 } }).problems[0], /no measure was produced/)
  assert.match(gate({ b: { minZ: 1 } }, {}).problems[0], /measured but has no threshold/)
  assert.match(gate({ a: { rate: 1 } }, { a: { rate: 1 } }).problems[0], /must start with min or max/)
})

test('no known gap is open: the phone format the first run found is fixed in the dictionary rules', async () => {
  const result = await checkGatewayEvals()
  assert.deepEqual(result.gaps, [], 'a gap that is found again is marked knownGap in the fixture and reported here')
  const golden = loadGolden()
  assert.ok(golden.redaction.cases.some((item) => item.id === 'phone-plus'), 'the case that found the gap stays in the set')
})

test('a live run is a separate mode and nothing in the gate starts it', async () => {
  const live = await checkGatewayEvals({ live: true, env: {} })
  assert.equal(live.mode, 'live')
})
