/**
 * Smoke tests — every demo surface, loaded for real in a browser.
 *
 * These guard the defects that only appear when the page actually runs:
 *   - the app not rendering at all
 *   - a stylesheet that is never loaded (campus-life shipped unstyled for its
 *     entire history because main.js never imported style.css)
 *   - a stored payload executing (campus-life and file-ingestion-manager each
 *     had five exploitable fields)
 *   - horizontal overflow on a phone viewport
 *   - uncaught errors during render
 *
 * Serial, because each surface starts its own preview server on a pinned port.
 */

import test from 'node:test'
import assert from 'node:assert/strict'

import { SURFACES, findChrome, buildSurface, probeSurface, sweepRoutes, walkNarrativeB } from './smoke/runner.js'

const chrome = findChrome()
const skip = chrome ? false : 'no Chrome found (set CHROME_PATH to enable smoke tests)'

test('smoke: all surfaces build', { skip, timeout: 180000 }, () => {
  // Several surfaces are entries of the same build (the root app ships the home
  // landing, the marketing pages and the demo). Build each distinct target once.
  const built = new Set()
  for (const surface of SURFACES) {
    const key = surface.workspace || 'root'
    if (built.has(key)) continue
    built.add(key)
    buildSurface(surface)
  }
})

for (const surface of SURFACES) {
  for (const route of surface.routes) {
   const label = route ? `${surface.name} #${route}` : surface.name
   test(`smoke: ${label} renders and is safe`, { skip, timeout: 120000, concurrency: 1 }, async () => {
    const found = await probeSurface(surface, { width: 1280, route })

    assert.ok(!found.probeError, `probe error: ${found.probeError}`)

    // renders something substantial, measured against a recorded baseline. A
    // loose floor is worthless: a botched template conversion once halved the
    // root app's node count while still clearing 30.
    const floor = surface.minNodes?.[route] ?? 30
    assert.ok(found.rendered >= floor,
      `${label} rendered ${found.rendered} nodes, floor is ${floor} — the render is broken`)
    assert.ok(found.title, `${surface.name} has no document title`)

    // a stylesheet is loaded AND parsed. campus-life shipped with zero
    // stylesheets for its entire history, which is what this catches. Body
    // background is not a usable signal — student-portal paints html and
    // leaves body transparent on purpose.
    assert.ok(found.stylesheetsApplied > 0,
      `${surface.name} loaded no stylesheet — check that main.js imports its CSS`)
    // The floor catches the real failure — no stylesheet, or an empty one.
    // Thin-but-present styling (file-ingestion-manager has 32 rules) is a
    // design gap, not a smoke failure.
    assert.ok(found.cssRuleCount >= 10,
      `${surface.name} parsed only ${found.cssRuleCount} CSS rules — its stylesheet is missing or empty`)
    assert.ok(!/^(serif|Times)/i.test(found.bodyFontFamily),
      `${surface.name} body font is the browser default (${found.bodyFontFamily}) — CSS is not applying`)

    // no stored payload executed, and the payload is visible as text instead
    assert.deepEqual(found.xssHits, [],
      `${surface.name} executed injected markup from stored state: ${found.xssHits.join(', ')}`)
    assert.equal(found.injectedImages, 0,
      `${surface.name} materialised ${found.injectedImages} injected <img> from stored state`)

    // markup must not leak into the page as visible text. These are the two
    // signature failures of template-escaping work: an array of markup markers
    // that is still .join('')-ed, and a markup template that was never tagged.
    assert.equal(found.objectObjectLeaks, 0,
      `${label} renders ${found.objectObjectLeaks} "[object Object]" — an array of markup was stringified`)
    assert.equal(found.escapedTagLeaks, 0,
      `${label} shows ${found.escapedTagLeaks} HTML tags as visible text — markup was escaped that should not have been`)

    // render completed without throwing
    assert.deepEqual(found.pageErrors, [],
      `${surface.name} raised uncaught errors: ${found.pageErrors.join(' | ')}`)
    assert.deepEqual(found.consoleErrors, [],
      `${label} logged console errors: ${found.consoleErrors.join(' | ')}`)
   })
  }
}

