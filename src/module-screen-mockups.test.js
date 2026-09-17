import test from 'node:test'
import assert from 'node:assert/strict'

import { projectTree } from './portal-data.js'
import { getModuleScreenDefinitions, renderModuleScreenMockups } from './module-screen-mockups.js'

const allModules = projectTree.flatMap((section) => section.items)
const escapeHtml = (value = '') => String(value)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;')

test('every root workspace gets overview, work queue, and record-detail concepts', () => {
  assert.ok(allModules.length >= 19)
  for (const item of allModules) {
    assert.deepEqual(getModuleScreenDefinitions(item).map((screen) => screen.id), ['overview', 'queue', 'detail'])
  }
})

test('module mockups render metadata through the supplied HTML escaper', () => {
  const item = {
    id: 'test-module',
    label: '<unsafe>',
    children: ['<queue item>'],
    objects: ['person'],
    experience: { intent: '<intent>', interactionModel: '<model>', surface: 'Case workspace' },
  }
  const html = renderModuleScreenMockups({ section: {}, item, user: { roles: ['staff'], persona: 'Staff' }, escapeHtml })
  assert.match(html, /&lt;unsafe&gt;/)
  assert.match(html, /&lt;queue item&gt;/)
  assert.doesNotMatch(html, /<unsafe>|<queue item>/)
})
