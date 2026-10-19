import assert from 'node:assert/strict'
import test from 'node:test'
import { readdir, readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

import { isRegisteredKey, STORAGE_REGISTRY } from '../packages/demo-state/src/storage-registry.js'

const root = fileURLToPath(new URL('..', import.meta.url))
const SKIP_DIRS = new Set(['node_modules', 'dist', '.git', 'test'])

const sourceFiles = async (directory, found = []) => {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) await sourceFiles(join(directory, entry.name), found)
    } else if (/\.(js|mjs)$/.test(entry.name) && !/\.test\.js$/.test(entry.name) && !/vite\.config/.test(entry.name)) {
      found.push(join(directory, entry.name))
    }
  }
  return found
}

const LITERAL = /['"`]((?:highered-|student-portal-|campus-life-)[a-z0-9-]+)['"`]/g
// a literal counts as a storage key when it is named or used as one
const STORAGE_LINE = /(?:KEY|Key|storageKey|[gs]etItem\(|removeItem\()/
const KEY_PROPERTY = /^\s*\w+:\s*['"](?:highered-)[a-z0-9-]+['"],?\s*$/

test('every browser-storage key in source is registered', async () => {
  const files = [
    ...await sourceFiles(join(root, 'src')),
    ...await sourceFiles(join(root, 'packages')),
  ]
  const missing = []
  for (const file of files) {
    const lines = (await readFile(file, 'utf8')).split('\n')
    lines.forEach((line, index) => {
      if (!STORAGE_LINE.test(line) && !KEY_PROPERTY.test(line)) return
      for (const match of line.matchAll(LITERAL)) {
        if (!isRegisteredKey(match[1])) missing.push(`${relative(root, file)}:${index + 1} ${match[1]}`)
      }
    })
  }
  assert.deepEqual(missing, [], `register these storage keys in demo-state/storage-registry.js:\n${missing.join('\n')}`)
})

test('every registered key is still used by source', async () => {
  const files = [
    ...await sourceFiles(join(root, 'src')),
    ...await sourceFiles(join(root, 'packages')),
  ]
  const text = (await Promise.all(files.map((file) => readFile(file, 'utf8')))).join('\n')
  const unused = STORAGE_REGISTRY.filter((entry) => !text.includes(`'${entry.key}'`) && !text.includes(`"${entry.key}"`))
  assert.deepEqual(unused.map((entry) => entry.key), [], 'remove stale keys from the registry')
})