// Known phone-width overflow, recorded when this check was extended to every
// surface (step 2.3.3). Both packages are outside that step's scope, so the
// defects are pinned instead of fixed: the count may fall but never rise, and
// the entry must be deleted once the surface fits.
const PHONE_OVERFLOW_BASELINE = {
  // +1 each: the single main landmark wrapper (8.31.2, 8.8.2) sits inside the same overflowing grid.
  'campus-life': 6,
  'file-ingestion-manager': 217,
}

for (const surface of SURFACES) {
  test(`smoke: ${surface.name} fits a phone viewport`, { skip, timeout: 120000, concurrency: 1 }, async () => {
    const found = await probeSurface(surface, { width: 390 })
    assert.ok(!found.probeError, `probe error: ${found.probeError}`)

    const allowed = PHONE_OVERFLOW_BASELINE[surface.name] ?? 0
    assert.ok(found.overflowing <= allowed,
      `${found.overflowing} element(s) exceed a 390px viewport (allowed ${allowed}): ${(found.overflowingWhere || []).join('; ')}`)
    if (allowed > 0 && found.overflowing === 0) {
      assert.fail(`${surface.name} now fits a phone viewport — remove it from PHONE_OVERFLOW_BASELINE`)
    }
    if (allowed === 0) {
      assert.ok(found.scrollWidth <= found.viewport + 1,
        `document scrolls horizontally: ${found.scrollWidth} > ${found.viewport}`)
    }
    assert.deepEqual(found.xssHits, [],
      `${surface.name} executed injected markup at phone width: ${found.xssHits.join(', ')}`)
  })
}


test('smoke: every route the opening portal advertises renders', { skip, timeout: 240000 }, async () => {
  // The app has 78 routes. Two of them rendered nothing — one threw a
  // ReferenceError from a .map callback missing its index parameter, the other
  // a TypeError reading a property that was never on the object — and no test
  // noticed, because none of them loaded a route.
  const surface = SURFACES.find((s) => s.name === 'opening-portal')
  const { checked, dead } = await sweepRoutes(surface)

  assert.ok(checked >= 70, `sweep only checked ${checked} routes; route discovery may be broken`)
  assert.deepEqual(dead, [],
    'routes rendering nothing:\n' + dead.map((d) => `  ${d.route} (${d.nodes} nodes) ${d.err}`).join('\n'))
})


test('narrative B hands off across surfaces', { skip, timeout: 240000 }, async () => {
  // The demo's central claim: an action on one surface is visible on another.
  // This can only pass because every surface is served from one origin —
  // localStorage and BroadcastChannel are origin-scoped, and a port is part of
  // an origin, so the previous per-port setup shared nothing at all.
  const { beats, unapprovedLeaked, probeError } = await walkNarrativeB()
  assert.ok(!probeError, `probe error: ${probeError}`)

  const at = (name) => beats.find((beat) => beat.beat === name)
  assert.ok(beats.length >= 7, `only ${beats.length} beats recorded`)

  // beat 1 — the portal reflects a stage advanced through the shared store
  assert.equal(at('accept').portalStage, 'enrolled',
    'accepting the offer should move the portal to enrolled')

  // beat 2 — clearing a hold must not move the stage
  assert.equal(at('aid').portalStage, 'enrolled')

  // beat 4 — the portal reaches registered AND the shell's roster gains
  // the student, which is the hand-off in both directions
  assert.equal(at('submit').portalStage, 'registered')
  assert.equal(at('submit').shellRosterHasStudent, true,
    'submitting registration should enrol the student into the course roster')

  // beat 5 — an active student has nothing outstanding, so the portal is quiet
  assert.equal(at('term').portalStage, 'quiet')
  assert.equal(at('term').shellRosterHasStudent, true, 'the roster must persist')

  // the shell shows a growing trace, so the audience can see the hand-off
  assert.ok(at('submit').shellTraceEvents >= 2,
    `expected the shell to show the trace, saw ${at('submit').shellTraceEvents} events`)

  // beat 7 — approval is the publish boundary
  assert.equal(unapprovedLeaked, false,
    'an unapproved campus message must never reach a student surface')

  // the portal keeps rendering throughout
  for (const beat of beats) {
    assert.ok(beat.portalNodes > 50, `portal rendered only ${beat.portalNodes} nodes at "${beat.beat}"`)
  }
})
