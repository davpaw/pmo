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
  TOKEN_NAMESPACES, GLOBAL_THEME_IDS, GLOBAL_THEME_STORAGE_KEY,
  readGlobalTheme, auditThemeTokens, sharedPersonalizationModule,
} from './index.js'

const TOKENS_CSS = fileURLToPath(new URL('./tokens.css', import.meta.url))
const stripComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '')
const css = stripComments(readFileSync(TOKENS_CSS, 'utf8'))

const themeBlocks = () => {
  const blocks = {}
  for (const match of css.matchAll(/\[data-theme='([a-z-]+)'\][^{]*\{([^}]*)\}/g)) {
    const declared = [...match[2].matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1])
    // The root portal mapping adds one non-colour shell override per theme
    // (--portal-*); it is not a theme definition and must stay colour-free.
    if (declared.length && declared.every((t) => t.startsWith('--portal-'))) continue
    blocks[match[1]] = declared
  }
  return blocks
}

test('the shared token implementation matches the declared contract', () => {
  const blocks = themeBlocks()
  assert.deepEqual(Object.keys(blocks).sort(), ['access', 'daylight', 'midnight'], 'expected the three shipped themes')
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

test('global theme preference accepts only complete cross-surface themes', () => {
  assert.ok(GLOBAL_THEME_IDS.includes('access'))
  assert.equal(readGlobalTheme({ getItem: (key) => key === GLOBAL_THEME_STORAGE_KEY ? 'access' : '' }), 'access')
  assert.equal(readGlobalTheme({ getItem: () => 'custom' }), '')
})


test('every surface stylesheet resolves against the shared token contract', () => {
  // A surface may only reference tokens the contract declares (plus its own
  // documented locals). campus-life used --line, which nothing declared, so
  // those borders silently rendered as nothing.
  const declared = new Set([
    ...THEME_TOKENS,
    ...Object.values(SCALE_TOKENS).flat(),
    '--border-width', '--accent-bar', '--shell-max', '--tap-min',
    '--photo-image', '--photo-position', '--radius-pill',
  ])
  const LOCALS = new Set([
    '--widget-edge-color', '--widget-color', '--channel-accent',
    '--sw-bg', '--sw-surface', '--sw-accent',
  ])

  const SHEETS = [
    ['student-portal', 'style.css'], ['student-portal', 'responsive.css'],
    ['campus-life', 'style.css'], ['file-ingestion-manager', 'style.css'],
  ]
  const offenders = []
  for (const [pkg, file] of SHEETS) {
    const path = fileURLToPath(new URL(`../../${pkg}/src/${file}`, import.meta.url))
    const sheet = stripComments(readFileSync(path, 'utf8'))
    const localDecls = new Set([...sheet.matchAll(/^\s*(--[a-z0-9-]+)\s*:/gm)].map((m) => m[1]))
    for (const used of new Set([...sheet.matchAll(/var\(\s*(--[a-z0-9-]+)/g)].map((m) => m[1]))) {
      if (declared.has(used) || LOCALS.has(used) || localDecls.has(used)) continue
      offenders.push(`${pkg}/src/${file}: var(${used}) is not in the contract`)
    }
  }
  assert.deepEqual(offenders, [], offenders.join('\n'))
})

test('student-facing surfaces contain no literal colours', () => {
  // Every colour flows through a token, so a theme switch reaches everything.
  const LITERAL = /rgba?\([^)]*\)|#[0-9a-fA-F]{3,8}\b/g
  const offenders = []
  for (const [pkg, file] of [
    ['student-portal', 'style.css'], ['student-portal', 'responsive.css'],
    ['campus-life', 'style.css'], ['file-ingestion-manager', 'style.css'],
  ]) {
    const path = fileURLToPath(new URL(`../../${pkg}/src/${file}`, import.meta.url))
    const sheet = stripComments(readFileSync(path, 'utf8'))
    // the print block intentionally pins black/white, and the swatch preview
    // paints the registry's own colours through inline properties
    const found = (sheet.match(LITERAL) || []).filter((v) => v !== 'rgb(0 0 0 / 0.12)')
    const inPrint = (sheet.match(/@media print\s*\{[^}]*\}/g) || []).join('')
    const printLiterals = new Set(inPrint.match(LITERAL) || [])
    const real = found.filter((v) => !printLiterals.has(v))
    if (real.length) offenders.push(`${pkg}/src/${file}: ${[...new Set(real)].join(', ')}`)
  }
  assert.deepEqual(offenders, [], offenders.join('\n'))
})

test('the opening portal stylesheet does not accumulate more literal colours', () => {
  // src/style.css has not been migrated yet — that is Phase 3 of the demo plan
  // and it is the largest of the four. This is a ratchet: the count may fall,
  // never rise, so new work uses tokens even before the migration lands.
  const BASELINE = 240
  const path = fileURLToPath(new URL('../../../src/style.css', import.meta.url))
  const sheet = stripComments(readFileSync(path, 'utf8'))
  const count = (sheet.match(/rgba?\([^)]*\)|#[0-9a-fA-F]{3,8}\b/g) || []).length
  assert.ok(count <= BASELINE,
    `src/style.css now has ${count} literal colours, baseline is ${BASELINE} — use tokens instead`)
})

test('theme options start with the default and cover every global theme', async () => {
  const { THEME_IDS, THEME_OPTIONS, DEFAULT_THEME_ID, GLOBAL_THEME_IDS: globals } = await import('./index.js')
  assert.equal(THEME_IDS[0], DEFAULT_THEME_ID)
  assert.deepEqual(THEME_IDS.slice(1), [...globals])
  assert.deepEqual(THEME_OPTIONS.map((option) => option.id), [...THEME_IDS])
  for (const option of THEME_OPTIONS) assert.ok(option.label && option.label !== option.id, option.id)
})

test('storeGlobalTheme writes global themes, clears the default and refuses unknown ids', async () => {
  const { storeGlobalTheme, GLOBAL_THEME_STORAGE_KEY: key } = await import('./index.js')
  const values = new Map()
  const storage = { setItem: (k, v) => values.set(k, v), removeItem: (k) => values.delete(k), getItem: (k) => values.get(k) ?? null }
  assert.equal(storeGlobalTheme('midnight', storage), true)
  assert.equal(values.get(key), 'midnight')
  assert.equal(storeGlobalTheme('daylight', storage), true)
  assert.equal(values.has(key), false)
  assert.equal(storeGlobalTheme('neon', storage), false)
  const blocked = { setItem: () => { throw new Error('blocked') }, removeItem: () => { throw new Error('blocked') } }
  assert.equal(storeGlobalTheme('midnight', blocked), true)
})

test('the root portal mapping adds only non-theme tokens and never a literal hex in a theme override', () => {
  const overrides = [...css.matchAll(/\[data-theme='([a-z-]+)'\][^{]*\{([^}]*)\}/g)]
    .filter((m) => [...m[2].matchAll(/(--[a-z0-9-]+)\s*:/g)].every((t) => t[1].startsWith('--portal-')))
  // No theme carries a shell override any more; if one is added it must stay colour-free.
  for (const [, theme, body] of overrides) assert.doesNotMatch(body, /#[0-9a-f]{3,8}\b/i, `${theme} override`)
})

test('only three themes remain, and a stored removed theme resolves to Daylight', async () => {
  const { readFileSync } = await import('node:fs')
  const { THEME_IDS, readGlobalTheme, readPreferences } = await import('./index.js')
  assert.deepEqual([...THEME_IDS], ['daylight', 'midnight', 'access'])
  const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8')
  const blocks = [...css.matchAll(/^:root\[data-theme='([a-z]+)'\]/gm)].map((match) => match[1])
  assert.deepEqual([...new Set(blocks)].sort(), ['access', 'daylight', 'midnight'], 'tokens.css defines exactly the three themes')
  for (const removed of ['graphite', 'spirit', 'paper', 'busmap', 'forest', 'sunset']) {
    const storage = { getItem: (key) => (key === GLOBAL_THEME_STORAGE_KEY ? removed : null), setItem() {}, removeItem() {} }
    assert.equal(readGlobalTheme(storage), '', `${removed} is not a global theme`)
    assert.equal(readPreferences({ storage, browser: {}, institution: {} }).theme, 'daylight', `a stored ${removed} falls back to Daylight`)
    assert.equal(readPreferences({ storage: { getItem: () => null, setItem() {}, removeItem() {} }, browser: {}, institution: { theme: removed } }).theme, 'daylight', `an institution default of ${removed} falls back to Daylight`)
    assert.equal(css.includes(`data-theme='${removed}'`) || css.includes(`--preview-${removed}-`), false, `${removed} has no tokens left`)
  }
})
