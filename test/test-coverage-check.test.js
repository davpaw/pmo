import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { nodeTestArguments, uncoveredTests } from '../scripts/check-test-coverage.mjs'

function fixture(files) {
  const root = mkdtempSync(join(tmpdir(), 'test-coverage-'))
  for (const [name, body] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true })
    writeFileSync(join(root, name), body)
  }
  return root
}

test('reads node --test arguments from a script chain', () => {
  assert.deepEqual(
    nodeTestArguments('node --test "a/*.test.js" b.test.mjs && npm run x'),
    [['a/*.test.js', 'b.test.mjs']],
  )
})

test('reports a test file that no script runs, including a top-level src file the old glob skipped', () => {
  const root = fixture({
    'package.json': JSON.stringify({ scripts: { test: 'node --test src/*/*.test.js' } }),
    'src/top.test.js': '',
    'src/nested/deep.test.js': '',
    'node_modules/dep/ignored.test.js': '',
  })
  try {
    const { missing } = uncoveredTests(root)
    assert.deepEqual(missing, ['src/top.test.js'])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('a quoted recursive glob covers top-level and nested files', () => {
  const root = fixture({
    'package.json': JSON.stringify({ scripts: { test: 'node --test "src/**/*.test.js"' } }),
    'src/top.test.js': '',
    'src/nested/deep.test.js': '',
  })
  try {
    assert.deepEqual(uncoveredTests(root).missing, [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('this repository has no uncovered test file', () => {
  assert.deepEqual(uncoveredTests().missing, [])
})
