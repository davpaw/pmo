import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { createCatalogBrowseModule, ROUTES } from './module.js'

const dir = new URL('.', import.meta.url)
const files = readdirSync(dir).filter((name) => name.endsWith('.js') && !name.endsWith('.test.js'))
const text = (name) => readFileSync(new URL(name, dir), 'utf8')

test('the module is read-only: routes, grants and platform reads', () => {
  const module = createCatalogBrowseModule()
  assert.deepEqual(module.routes.map((route) => route.id), ['browse', 'compare'])
  assert.deepEqual(module.grants, ['catalog.browse'])
  assert.ok(!module.platform.roles.includes('admin'))
  for (const reads of Object.values(module.platform.routes)) for (const read of reads) assert.match(read.path, /^\/v1\/catalog\/course-search\?contract=highered\.catalog\.browse\.v1/)
  assert.deepEqual(Object.keys(ROUTES), ['browse', 'compare'])
})

test('no screen writes: no write words in the actions, forms, methods or storage', () => {
  for (const name of files.filter((file) => file !== 'fixture.js')) {
    const source = text(name)
    assert.doesNotMatch(source, /method:\s*['"](POST|PUT|PATCH|DELETE)/, name)
    assert.doesNotMatch(source, /localStorage|sessionStorage|indexedDB|document\.cookie/, name)
    assert.doesNotMatch(source, /innerHTML|insertAdjacentHTML|outerHTML|document\.write|\beval\(|new Function/, name)
    assert.doesNotMatch(source, /data-action="(enroll|register|publish|assign|edit|save|delete|approve)/, name)
  }
})

test('the package stays inside itself and only dev files use the fixture', () => {
  for (const name of files) {
    for (const [, from] of text(name).matchAll(/from\s+'(\.\.?\/[^']+)'/g)) {
      if (from.startsWith('../') && !/^(\.\.\/)+src\/contracts\//.test(from)) assert.fail(`${name} imports ${from} outside the package`)
    }
  }
  const users = files.filter((name) => /from '\.\/fixture\.js'/.test(text(name)))
  assert.deepEqual(users, ['dev.js'])
})

test('the page-facing text is in the message catalog, not in the views', () => {
  assert.doesNotMatch(text('views.js'), />\s*(Search|Compare|Courses|No courses)\s*</)
})
