/**
 * Guard for G-010: one audited HTML-escape routine.
 *
 * shared-ui/src/escape.js is the only place that should map & < > " ' to
 * entities. A private copy can drift (forget the single quote, treat null
 * differently) and silently reopen an injection hole. This scans every package
 * source file and the root src/ for the entity table and fails on a file that
 * has one and is not on the allowlist below.
 *
 * The allowlist only shrinks. Each entry names the reason the copy stays and
 * what would let it go. Removing an entry is how you finish the migration;
 * adding one needs a reason a reviewer accepts.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join, relative } from 'node:path'

const REPO = fileURLToPath(new URL('../../..', import.meta.url))

const NULL_DIFFERS = 'Renders null as the text "null" where shared escapeHtml renders an empty string; switching would change output. Migrate together with a check of every caller that can pass null.'
const SERVER_PAGE = 'Server-side HTML page (no browser UI). A server package should not import the shared-ui UI package for one function; its behaviour is identical to shared escapeHtml.'

/** path (from repo root) -> reason the private copy stays */
export const PRIVATE_ESCAPE_ALLOWLIST = Object.freeze({
  'packages/student-portal/src/utils.js': NULL_DIFFERS,
  'packages/student-portal/src/a11y.js': 'escapeA11yText returns "" for any non-string (numbers included) where shared escapeHtml stringifies them; switching would change output.',
  'src/landing-view.js': NULL_DIFFERS,
  'src/app-constants.js': NULL_DIFFERS,
  'packages/platform-server/src/api.js': SERVER_PAGE,
  'packages/platform-server/src/lti-link-pages.js': SERVER_PAGE,
  'packages/platform-server/src/simulated-lti-platform.js': SERVER_PAGE,
  'packages/platform-server/src/stub-idp.js': SERVER_PAGE,
  'packages/platform-server/src/login-page.js': SERVER_PAGE,
  'packages/catalog/src/certificate-document-template.js': 'Trims the value before escaping, so output differs from shared escapeHtml; the certificate template is also versioned and never edited after publication.',
})

const sourceFiles = (dir) => {
  if (!existsSync(dir)) return []
  return readdirSync(dir).flatMap((name) => {
    if (name === 'node_modules' || name === 'dist') return []
    const full = join(dir, name)
    if (statSync(full).isDirectory()) return sourceFiles(full)
    return /\.(?:js|mjs|jsx)$/.test(name) && !/\.test\.(?:js|mjs|jsx)$/.test(name) ? [full] : []
  })
}

const scanned = () => {
  const roots = [join(REPO, 'src')]
  for (const pkg of readdirSync(join(REPO, 'packages'))) roots.push(join(REPO, 'packages', pkg, 'src'))
  return roots.flatMap(sourceFiles).map((file) => relative(REPO, file).split('\\').join('/'))
}

// The ampersand entity written as a string literal is what every escape table
// and replace chain contains.
const ENTITY_TABLE = /['"`]&amp;['"`]/
const NAMED_ESCAPE = /(?:function\s+(?:escapeHtml|esc)\s*\(|\b(?:escapeHtml|esc)\s*=\s*(?:\(|function|async))/

const privateCopies = () => scanned().filter((file) => {
  if (file.startsWith('packages/shared-ui/')) return false
  const src = readFileSync(join(REPO, file), 'utf8')
  return ENTITY_TABLE.test(src) || NAMED_ESCAPE.test(src)
})

test('no private HTML-escape function exists outside shared-ui except the allowlist', () => {
  const unlisted = privateCopies().filter((file) => !(file in PRIVATE_ESCAPE_ALLOWLIST))
  assert.deepEqual(unlisted, [], `Private escape function in: ${unlisted.join(', ')}. Import escapeHtml from @highered/shared-ui/escape (G-010).`)
})

test('every allowlist entry still has a private copy and a reason (the list only shrinks)', () => {
  const found = new Set(privateCopies())
  const stale = Object.keys(PRIVATE_ESCAPE_ALLOWLIST).filter((file) => !found.has(file))
  assert.deepEqual(stale, [], `Remove from the allowlist, the copy is gone: ${stale.join(', ')}`)
  for (const [file, reason] of Object.entries(PRIVATE_ESCAPE_ALLOWLIST)) {
    assert.ok(reason.length > 20, `${file} needs a reason`)
  }
})

test('migrated packages import the shared implementation', () => {
  for (const file of ['packages/suite-showcase/src/main.js', 'packages/suite-showcase/src/auto-demo.js', 'packages/intent-experience/src/render.js']) {
    assert.match(readFileSync(join(REPO, file), 'utf8'), /import \{ escapeHtml \} from '@highered\/shared-ui\/escape'/, file)
  }
})
