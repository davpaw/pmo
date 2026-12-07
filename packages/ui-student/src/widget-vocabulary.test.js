import test from 'node:test'
import assert from 'node:assert/strict'
import { MODULE_DESIGNS } from '../../../src/contracts/module-designs.js'
import { DESIGN_WIDGET_IDS } from './widget-vocabulary.js'

test('the design widget vocabulary has no repeats and every module design cites a widget in it or none', () => {
  assert.equal(new Set(DESIGN_WIDGET_IDS).size, DESIGN_WIDGET_IDS.length)
  assert.ok(DESIGN_WIDGET_IDS.includes('classes') && DESIGN_WIDGET_IDS.includes('student-health'))
  for (const design of MODULE_DESIGNS) {
    const widget = design.assets?.widget
    assert.ok(widget === null || widget === undefined || DESIGN_WIDGET_IDS.includes(widget), `${design.moduleId} cites unknown widget ${widget}`)
  }
})

test('a widget name outside the vocabulary is caught by the module design validator', async () => {
  const { validateModuleDesigns } = await import('../../../src/contracts/module-designs.js')
  const designs = MODULE_DESIGNS.map((design, index) => (index === 0 ? { ...design, assets: { ...design.assets, widget: 'no-such-widget' } } : design))
  const found = validateModuleDesigns({ designs, knownWidgets: [...DESIGN_WIDGET_IDS], knownStudios: null, knownPilots: null })
  assert.ok(found.some((message) => /no-such-widget/.test(message)), JSON.stringify(found).slice(0, 200))
})
