import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

// Structural contract for the src/main.js split (step 2.3.2). The modules touch
// window, localStorage and document when imported, so they are checked from
// source: each exists, stays small enough to review, and exports its surface.

const SRC = fileURLToPath(new URL('.', import.meta.url))
const MAX_LINES = 2000

const MODULES = {
  'app-constants.js': ['STORAGE_KEYS'],
  'app-state.js': ['setActiveScenarioId', 'setGradebookOverrides'],
  'app-render.js': ['renderApp'],
  'academics-workspace.js': [],
  'campus-life-workspaces.js': [],
  'campus-map-model.js': [],
  'campus-map-render.js': [],
  'finance-enrollment-workspace.js': [],
  'financial-aid-portal.js': [],
  'institution-domain.js': [],
  'lifecycle-render.js': [],
  'overview-module-pages.js': [],
  'programs-people-workspace.js': [],
  'records-teacher-workspace.js': [],
  'recruiting-editors.js': [],
  'recruiting-workbench.js': [],
  'recruiting-workspace.js': [],
  'registration-workspace.js': [],
  'render-helpers.js': [],
  'root-gradebook.js': [],
  'schedule-catalog-state.js': [],
  'student-domain.js': [],
  'student-portal-model.js': [],
  'portal-data-core.js': ['roleProfiles', 'sampleUsers'],
  'portal-data-registration.js': ['registrationWorkspaceModel'],
  'portal-data-platform.js': ['platformModuleCatalog', 'getVisibleProjectTree'],
}

const read = (file) => readFileSync(join(SRC, file), 'utf8')

for (const [file, names] of Object.entries(MODULES)) {
  test(`${file} exists, stays under ${MAX_LINES} lines and exports its surface`, () => {
    assert.ok(existsSync(join(SRC, file)), `${file} is missing`)
    const source = read(file)
    assert.ok(source.split('\n').length <= MAX_LINES, `${file} is over ${MAX_LINES} lines`)
    assert.match(source, /^export /m, `${file} exports nothing`)
    for (const name of names) {
      assert.match(source, new RegExp(`export (?:async )?(?:const|let|function) ${name}\\b`), `${file} should export ${name}`)
    }
  })
}

test('main.js is only the entry point and no root source file exceeds the size limit', () => {
  const main = read('main.js')
  assert.ok(main.split('\n').length < 100, 'main.js should stay a thin entry point')
  assert.match(main, /renderApp\(\)/)
  const oversized = readdirSync(SRC)
    .filter((f) => f.endsWith('.js') && !f.endsWith('.test.js'))
    .filter((f) => read(f).split('\n').length > MAX_LINES)
  assert.deepEqual(oversized, [], `files over ${MAX_LINES} lines: ${oversized.join(', ')}`)
})

test('every relative import between root modules resolves to a file', () => {
  const broken = []
  for (const file of readdirSync(SRC).filter((f) => f.endsWith('.js') && !f.endsWith('.test.js'))) {
    for (const match of read(file).matchAll(/(?:from|import\()\s*'(\.\/[^']+\.js)'/g)) {
      if (!existsSync(join(SRC, match[1]))) broken.push(`${file} -> ${match[1]}`)
    }
  }
  assert.deepEqual(broken, [])
})

test('portal-data.js re-exports the split data modules', () => {
  const barrel = read('portal-data.js')
  for (const part of ['core', 'registration', 'platform']) {
    assert.match(barrel, new RegExp(`export \\* from './portal-data-${part}\\.js'`))
  }
})
