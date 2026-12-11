/**
 * Cross-package render-safety contract.
 *
 * Every HigherEd web surface builds its DOM with innerHTML. These assertions
 * hold each of them to the auto-escaping template, so a new interpolation is
 * escaped by default instead of relying on the author remembering.
 *
 * Both apps had a proven stored XSS before this landed: campus-life escaped
 * its form inputs but not the rendered message cards, and
 * file-ingestion-manager escaped nothing at all while parsing uploaded files.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const PACKAGES_DIR = fileURLToPath(new URL('../..', import.meta.url))

const WEB_SURFACES = ['campus-life', 'file-ingestion-manager', 'student-portal', 'ui-prototype',
  'ui-workflow', 'ui-kernel', 'ui-requests', 'ui-governance', 'ui-lifecycle', 'ui-suite',
  'ui-student', 'ui-advisor', 'ui-policy', 'ui-registrar', 'ui-auditor',
  'ui-health', 'ui-operations', 'ui-executive', 'ui-applicant', 'ui-admissions', 'ui-aid', 'ui-review', 'pmo', 'feedback']

const REPO = fileURLToPath(new URL('../../..', import.meta.url))

const sourcesOf = (pkg) => {
  const dir = join(PACKAGES_DIR, pkg, 'src')
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((f) => f.endsWith('.js') && !f.endsWith('.test.js'))
    .map((f) => [`${pkg}/src/${f}`, readFileSync(join(dir, f), 'utf8')])
}

const stripComments = (src) =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

test('every innerHTML assignment uses one of the two sanctioned strategies', () => {
  // Two strategies are acceptable: the auto-escaping html`` template (preferred,
  // used by campus-life and file-ingestion-manager), or per-value escapeHtml at
  // every user-data interpolation (student-portal, verified by the next test).
  const PER_VALUE = new Set(['student-portal'])
  const offenders = []
  for (const pkg of WEB_SURFACES) {
    for (const [name, src] of sourcesOf(pkg)) {
      for (const match of stripComments(src).matchAll(/\.innerHTML\s*=\s*([^\n]*)/g)) {
        const rhs = match[1].trim()
        if (rhs.startsWith('toHtml(') || rhs.startsWith("''") || rhs.startsWith('""')) continue
        if (rhs.startsWith('`') && !PER_VALUE.has(pkg)) {
          offenders.push(`${name}: innerHTML = \`…\` — use toHtml(html\`…\`)`)
        }
      }
    }
  }
  assert.deepEqual(offenders, [], offenders.join('\n'))
})

test('the root app assigns innerHTML only from the auto-escaping template', () => {
  // The root surface (src/*.js) lives outside packages/, so WEB_SURFACES cannot
  // list it. The opening-portal shell is html``; the sub-renderers it embeds
  // return strings that escape their own values and enter the shell via raw().
  const dir = join(REPO, 'src')
  const offenders = []
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.js') && !f.endsWith('.test.js'))) {
    const src = stripComments(readFileSync(join(dir, file), 'utf8'))
    for (const match of src.matchAll(/\.(?:innerHTML|outerHTML)\s*\+?=\s*([^\n]*)/g)) {
      const rhs = match[1].trim()
      if (rhs.startsWith('toHtml(') || rhs.startsWith("''") || rhs.startsWith('""')) continue
      offenders.push(`src/${file}: ${match[0].trim().slice(0, 60)} — use toHtml(html\`…\`)`)
    }
    if (/insertAdjacentHTML|document\.write\(/.test(src)) {
      offenders.push(`src/${file}: raw HTML sink other than innerHTML`)
    }
  }
  assert.deepEqual(offenders, [], offenders.join('\n'))

  // The shell render lives in app-render.js since the main.js split (2.3.2).
  const main = readFileSync(join(dir, 'app-render.js'), 'utf8')
  assert.match(main, /import \{[^}]*\bhtml\b[^}]*\btoHtml\b[^}]*\} from '@highered\/shared-ui'/,
    'src/app-render.js should import html and toHtml from @highered/shared-ui')
  assert.match(main, /app\.innerHTML = toHtml\(html`/, 'the portal shell render must be an html`` template')
})

test('student-portal escapes every user-writable field it puts into markup', () => {
  // student-portal renders with per-value escapeHtml rather than html``. That is
  // sound only while it stays exhaustive, so enumerate the fields a user (or a
  // tampered localStorage entry) controls and require each interpolation *into
  // markup* to be escaped. A live probe with payloads in every one of these
  // fields produced zero executions; this keeps it that way.
  const src = readFileSync(join(PACKAGES_DIR, 'student-portal', 'src', 'main.js'), 'utf8')
  const USER_WRITABLE = new RegExp([
    'brand\\.(motto|brandingSourceDomain|brandingLogoUrl|brandingBackgroundUrl)',
    'state\\.(portalAiQuestion|portalAiAnswer|aiAnswer|safetyNotice|brandCarouselDomain)',
    '(draft|ticket)\\.(summary|description|labels|projectKey|issueKey)',
    // the portal header: roster-imported names and administrator-set branding (step 7.10.2)
    'student\\.name',
    'portalBranding\\.\\w+',
    'roleTags',
  ].join('|'))

  /** The template literal that encloses `index`, or null. */
  const enclosingTemplate = (index) => {
    const open = src.lastIndexOf('`', index)
    if (open < 0) return null
    let end = open + 1
    let depth = 0
    while (end < src.length) {
      if (src[end] === '\\') { end += 2; continue }
      if (src.startsWith('${', end)) { depth += 1; end += 2; continue }
      if (src[end] === '}' && depth) { depth -= 1 }
      else if (src[end] === '`' && depth === 0) break
      end += 1
    }
    return end > index ? src.slice(open, end) : null
  }

  const offenders = []
  for (const match of src.matchAll(/\$\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}/g)) {
    const expr = match[1]
    if (!USER_WRITABLE.test(expr)) continue
    if (/escapeHtml\(|encodeURIComponent\(|toHex\(|renderPortalHero\(/.test(expr)) continue
    // a template with no tags builds a plain string (a status message, a query),
    // not markup — those are covered by the escaped-sink test below
    const template = enclosingTemplate(match.index)
    if (!template || !/<[a-zA-Z/]/.test(template)) continue
    const line = src.slice(0, match.index).split('\n').length
    offenders.push(`main.js:${line}  \${${expr.replace(/\s+/g, ' ').slice(0, 80)}}`)
  }
  assert.deepEqual(offenders, [], 'unescaped user-writable field in markup:\n' + offenders.join('\n'))
})

test('student-portal innerHTML sinks are a known, shrinking list', () => {
  // student-portal escapes per value, so every `innerHTML = \`…\`` is a place a
  // missed escapeHtml becomes XSS. Step 7.10.2 fixed the portal header (an
  // unescaped student name, branding and role labels) and froze the remaining
  // sinks. A new sink must use toHtml(html`…`); convert an old one and lower the
  // number. The list can only shrink.
  const KNOWN = { 'main.js': 3 }
  const dir = join(PACKAGES_DIR, 'student-portal', 'src')
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)])
  const found = {}
  for (const file of walk(dir).filter((f) => f.endsWith('.js') && !f.endsWith('.test.js'))) {
    const src = stripComments(readFileSync(file, 'utf8'))
    for (const match of src.matchAll(/\.(?:innerHTML|outerHTML)\s*\+?=\s*([^\n]*)/g)) {
      const rhs = match[1].trim()
      if (rhs.startsWith('toHtml(') || rhs.startsWith("''") || rhs.startsWith('""')) continue
      const name = file.slice(dir.length + 1)
      found[name] = (found[name] || 0) + 1
    }
    assert.ok(!/insertAdjacentHTML|document\.write\(/.test(src), `${file}: raw HTML sink other than innerHTML`)
  }
  assert.deepEqual(found, KNOWN, 'student-portal has a new or removed raw innerHTML sink; use toHtml(html`…`) for new markup')
})

