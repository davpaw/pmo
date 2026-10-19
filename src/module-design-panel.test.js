import test from 'node:test'
import assert from 'node:assert/strict'
import { renderModuleDesign } from './module-design-panel.js'
import { MODULE_DESIGNS } from './contracts/module-designs.js'

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])

test('a designed module shows who approves, why, and the live-number strip', () => {
  const markup = renderModuleDesign({ item: { id: 'enrollment' }, escapeHtml })
  assert.match(markup, /data-module-design="enrollment"/)
  assert.match(markup, /data-design-live="enrollment"/)
  assert.match(markup, /Needs enrollment manager and financial aid reviewer/)
  assert.match(markup, /Why: /)
})

test('an outlined module shows what is still open and no live strip', () => {
  const markup = renderModuleDesign({ item: { id: 'operations' }, escapeHtml })
  assert.match(markup, /Still open/)
  assert.doesNotMatch(markup, /data-design-live/)
})

test('every module with a card renders, and unknown modules render nothing', () => {
  for (const card of MODULE_DESIGNS) assert.ok(renderModuleDesign({ item: { id: card.moduleId }, escapeHtml }).length > 0, card.moduleId)
  assert.equal(renderModuleDesign({ item: { id: 'nope' }, escapeHtml }), '')
})

test('card text is escaped', () => {
  const markup = renderModuleDesign({ item: { id: 'admissions' }, escapeHtml: (value) => `[${value}]` })
  assert.match(markup, /\[Which files are ready for a decision/)
})
