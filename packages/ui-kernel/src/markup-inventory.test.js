import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Step 8.2.57 (after 8.2.13 did the first four role packages): the kernel, the shared Preferences panel, the other role packages, the
// governance domain, the suite and the atlas write no .btn or .chip markup by hand. Buttons are button() or linkButton(), pills are
// statusPill() or the kernel chip() (which renders the shared pill). REMAINING lists every hand-written use still allowed; it is
// empty, so a new one fails the build. Do not add to it: move the markup to the shared button or pill.
// A class counts when `btn` or `chip` (or one of their `--modifier` names) is a whole class name, so the atlas's own `atlas-chip`
// state marker, a different component, is not one.
const PACKAGES = ['ui-kernel', 'shared-ui', 'ui-auditor', 'ui-applicant', 'ui-reports', 'ui-executive', 'ui-recruiting', 'ui-campus', 'ui-governance', 'ui-suite', 'module-atlas']
const REMAINING = []
const HAND_WRITTEN = /class=(?:"(?:[^"]*\s)?(?:btn|chip)(?:--[\w-]+)?(?:\s[^"]*)?"|'(?:[^']*\s)?(?:btn|chip)(?:--[\w-]+)?(?:\s[^']*)?')/

const sources = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? (entry.name === 'node_modules' || entry.name === 'dist' ? [] : sources(join(dir, entry.name))) : /\.js$/.test(entry.name) && !/\.test\.js$/.test(entry.name) ? [join(dir, entry.name)] : [])

test('no listed package writes .btn or .chip markup by hand beyond the listed remainder', () => {
  const packages = fileURLToPath(new URL('../../', import.meta.url))
  const found = []
  for (const name of PACKAGES) for (const file of sources(join(packages, name))) {
    readFileSync(file, 'utf8').split('\n').forEach((line, index) => { if (HAND_WRITTEN.test(line)) found.push(`${name}/${file.slice(join(packages, name).length + 1)}:${index + 1}`) })
  }
  assert.deepEqual(found, REMAINING)
})

test('the pattern finds hand-written classes and ignores other components', () => {
  assert.ok(HAND_WRITTEN.test('<button class="btn btn--primary">'))
  assert.ok(HAND_WRITTEN.test(`<li class='x chip'>`))
  assert.ok(HAND_WRITTEN.test('<span class="chip chip--ok">'))
  assert.ok(!HAND_WRITTEN.test('<span class="atlas-chip">'))
  assert.ok(!HAND_WRITTEN.test('<button class="ds-button ds-button--primary">'))
})
