import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, normalize } from 'node:path'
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
  'app-routes.js': ['renderRouteContent', 'bindRoute'],
  'app-navigation.js': ['renderNavigation'],
  'catalog-workbench-state.js': ['runCatalogQuery'],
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
  'portal-data-ai.js': ['aiInteractionModel'],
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

test('demo-main.js is only the entry point and no root source file exceeds the size limit', () => {
  // main.js is the landing page; demo-main.js is the root app's real entry.
  const main = read('demo-main.js')
  assert.ok(main.split('\n').length < 100, 'demo-main.js should stay a thin entry point')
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
  for (const part of ['core', 'ai', 'registration', 'platform']) {
    assert.match(barrel, new RegExp(`export \\* from './portal-data-${part}\\.js'`))
  }
})

// Step 2.3.4: the opening portal's first paint must not pull in the pages. The
// route pages and their studios load on demand; the main chunk stays under 300 KB.
test('demo-main.js statically reaches only the shell, never the on-demand pages', () => {
  const seen = new Set()
  // Resolve a relative specifier against the importer: './x.js', '../x.js',
  // 'x' (adds .js) and a directory (index.js). Returns a path relative to SRC or null.
  const resolve = (importer, spec) => {
    const base = normalize(join(dirname(importer), spec))
    for (const candidate of [base, `${base}.js`, join(base, 'index.js')]) {
      const full = join(SRC, candidate)
      if (existsSync(full) && statSync(full).isFile()) return candidate
    }
    return null
  }
  const visit = (file) => {
    if (seen.has(file)) return
    seen.add(file)
    // static imports only: `import(...)` is the lazy edge; bare package imports are not walked
    for (const match of read(file).matchAll(/^(?:import|export)\s[^'"]*?from\s+'(\.{1,2}\/[^']*)'|^import\s+'(\.{1,2}\/[^']*)'/gm)) {
      const target = resolve(file, match[1] ?? match[2])
      if (target && target.endsWith('.js')) visit(target)
    }
  }
  visit('demo-main.js')
  assert.ok(seen.has('app-render.js'), 'the walk should reach the shell from demo-main.js')
  const heavy = [
    'app-routes.js', 'overview-module-pages.js', 'portal-data-registration.js',
    'portal-data-ai.js', 'recruiting-workbench.js', 'catalog-workbench-state.js',
    'registration-workspace.js', 'financial-aid-portal.js', 'records-teacher-workspace.js',
  ]
  assert.deepEqual(heavy.filter((file) => seen.has(file)), [], 'these modules must load on demand')
  assert.match(read('app-render.js'), /import\('\.\/app-routes\.js'\)/, 'the shell loads the route pages with a dynamic import')
})