test('the student-portal header module escapes every value it renders', () => {
  const src = stripComments(readFileSync(join(PACKAGES_DIR, 'student-portal', 'src', 'portal-hero.js'), 'utf8'))
  const bare = [...src.matchAll(/\$\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}/g)]
    .map((m) => m[1])
    .filter((expr) => !/^escapeHtml\(/.test(expr) && !/roleTags\.map\(/.test(expr))
  assert.deepEqual(bare, [], `unescaped interpolation in portal-hero.js: ${bare.join(' | ')}`)
})

test('student-portal escapes the AI answer sinks that user text flows into', () => {
  // draft.projectKey and brandCarouselDomain are interpolated unescaped into
  // state.portalAiAnswer / state.aiAnswer. That is only safe because those two
  // fields are escaped wherever they render, so assert exactly that — every
  // markup interpolation of them must be wrapped.
  const src = readFileSync(join(PACKAGES_DIR, 'student-portal', 'src', 'main.js'), 'utf8')
  for (const sink of ['state.portalAiAnswer', 'state.aiAnswer']) {
    // tolerate one level of nested ${…} so a ternary with a fallback template matches
    const inner = '(?:[^{}]|\\{[^{}]*\\})*'
    const pattern = new RegExp('\\$\\{' + inner + sink.replace('.', '\\.') + inner + '\\}', 'g')
    const sites = [...src.matchAll(pattern)]
    assert.ok(sites.length > 0, `expected ${sink} to be rendered somewhere`)
    for (const site of sites) {
      assert.match(site[0], /escapeHtml\(/,
        `${sink} reaches markup unescaped at ${site[0].slice(0, 70)} — user text flows into it`)
    }
  }
})

test('the brand editor validates a stored font before it reaches CSS or a URL', async () => {
  const { isAllowedFont, HEADING_FONTS, BODY_FONTS } =
    await import('@highered/student-portal/constants')
  assert.ok(isAllowedFont(HEADING_FONTS[0], 'heading'))
  assert.ok(isAllowedFont(BODY_FONTS[0], 'body'))
  assert.ok(!isAllowedFont("Evil'; background: url(x)", 'heading'))
  assert.ok(!isAllowedFont(undefined, 'body'))
  // heading and body lists are distinct menus, not one shared list
  assert.ok(!isAllowedFont(HEADING_FONTS[0], 'body'))
})

test('apps converted to html`` leave no untagged nested template in the render', () => {
  // A bare `…` inside an html`` template is a value, which is fine, but a bare
  // template that *produces markup* would render as visible text. Catch the
  // markup-shaped ones.
  const offenders = []
  for (const pkg of ['campus-life', 'file-ingestion-manager']) {
    for (const [name, src] of sourcesOf(pkg)) {
      for (const match of stripComments(src).matchAll(/(?<!html)`\s*<[a-z][^`]*`/g)) {
        const snippet = match[0].replace(/\s+/g, ' ').slice(0, 70)
        offenders.push(`${name}: untagged markup template ${snippet}`)
      }
    }
  }
  assert.deepEqual(offenders, [], offenders.join('\n'))
})

test('the converted apps import the shared primitives rather than re-implementing', () => {
  for (const pkg of ['campus-life', 'file-ingestion-manager']) {
    const main = readFileSync(join(PACKAGES_DIR, pkg, 'src', 'main.js'), 'utf8')
    assert.match(main, /from '@highered\/shared-ui'/,
      `${pkg} should import escaping from @highered/shared-ui`)
    assert.doesNotMatch(main, /^(function|const) escapeHtml/m,
      `${pkg} should not define its own escapeHtml`)
  }
})

test('file ingestion bounds every upload before decompressing or parsing', async () => {
  const { DEFAULT_INGESTION_LIMITS, resolveIngestionLimits } =
    await import('@highered/file-ingestion-manager')
  for (const key of ['maxFileBytes', 'maxArchiveBytes', 'maxArchiveEntries',
                     'maxArchiveEntryBytes', 'maxRows', 'maxTextLength']) {
    assert.ok(DEFAULT_INGESTION_LIMITS[key] > 0, `${key} must be a positive limit`)
  }
  // an archive must be capped lower than a plain file, because it expands
  assert.ok(DEFAULT_INGESTION_LIMITS.maxArchiveBytes < DEFAULT_INGESTION_LIMITS.maxFileBytes)
  // overrides are validated, not trusted
  const limits = resolveIngestionLimits({ maxRows: -1, maxFileBytes: 0, unknownKey: 5 })
  assert.equal(limits.maxRows, DEFAULT_INGESTION_LIMITS.maxRows)
  assert.equal(limits.maxFileBytes, DEFAULT_INGESTION_LIMITS.maxFileBytes)
  assert.ok(!('unknownKey' in limits))

  const main = readFileSync(join(PACKAGES_DIR, 'file-ingestion-manager', 'src', 'main.js'), 'utf8')
  // the size check must precede the buffering call, or it is decoration
  assert.ok(main.indexOf('maxArchiveBytes') < main.indexOf('JSZip.loadAsync'),
    'the archive size limit must be checked before JSZip.loadAsync buffers the file')
})


test('the opening portal escapes every untrusted field it puts into markup', () => {
  // src/main.js renders ~2,100 interpolations from a single innerHTML with
  // per-value escaping. Seven fields were proven to execute injected markup
  // from stored state before this was fixed; this keeps the escaping
  // exhaustive as the file grows.
  const rootDir = join(REPO, 'src')
  const rootFiles = readdirSync(rootDir).filter((f) => f.endsWith('.js') && !f.endsWith('.test.js'))

  // Receivers whose values originate in user input and are persisted to
  // localStorage. Config objects loaded from portal-data.js are trusted.
  const UNTRUSTED_RECEIVERS = [
    'gradebookState', 'studentPortalState', 'catalogWorkbenchState', 'friendAiState',
    'recruitingState', 'recruitingWorkbenchState', 'lifecycleSimulationState',
    'aidState', 'currentStudentState', 'finalizedState', 'customThemeState',
    'activeStudent',
  ]
  // Fields that carry free text a user typed or pasted.
  const UNTRUSTED_FIELDS = [
    'teacherName', 'className', 'assignment', 'section', 'rosterText', 'ocrText',
    'studentSearch', 'comment', 'importStatus', 'finalizedBy', 'grade', 'note',
    'queryText', 'activeQuestion', 'memoryDraft', 'lastSummary',
    'escalationStatus', 'escalationChannel', 'name',
  ]

  const pattern = new RegExp(
    '\\$\\{\\s*(' + UNTRUSTED_RECEIVERS.join('|') + ')\\.('
    + UNTRUSTED_FIELDS.join('|') + ')\\b([^{}]*)\\}',
    'g'
  )

  const offenders = []
  for (const file of rootFiles) {
    const src = readFileSync(join(rootDir, file), 'utf8')
    for (const match of src.matchAll(pattern)) {
      if (/escapeHtml\(/.test(match[0])) continue
      // `${state.field === x ? 'a' : 'b'}` outputs a literal, not the field, so
      // the value never reaches markup and needs no escaping.
      const tail = match[3] || ''
      if (/^\s*(===|!==|==|!=)/.test(tail)) continue
      const line = src.slice(0, match.index).split('\n').length
      offenders.push(`src/${file}:${line}  ${match[0].replace(/\s+/g, ' ').slice(0, 90)}`)
    }
  }
  assert.deepEqual(offenders, [],
    'unescaped untrusted field in the opening portal:\n' + offenders.join('\n'))
})

/*
 * A static check for `.map((x) => ... index ...)` was tried here and removed:
 * a regex cannot tell where a callback body ends, so it produced 56 false
 * positives by reading into unrelated code. The real guard is empirical —
 * `smoke: every route the opening portal advertises renders` in
 * test/smoke.test.js loads all 78 routes and fails if one renders nothing,
 * which is how the original bug would have been caught.
 */
