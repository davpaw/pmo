import test from 'node:test'
import assert from 'node:assert/strict'

// Import the actual lifecycle model from workspace
import { STUDENT_LIFECYCLE_STATE_MODEL } from '../../../src/contracts/student-lifecycle.js'

// Import the portal lifecycle function
import { buildPortalLifecycleStatus } from './lifecycle-status.js'
import { buildDormSelectionModel } from './dorm-selection.js'

// Create a mock for the STUDENT_LIFECYCLE_STATE_MODEL that the module needs
// We'll need to check how the module actually uses this

// First, let's test with the actual module structure by examining what it exports
test('buildPortalLifecycleStatus handles empty student object', () => {
  // This test verifies the function can handle minimal input
  const student = {}
  
  const result = buildPortalLifecycleStatus(student)
  
  // Verify the result has the expected structure
  assert.ok(result.hasOwnProperty('workflowType'))
  assert.ok(result.hasOwnProperty('lifecycle'))
  assert.ok(result.hasOwnProperty('stageMeta'))
  assert.ok(result.hasOwnProperty('actionCards'))
  assert.ok(Array.isArray(result.actionCards))
})

test('lifecycle-status module exports buildPortalLifecycleStatus function', () => {
  assert.equal(typeof buildPortalLifecycleStatus, 'function')
})

// Test the application-status module separately
import { buildStudentApplicationStatus, studentPortalApplicationStatus } from './application-status.js'

test('buildStudentApplicationStatus creates proper status object', () => {
  const result = buildStudentApplicationStatus({
    lifecycleStage: 'applicant',
    nextAction: 'Review the admissions checklist',
    missingItems: ['Final transcript', 'Proof of residency'],
    holdCount: 1,
    decision: 'under_review'
  })

  assert.equal(result.title, 'Application status')
  assert.equal(result.lifecycleStage, 'applicant')
  assert.equal(result.nextAction, 'Review the admissions checklist')
  assert.deepEqual(result.missingItems, ['Final transcript', 'Proof of residency'])
  assert.equal(result.holdCount, 1)
  assert.equal(result.decision, 'under_review')
  assert.equal(typeof result.summary, 'string')
  assert.equal(typeof result.readiness, 'object')
})

test('buildStudentApplicationStatus uses default values when not provided', () => {
  const result = buildStudentApplicationStatus({})

  assert.equal(result.lifecycleStage, 'applicant')
  assert.equal(result.nextAction, 'Admissions is reviewing your file and an update will be sent when the next step is ready.')
  assert.deepEqual(result.missingItems, [])
  assert.equal(result.holdCount, 0)
  assert.equal(result.decision, 'under_review')
})

test('studentPortalApplicationStatus is pre-configured instance', () => {
  const status = studentPortalApplicationStatus

  assert.equal(status.title, 'Application status')
  assert.equal(status.lifecycleStage, 'applicant')
  assert.equal(status.nextAction, 'Review the admissions checklist and upload any remaining documents.')
  assert.deepEqual(status.missingItems, ['Final transcript', 'Proof of residency'])
  assert.equal(status.holdCount, 1)
  assert.equal(status.decision, 'under_review')
})

// Test constants that should be available
import {
  STUDENT_MODULE_WIDGET_IDS,
  WIDGET_REGISTRY,
  DEFAULT_WIDGETS,
  THEME_REGISTRY,
  DEFAULT_THEME_ID,
  PHASE_LABELS
} from './constants.js'

test('constants are properly exported', () => {
  assert.ok(Array.isArray(WIDGET_REGISTRY))
  assert.ok(WIDGET_REGISTRY.length > 0)
  assert.ok(WIDGET_REGISTRY.some(w => w.id === 'classes'))
  
  assert.ok(Array.isArray(DEFAULT_WIDGETS))
  assert.ok(DEFAULT_WIDGETS.includes('classes'))
  
  assert.ok(Array.isArray(THEME_REGISTRY))
  assert.ok(THEME_REGISTRY.some(t => t.id === DEFAULT_THEME_ID))
  
  assert.ok(STUDENT_MODULE_WIDGET_IDS instanceof Set)
  assert.ok(STUDENT_MODULE_WIDGET_IDS.has('admissions'))
  
  assert.equal(PHASE_LABELS.add_drop, 'Start of semester')
})

