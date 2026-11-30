import test from 'node:test'
import assert from 'node:assert/strict'

import { renderLandingHtml, platformShowcaseHtml, humanizeModuleId } from './landing-view.js'
import { MODULE_DESIGNS, DESIGN_FAMILIES } from './contracts/module-designs.js'

test('the #platform showcase renders one card per catalog module', () => {
  const html = platformShowcaseHtml()
  const cardIds = [...html.matchAll(/data-module="([^"]+)"/g)].map((match) => match[1])

  assert.equal(
    cardIds.length,
    MODULE_DESIGNS.length,
    `expected one card per design-metadata module (${MODULE_DESIGNS.length}), got ${cardIds.length}`,
  )

  // every module in the metadata is present exactly once — the list is derived,
  // not hand-edited, so adding a module adds a card automatically.
  for (const card of MODULE_DESIGNS) {
    assert.equal(
      cardIds.filter((id) => id === card.moduleId).length,
      1,
      `module ${card.moduleId} should appear exactly once in the showcase`,
    )
  }
  assert.deepEqual([...new Set(cardIds)].sort(), cardIds.slice().sort(), 'no duplicate cards')
})

test('the showcase is grouped under every design family', () => {
  const html = platformShowcaseHtml()
  for (const family of DESIGN_FAMILIES) {
    if (!MODULE_DESIGNS.some((card) => card.family === family.id)) continue
    assert.ok(
      html.includes(`data-family="${family.id}"`),
      `family ${family.id} should have a group`,
    )
  }
})

test('the landing page exposes no control that launches or links a live runtime', () => {
  const html = renderLandingHtml()

  // no interactive runtime controls
  assert.doesNotMatch(html, /<button\b/i, 'the static page has no buttons')
  assert.doesNotMatch(html, /\son\w+=/i, 'no inline event handlers')
  assert.doesNotMatch(html, /<script\b/i, 'no inline scripts')

  // navigation is in-page anchors or links to other static marketing pages;
  // nothing points at a module runtime or the interactive demo
  const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((match) => match[1])
  assert.ok(hrefs.length > 0, 'the page has navigation links')
  for (const href of hrefs) {
    assert.ok(
      href.startsWith('#') || href.startsWith('/'),
      `href ${href} must be an in-page anchor or a static marketing page`,
    )
    assert.doesNotMatch(href, /^\/demo\b/, `href ${href} must not link into the interactive demo`)
    assert.doesNotMatch(href, /^https?:/i, `href ${href} must not link off-site to a runtime`)
  }
  assert.doesNotMatch(html, /\/demo\b/, 'does not link into the interactive demo runtime')
})

test('the landing page presents every key concept section', () => {
  const html = renderLandingHtml()
  for (const id of ['platform', 'approach', 'outcomes', 'ai', 'design', 'sustainability', 'community', 'breadth', 'innovation', 'different']) {
    assert.ok(html.includes(`id="${id}"`), `concept/section "${id}" should be present`)
  }
})

test('rendered values are HTML-escaped', () => {
  const html = renderLandingHtml()
  // the design headlines use typographic apostrophes and real punctuation; none
  // should ever reach the page as an unescaped angle bracket from the data.
  assert.doesNotMatch(html, /data-module="[^"]*<|headline">[^<]*<script/i)
})

test('module ids are humanized for display', () => {
  assert.equal(humanizeModuleId('schedule-optimizer'), 'Schedule optimizer')
  assert.equal(humanizeModuleId('student-aid'), 'Student aid')
})
