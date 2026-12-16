import test from 'node:test'
import assert from 'node:assert/strict'
import { BOXES, ROLE_IDS, LANGS, resolveAsk, scenarioById } from './ai-first-content.js'
import { explainPage, explainBox, EXPLAIN_KEYS } from './ai-first-explain.js'

test('the page AI explains every role and every box in en-US and es-US', () => {
  for (const lang of LANGS) {
    for (const role of ROLE_IDS) assert.ok(explainPage(role, lang).length > 40, `${role} ${lang}`)
    for (const box of BOXES) assert.ok(explainBox(box.id, lang).length > 20, `${box.id} ${lang}`)
  }
  assert.deepEqual([...EXPLAIN_KEYS.boxes].sort(), BOXES.map((b) => b.id).sort(), 'key parity with the boxes')
  assert.deepEqual(EXPLAIN_KEYS.pages.sort(), [...ROLE_IDS].sort())
})

test('English and Spanish explanations differ and every change box says who approves', () => {
  for (const role of ROLE_IDS) assert.notEqual(explainPage(role, 'en'), explainPage(role, 'es'))
  for (const box of BOXES.filter((b) => b.kind === 'change')) assert.match(explainBox(box.id, 'en'), /approv|advisor decides|goes to/i, box.id)
  for (const role of ROLE_IDS) assert.match(explainPage(role, 'en'), /cannot change anything/)
  for (const role of ROLE_IDS) assert.match(explainPage(role, 'es'), /no puedo cambiar nada/)
})

test('asking what this page is resolves to the page AI in both languages', () => {
  const facts = scenarioById('student-default').facts
  for (const q of ['What is this page?', 'explain this', 'About this page', '¿Qué es esta página?', 'Explica esto', 'Acerca de esta página']) assert.equal(resolveAsk(q, 'student', facts).type, 'about', q)
  assert.equal(resolveAsk('What can I do?', 'student', facts).type, 'options')
})
