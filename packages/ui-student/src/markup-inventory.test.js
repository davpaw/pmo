import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Step 8.2.13: the role packages write no .btn or .chip markup by hand. Buttons are button() and pills are statusPill() or the kernel
// chip() (both render the shared ds-button and ds-pill shapes). REMAINING lists every hand-written use still allowed; it is empty, so
// a new one fails the build. Do not add to it: move the markup to the shared button or pill.
const PACKAGES = ['ui-student', 'ui-advisor', 'ui-money', 'ui-admissions']
const REMAINING = []
const HAND_WRITTEN = /class="[^"]*\b(btn|chip)\b[^"]*"|class='[^']*\b(btn|chip)\b[^']*'/

const sources = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? sources(join(dir, entry.name)) : /\.js$/.test(entry.name) && !/\.test\.js$/.test(entry.name) ? [join(dir, entry.name)] : [])

test('no role package writes .btn or .chip markup by hand beyond the listed remainder', () => {
  const packages = fileURLToPath(new URL('../../', import.meta.url))
  const found = []
  for (const name of PACKAGES) for (const file of sources(join(packages, name, 'src'))) {
    readFileSync(file, 'utf8').split('\n').forEach((line, index) => { if (HAND_WRITTEN.test(line)) found.push(`${name}/${file.split('/src/')[1]}:${index + 1}`) })
  }
  assert.deepEqual(found, REMAINING)
})
