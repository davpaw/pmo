import test from 'node:test'
import assert from 'node:assert/strict'

import { renderPage, MARKETING_PAGE_IDS } from './marketing-view.js'
import { renderLandingHtml, NAV_ITEMS } from './landing-view.js'
import { MODULE_DESIGNS, DESIGN_FAMILIES } from './contracts/module-designs.js'

const PAGE_IDS = ['platform', 'ai', 'policy', 'workflow', 'integration', 'features']

test('the registry exposes exactly the expected dedicated pages', () => {
  assert.deepEqual([...MARKETING_PAGE_IDS].sort(), [...PAGE_IDS].sort())
})

for (const id of PAGE_IDS) {
  test(`the ${id} page renders substantial content inside the shared shell`, () => {
    const html = renderPage(id)
    assert.match(html, /<div class="landing">/, `${id} is wrapped in the shared shell`)
    assert.match(html, /class="topbar"/, `${id} has the shared topbar`)
    assert.match(html, /class="site-footer"/, `${id} has the shared footer`)
    assert.match(html, /<h1 class="hero__title">/, `${id} has a hero headline`)
    assert.ok(html.length > 1500, `${id} should render real marketing content`)
  })

  test(`the ${id} page carries the full cross-page navigation`, () => {
    const html = renderPage(id)
    for (const item of NAV_ITEMS) {
      assert.ok(html.includes(`href="${item.href}"`), `${id} nav should link to ${item.href}`)
    }
    // the current page is marked for assistive tech
    assert.match(html, /aria-current="page"/, `${id} marks the active nav item`)
  })

  test(`the ${id} page launches or links no live runtime`, () => {
    const html = renderPage(id)
    assert.doesNotMatch(html, /<button\b/i, `${id} has no buttons`)
    assert.doesNotMatch(html, /\son\w+=/i, `${id} has no inline event handlers`)
    assert.doesNotMatch(html, /<script\b/i, `${id} has no inline scripts`)

    const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((match) => match[1])
    assert.ok(hrefs.length > 0, `${id} has navigation links`)
    for (const href of hrefs) {
      assert.ok(
        href.startsWith('#') || href.startsWith('/'),
        `${id}: href ${href} must be an anchor or a static marketing page`,
      )
      assert.doesNotMatch(href, /^\/demo\b/, `${id}: href ${href} must not link into the demo`)
      assert.doesNotMatch(href, /^https?:/i, `${id}: href ${href} must not link off-site`)
    }
  })
}

test('an unknown page id falls back to the platform page', () => {
  assert.equal(renderPage('does-not-exist'), renderPage('platform'))
})

test('the features catalog renders every design-metadata module exactly once', () => {
  const html = renderPage('features')
  const ids = [...html.matchAll(/data-module="([^"]+)"/g)].map((match) => match[1])
  assert.equal(ids.length, MODULE_DESIGNS.length, 'one capability per module')
  for (const card of MODULE_DESIGNS) {
    assert.equal(
      ids.filter((moduleId) => moduleId === card.moduleId).length,
      1,
      `module ${card.moduleId} should appear exactly once`,
    )
  }
})

test('the features catalog groups capabilities under every design family', () => {
  const html = renderPage('features')
  for (const family of DESIGN_FAMILIES) {
    if (!MODULE_DESIGNS.some((card) => card.family === family.id)) continue
    assert.ok(html.includes(`data-family="${family.id}"`), `family ${family.id} should have a group`)
  }
})

test('the platform page embeds the data-driven module showcase', () => {
  const html = renderPage('platform')
  const ids = [...html.matchAll(/data-module="([^"]+)"/g)].map((match) => match[1])
  assert.equal(ids.length, MODULE_DESIGNS.length, 'the platform showcase renders every module')
})

test('rendered page values are HTML-escaped', () => {
  for (const id of PAGE_IDS) {
    const html = renderPage(id)
    assert.doesNotMatch(html, /data-module="[^"]*<|<script/i, `${id} must not leak raw markup`)
  }
})

test('the home page links out to every dedicated marketing page', () => {
  const html = renderLandingHtml()
  for (const item of NAV_ITEMS) {
    assert.ok(html.includes(`href="${item.href}"`), `home should link to ${item.href}`)
  }
})

// Internal-only disclosure (3.6.5, 3.5.8): until free-text protection is complete, public pages do not describe browser
// tokens, retrieval tokens or redaction and masking of what people type.
test('public pages do not describe browser tokens or free-text redaction details', () => {
  const text = [renderLandingHtml(), ...PAGE_IDS.map((id) => renderPage(id))].join(' ').replace(/<[^>]+>/g, ' ')
  for (const phrase of [/\bbrowser token/i, /\baccess token/i, /\bquery token/i, /\bVITE_[A-Z_]+/, /\bredact/i, /\bmask(?:s|ed|ing)? (?:identifiers|free text|what)/i]) {
    assert.doesNotMatch(text, phrase)
  }
})
