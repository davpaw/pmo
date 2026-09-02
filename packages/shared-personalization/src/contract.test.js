/**
 * Holds the implementations to the declared contract.
 *
 * The point of these tests is that this package used to describe a token
 * vocabulary no surface implemented, while student-portal's branding config
 * named it as its shared source. A contract nobody checks is documentation
 * that rots; these make divergence a failure.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  THEME_TOKENS, SCALE_TOKENS, ACCESSIBILITY_DEFAULTS,
  TOKEN_NAMESPACES, auditThemeTokens, sharedPersonalizationModule,
} from './index.js'

const TOKENS_CSS = fileURLToPath(new URL('../../student-portal/src/tokens.css', import.meta.url))
const css = readFileSync(TOKENS_CSS, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

const themeBlocks = () => {
  const blocks = {}
  for (const match of css.matchAll(/\[data-theme='([a-z-]+)'\][^{]*\{([^}]*)\}/g)) {
    blocks[match[1]] = [...match[2].matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1])
  }
  return blocks
}

test('student-portal implements exactly the declared theme-token contract', () => {
  const blocks = themeBlocks()
  assert.ok(Object.keys(blocks).length >= 5, 'expected the five shipped themes')
  for (const [theme, declared] of Object.entries(blocks)) {
    const { missing, extra } = auditThemeTokens(declared)
    assert.deepEqual(missing, [], `theme "${theme}" is missing: ${missing.join(', ')}`)
    assert.deepEqual(extra, [], `theme "${theme}" declares tokens absent from the contract: ${extra.join(', ')}`)
  }
})

test('every theme defines the same token set as every other', () => {
  const blocks = themeBlocks()
  const [first, ...rest] = Object.entries(blocks)
  for (const [theme, tokens] of rest) {
    assert.deepEqual(
      [...tokens].sort(), [...first[1]].sort(),
      `theme "${theme}" and "${first[0]}" define different tokens; a theme switch would leave a value unset`
    )
  }
})

test('the declared scales match the implemented scales', () => {
  const scaleRegion = css.slice(0, css.indexOf("[data-theme='daylight']"))
  const declaredInCss = new Set([...scaleRegion.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]))
  for (const [group, tokens] of Object.entries(SCALE_TOKENS)) {
    for (const token of tokens) {
      assert.ok(declaredInCss.has(token), `${group} scale declares ${token}, which tokens.css does not define`)
    }
  }
})

test('the size and text namespaces stay separate', () => {
  // --size-* is type size, --text-* is ink colour. They shared a prefix once.
  const sizeTokens = SCALE_TOKENS.size
  assert.ok(sizeTokens.every((t) => t.startsWith('--size-')), 'type sizes must use the --size- prefix')
  const inkTokens = THEME_TOKENS.filter((t) => t.startsWith('--text-'))
  assert.deepEqual(inkTokens, ['--text-muted', '--text-subtle'])
  assert.ok(!THEME_TOKENS.some((t) => t.startsWith('--size-')), 'a size is not a theme colour')
  assert.ok(Object.keys(TOKEN_NAMESPACES).includes('--size-'))
})

test('every theme clears the declared contrast floor', () => {
  const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
  const rgb = (hex) => {
    const v = hex.replace('#', '')
    const full = v.length === 3 ? v.split('').map((c) => c + c).join('') : v
    return (full.match(/../g) || []).map((p) => parseInt(p, 16))
  }
  const lum = (hex) => { const [r, g, b] = rgb(hex); return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b) }
  const ratio = (a, b) => {
    const [x, y] = [lum(a), lum(b)]
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
  }

  const valuesOf = (theme) => {
    const match = css.match(new RegExp(`\\[data-theme='${theme}'\\][^{]*\\{([^}]*)\\}`))
    return Object.fromEntries([...match[1].matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)]
      .map((m) => [m[1], m[2].trim()]))
  }

  const PAIRS = [
    ['--text', '--surface-1'], ['--text-muted', '--surface-1'],
    ['--text', '--surface-2'], ['--text-muted', '--surface-2'],
    ['--text', '--surface-3'], ['--text', '--bg'], ['--text-muted', '--bg'],
    ['--accent', '--surface-1'], ['--on-accent', '--accent'],
    ['--accent-contrast', '--accent-soft'],
    ['--ok-text', '--ok-soft'], ['--warn-text', '--warn-soft'],
    ['--danger-text', '--danger-soft'], ['--info-text', '--info-soft'],
    ['--on-ok', '--ok'], ['--on-warn', '--warn'],
    ['--on-danger', '--danger'], ['--on-info', '--info'],
  ]

  const failures = []
  for (const theme of Object.keys(themeBlocks())) {
    const tokens = valuesOf(theme)
    for (const [fg, bg] of PAIRS) {
      if (!/^#[0-9a-f]{3,8}$/i.test(tokens[fg] || '') || !/^#[0-9a-f]{3,8}$/i.test(tokens[bg] || '')) continue
      const r = ratio(tokens[fg], tokens[bg])
      if (r < ACCESSIBILITY_DEFAULTS.minContrastRatio) {
        failures.push(`${theme}: ${fg} on ${bg} is ${r.toFixed(2)}:1 (floor ${ACCESSIBILITY_DEFAULTS.minContrastRatio})`)
      }
    }
    // a card must read as raised off the page ground
    const sep = ratio(tokens['--surface-1'], tokens['--bg'])
    if (sep < ACCESSIBILITY_DEFAULTS.minSurfaceSeparation) {
      failures.push(`${theme}: surface-1 vs bg is ${sep.toFixed(2)} (floor ${ACCESSIBILITY_DEFAULTS.minSurfaceSeparation})`)
    }
  }
  assert.deepEqual(failures, [], failures.join('\n'))
})

test('the touch-target floor is honoured by the shared token', () => {
  assert.match(css, new RegExp(`--tap-min:\\s*${ACCESSIBILITY_DEFAULTS.minTouchTarget}px`))
})

test('the manifest exposes the contract it documents', () => {
  assert.equal(sharedPersonalizationModule.themeTokens, THEME_TOKENS)
  assert.equal(sharedPersonalizationModule.accessibilityDefaults, ACCESSIBILITY_DEFAULTS)
  assert.ok(sharedPersonalizationModule.policies.length >= 4)
})
