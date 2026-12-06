import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const srcDir = dirname(fileURLToPath(import.meta.url))

function sourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return sourceFiles(path)
    return entry.name.endsWith('.js') ? [path] : []
  })
}

test('no source or test file imports a relative path out of the package except src/contracts', () => {
  const pattern = /(?:from\s*|import\s*\(\s*|import\s+)['"](\.\.\/\.\.\/[^'"]*)['"]/g
  const offenders = []
  for (const file of sourceFiles(srcDir)) {
    const text = readFileSync(file, 'utf8')
    for (const match of text.matchAll(pattern)) {
      if (!match[1].startsWith('../../../src/contracts/')) offenders.push(`${file}: ${match[1]}`)
    }
  }
  assert.deepEqual(offenders, [])
})