// Test utility functions
import {
  toDisplayLabelFromId,
  hashCode,
  escapeHtml,
  formatCurrency,
  toMonthDayNumber,
  normalizeDomain
} from './utils.js'

test('toDisplayLabelFromId converts kebab-case to title case', () => {
  assert.equal(toDisplayLabelFromId('student-id'), 'Student Id')
  assert.equal(toDisplayLabelFromId('financial-aid'), 'Financial Aid')
  assert.equal(toDisplayLabelFromId('academic-records'), 'Academic Records')
  assert.equal(toDisplayLabelFromId(''), '')
})

test('hashCode generates consistent values', () => {
  const hash1 = hashCode('test')
  const hash2 = hashCode('test')
  assert.equal(hash1, hash2)
  
  const hash3 = hashCode('different')
  assert.notEqual(hash1, hash3)
})

test('escapeHtml prevents XSS attacks', () => {
  assert.equal(escapeHtml('<script>alert("xss")</script>'), '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;')
  assert.equal(escapeHtml('normal text'), 'normal text')
  assert.equal(escapeHtml('a & b'), 'a &amp; b')
  assert.equal(escapeHtml('"quoted"'), '&quot;quoted&quot;')
})

test('formatCurrency formats numbers as USD', () => {
  assert.equal(formatCurrency(100), '$100.00')
  assert.equal(formatCurrency(1234.56), '$1,234.56')
  assert.equal(formatCurrency(0), '$0.00')
  assert.equal(formatCurrency(-50), '-$50.00')
  assert.equal(formatCurrency('invalid'), '$0.00')
  assert.equal(formatCurrency(null), '$0.00')
  assert.equal(formatCurrency(undefined), '$0.00')
})

test('toMonthDayNumber converts date to MMDD format', () => {
  const date1 = new Date(2023, 0, 15) // January 15
  assert.equal(toMonthDayNumber(date1), 115) // 01 (month) + 15 (day) = 115
  
  const date2 = new Date(2023, 11, 25) // December 25
  assert.equal(toMonthDayNumber(date2), 1225) // 12 (month) + 25 (day) = 1225
})

test('normalizeDomain handles various domain formats', () => {
  assert.equal(normalizeDomain('example.com'), 'example.com')
  assert.equal(normalizeDomain('https://example.com'), 'example.com')
  assert.equal(normalizeDomain('http://www.example.com'), 'example.com')
  assert.equal(normalizeDomain('EXAMPLE.COM'), 'example.com')
  assert.equal(normalizeDomain(''), '')
  assert.equal(normalizeDomain('   '), '')
  assert.equal(normalizeDomain('not-a-domain'), '')
})

test('buildDormSelectionModel returns campus-first residence options with rank order', () => {
  const model = buildDormSelectionModel({
    student: { id: 's-100', name: 'Ava Chen' },
    selectedDormId: 'north-hall',
    preferredRanks: ['north-hall', 'oak-terrace'],
  })

  assert.ok(Array.isArray(model.options))
  assert.ok(model.options.length >= 3)
  assert.ok(model.options.some((option) => option.id === 'north-hall'))
  assert.equal(model.campusSummary.location, 'Oakland Campus')
  assert.ok(model.rankChoice.includes('north-hall'))
  assert.ok(model.rankChoice.includes('oak-terrace'))
  assert.ok(model.mapLabel.includes('Campus'))
})

console.log('✅ All Student Portal tests completed')


// Every theme must be complete: a registry entry the picker can render, and a
// matching token block in tokens.css. This is what used to break — `midnight`
// had 98 CSS selectors and no registry entry, so it could never be selected,
// while portal-branding.json named it as the default.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import portalBranding from './portal-branding.json' with { type: 'json' }

const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '')
// tokens.css moved to @highered/shared-personalization, which owns the token
// contract; these tests still assert the registry agrees with it.
const tokensCss = stripComments(readFileSync(
  fileURLToPath(new URL('../../shared-personalization/src/tokens.css', import.meta.url)), 'utf8'))

