import test from 'node:test'
import assert from 'node:assert/strict'
import { UI, SCENARIOS, BOXES, PILLS, ROLE_IDS, NAV, pillsFor, relevantBoxes, resolveAsk, scenarioById, boxById, tr } from './ai-first-content.js'

const facts = (id) => scenarioById(id).facts

test('three roles each get their own pills, and the pills differ by role', () => {
  assert.deepEqual(ROLE_IDS, ['student', 'advisor', 'registrar'])
  const sets = ROLE_IDS.map((r) => pillsFor(r, facts(SCENARIOS.find((s) => s.role === r).id)).map((p) => p.id))
  for (const set of sets) assert.ok(set.length >= 3)
  assert.equal(new Set(sets.flat()).size, sets.flat().length, 'no pill is shared between roles')
})

test('every pill opens a box of the same role; every role has navigation', () => {
  for (const role of ROLE_IDS) {
    assert.ok(NAV[role].length >= 3)
    for (const pill of PILLS[role]) assert.equal(boxById(pill.box)?.role, role, pill.id)
  }
})

test('a pill whose box is not relevant is not shown', () => {
  const holdPills = (id) => pillsFor('student', facts(id)).map((p) => p.box)
  assert.ok(!holdPills('student-default').includes('hold'))
  assert.ok(holdPills('student-hold').includes('hold'))
  assert.ok(holdPills('student-default').includes('waitlist'))
  assert.ok(!holdPills('student-hold').includes('waitlist'))
  assert.deepEqual(pillsFor('advisor', facts('advisor-quiet')).map((p) => p.box).filter((b) => b === 'overrides' || b === 'conflict'), [])
})

test('boxes appear only when relevant', () => {
  const ids = (scenario, role) => relevantBoxes(role, facts(scenario)).map((b) => b.id)
  assert.ok(ids('student-hold', 'student').includes('hold'))
  assert.ok(!ids('student-default', 'student').includes('hold'))
  assert.ok(ids('student-hold', 'student').includes('override'))
  assert.ok(ids('advisor-default', 'advisor').includes('overrides'))
  assert.ok(!ids('advisor-quiet', 'advisor').includes('overrides'))
  assert.ok(ids('registrar-default', 'registrar').includes('overflow'))
  assert.ok(!ids('registrar-quiet', 'registrar').includes('overflow'))
  assert.ok(!ids('registrar-default', 'registrar').includes('hold'), 'boxes never cross roles')
})

test('boxes carry what the design needs: kind, title, example asks, a result', () => {
  for (const box of BOXES) {
    assert.ok(['answer', 'change'].includes(box.kind))
    assert.ok(box.asks.length >= 1 && box.asks.length <= 2, 'few example asks')
    for (const text of [box.title, box.result, ...box.asks]) assert.ok(tr(text, 'en') && tr(text, 'es'), box.id)
    assert.ok(box.values.length >= 1)
  }
  assert.ok(BOXES.some((b) => b.kind === 'change'))
})

test('en-US and es-US exist for every visible string', () => {
  const walk = (o, path) => { for (const [k, v] of Object.entries(o)) { if (typeof v?.en === 'string') assert.ok(v.es, `${path}.${k}`); else if (v && typeof v === 'object') walk(v, `${path}.${k}`) } }
  walk(UI, 'UI')
  for (const role of ROLE_IDS) for (const p of PILLS[role]) assert.ok(p.ask.en && p.ask.es)
  for (const s of SCENARIOS) assert.ok(s.label.en && s.label.es)
})

test('What can I do? resolves to options in both languages; other asks resolve to a relevant box', () => {
  for (const text of ['What can I do?', 'what can i do', '¿Qué puedo hacer?', 'help']) assert.equal(resolveAsk(text, 'student', facts('student-default')).type, 'options', text)
  assert.deepEqual(resolveAsk('Show my schedule', 'student', facts('student-default')), { type: 'box', box: 'schedule' })
  assert.deepEqual(resolveAsk('Mostrar mi horario', 'student', facts('student-default')), { type: 'box', box: 'schedule' })
  assert.deepEqual(resolveAsk('find an open calculus class', 'student', facts('student-default')), { type: 'box', box: 'open-seats' })
  assert.equal(resolveAsk('why do I have a hold', 'student', facts('student-default')).type, 'none', 'a box that is not relevant does not answer')
  assert.deepEqual(resolveAsk('why do I have a hold', 'student', facts('student-hold')), { type: 'box', box: 'hold' })
  assert.equal(resolveAsk('', 'student', facts('student-default')).type, 'none')
  assert.equal(resolveAsk('zebra', 'advisor', facts('advisor-default')).type, 'none')
})