test('every registered theme has a token block in the shared tokens', () => {
  for (const theme of THEME_REGISTRY) {
    assert.ok(
      tokensCss.includes(`[data-theme='${theme.id}']`),
      `theme "${theme.id}" is in the registry but has no :root[data-theme='${theme.id}'] block`
    )
  }
})

test('every theme block in the shared tokens is a registered theme', () => {
  const declared = [...tokensCss.matchAll(/\[data-theme='([a-z-]+)'\]/g)].map((m) => m[1])
  for (const id of new Set(declared)) {
    assert.ok(
      THEME_REGISTRY.some((theme) => theme.id === id),
      `tokens.css styles theme "${id}" but no registry entry can select it`
    )
  }
})

test('every theme declares the full token contract', () => {
  const required = [
    '--bg', '--bg-elev', '--surface-1', '--surface-2', '--surface-3',
    '--text', '--text-muted', '--text-subtle', '--border', '--border-strong',
    '--accent', '--accent-hover', '--on-accent', '--accent-soft', '--accent-contrast',
    '--ok', '--ok-soft', '--ok-text', '--warn', '--warn-soft', '--warn-text',
    '--danger', '--danger-soft', '--danger-text', '--info', '--info-soft', '--info-text',
    '--on-ok', '--on-warn', '--on-danger', '--on-info',
    '--channel-1', '--channel-2', '--channel-3', '--channel-4',
    '--channel-5', '--channel-6', '--channel-7',
    '--shadow-1', '--shadow-2', '--shadow-3', '--ring', '--scrim', '--overlay',
  ]
  for (const theme of THEME_REGISTRY) {
    const start = tokensCss.indexOf(`[data-theme='${theme.id}']`)
    const block = tokensCss.slice(start, tokensCss.indexOf('}', start))
    for (const token of required) {
      assert.ok(block.includes(`${token}:`), `theme "${theme.id}" is missing ${token}`)
    }
  }
})

test('theme registry entries are shaped for the swatch picker', () => {
  for (const theme of THEME_REGISTRY) {
    assert.match(theme.id, /^[a-z][a-z-]*$/, 'theme id must be a css-safe slug')
    assert.ok(theme.label, `theme "${theme.id}" needs a label`)
    assert.ok(['light', 'dark'].includes(theme.mode), `theme "${theme.id}" needs mode light|dark`)
    assert.equal(theme.swatch?.length, 3, `theme "${theme.id}" needs a 3-colour swatch`)
    for (const colour of theme.swatch) {
      assert.match(colour, /^#[0-9a-f]{6}$/i, `theme "${theme.id}" swatch must be #rrggbb`)
    }
  }
})

test('the branding default theme resolves to a real theme', () => {
  // portal-branding.json used to name a theme that was not in the registry, so
  // theme resolution silently fell through to the first entry.
  assert.ok(
    THEME_REGISTRY.some((theme) => theme.id === portalBranding.defaultTheme),
    `portal-branding.json defaultTheme "${portalBranding.defaultTheme}" is not a registered theme`
  )
})

test('components never hardcode a colour; every colour is a token', () => {
  const componentCss = readFileSync(fileURLToPath(new URL('./style.css', import.meta.url)), 'utf8')
  const literals = stripComments(componentCss).match(/(rgba?\([^)]*\)|#[0-9a-fA-F]{3,8}\b)/g) || []
  // the theme-picker swatch previews are the one exception: they render the
  // registry's own colours through inline --sw-* properties.
  const allowed = new Set(['rgb(0 0 0 / 0.12)'])
  const offenders = literals.filter((value) => !allowed.has(value))
  assert.deepEqual(offenders, [], `style.css must use tokens, found: ${offenders.join(', ')}`)
})


test('spacing uses the scale, not ad-hoc values', () => {
  // Before normalisation the components used 52 distinct spacing values, 80% of
  // them between 2px and 14px. Everything is now a --space-* token so the
  // rhythm is predictable and a new component cannot invent a 13th step.
  const props = '(?:padding|margin|gap|row-gap|column-gap)'
    + '(?:-(?:top|right|bottom|left|inline|block|inline-start|inline-end|block-start|block-end))?'
  const pattern = new RegExp(`\\b(${props})\\s*:\\s*([^;}]+)`, 'g')
  const offenders = []

  for (const file of ['style.css', 'responsive.css']) {
    const css = stripComments(readFileSync(fileURLToPath(new URL(`./${file}`, import.meta.url)), 'utf8'))
    for (const match of css.matchAll(pattern)) {
      for (const token of match[2].trim().split(/\s+/)) {
        // zero needs no unit, and a negative value is a nudge or a clip trick
        if (/^-/.test(token) || /^0(?:px|rem)?$/.test(token)) continue
        if (/^(?:\d*\.)?\d+(?:rem|px)$/.test(token)) {
          offenders.push(`${file}: ${match[1]}: ${token}`)
        }
      }
    }
  }
  assert.deepEqual(offenders, [], `use a --space-* token, found: ${offenders.join(', ')}`)
})

test('the type, radius and space scales are the only ones', () => {
  const tokens = tokensCss
  const scaleOf = (prefix) => [...tokens.matchAll(new RegExp(`(--${prefix}-[a-z0-9-]+)\\s*:`, 'g'))]
    .map((m) => m[1])
  const unique = (list) => [...new Set(list)]
  assert.equal(unique(scaleOf('size')).length, 8, 'type size scale changed')
  // --text-* must stay colour-only, so the two never blur again
  // --text-soft is the root app's colour token (step 7.10.5 moved it into the shared file); still colour-only
  assert.deepEqual(unique(scaleOf('text')).sort(), ['--text-muted', '--text-soft', '--text-subtle'])
  assert.equal(unique(scaleOf('radius')).length, 4, 'radius scale must stay at sm/md/lg/pill')
  assert.equal(unique(scaleOf('space')).length, 11, 'space scale changed')
  assert.equal(unique(scaleOf('shadow')).length, 3, 'elevation must stay at three steps')
})


test('no module redefines what constants.js or utils.js already export', () => {
  // main.js used to carry its own copies of the registries and 10 pure helpers.
  // Two of those copies had already drifted: utils.js still had the old
  // hardcoded widget hexes, and main.js had the weaker normalizeDomain. This
  // test is the reason that cannot happen again.
  const read = (f) => readFileSync(fileURLToPath(new URL(`./${f}`, import.meta.url)), 'utf8')
  const exportsOf = (src) => new Set(
    [...src.matchAll(/^export const ([a-zA-Z_$][\w$]*)\s*=/gm)].map((m) => m[1])
  )
  const localsOf = (src) => new Set(
    [...src.matchAll(/^const ([a-zA-Z_$][\w$]*)\s*=/gm)].map((m) => m[1])
  )

  const shared = new Set([...exportsOf(read('constants.js')), ...exportsOf(read('utils.js'))])
  const collisions = [...localsOf(read('main.js'))].filter((name) => shared.has(name))
  assert.deepEqual(
    collisions, [],
    `main.js redeclares shared exports instead of importing them: ${collisions.join(', ')}`
  )
})

test('every source module is reachable from the entry point or a test', () => {
  // main.modular.js, state.js and branding.js formed a closed cycle that only
  // imported each other — 933 lines duplicating main.js that nothing could run.
  const dir = fileURLToPath(new URL('.', import.meta.url))
  const files = readdirSync(dir).filter((f) => f.endsWith('.js'))
  const graph = new Map(
    files.map((f) => [
      f,
      [...readFileSync(join(dir, f), 'utf8').matchAll(/from\s+['"]\.\/([\w.-]+\.js)['"]/g)].map((m) => m[1]),
    ])
  )
  const roots = files.filter((f) => f === 'main.js' || f.endsWith('.test.js'))
  const seen = new Set(roots)
  const queue = [...roots]
  while (queue.length) {
    for (const dep of graph.get(queue.pop()) || []) {
      if (!seen.has(dep)) { seen.add(dep); queue.push(dep) }
    }
  }
  const orphans = files.filter((f) => !seen.has(f))
  assert.deepEqual(orphans, [], `unreachable module(s): ${orphans.join(', ')}`)
})
