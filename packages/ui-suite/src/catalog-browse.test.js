import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { suiteModules } from './suite.js'

// Step 8.83.6: browsing is composed into the existing student and advisor roles of the suite; it is not a role of its own and does not
// touch catalog management. G-039: the 8.83.1 approval ("Prototype approved", 2026-12-17) and the owner's 2026-12-23 instruction
// "impl 8.83.2-8.83.6 on worktrees. commit and merge all" are the approvals; no new one is implied.
const byRole = Object.fromEntries(suiteModules.map((module) => [module.role.id, module]))
const BROWSE = ['browse', 'compare']

test('only the student and the advisor have the browse routes and the browse grant; no role is added', () => {
  assert.equal(suiteModules.some((module) => module.id === 'catalog-browse'), false)
  for (const module of suiteModules) {
    const has = module.routes.some((route) => BROWSE.includes(route.id))
    assert.equal(has, ['student', 'advisor'].includes(module.role.id), module.id)
    assert.equal(module.grants.includes('catalog.browse'), has, `${module.id} grant`)
    if (has) assert.deepEqual(module.routes.filter((route) => BROWSE.includes(route.id)).map((route) => route.roles), [[module.role.id], [module.role.id]])
  }
  assert.deepEqual([byRole.student.role.landing, byRole.advisor.role.landing], ['home', 'inbox'])
})

test('the catalog manager keeps Releases, Source review and the Publication gate, with no learner browsing', () => {
  const manager = byRole['catalog-manager'] ?? byRole.catalog
  assert.ok(manager, 'the catalog management role is in the suite')
  assert.deepEqual(manager.routes.map((route) => route.id).filter((id) => ['releases', 'source-review', 'publication-gate'].includes(id)).sort(), ['publication-gate', 'releases', 'source-review'])
  assert.equal(manager.routes.some((route) => BROWSE.includes(route.id)), false)
  assert.equal(manager.grants.includes('catalog.browse'), false)
})

test('the suite lists the browse routes in the rail for a student and an advisor, with translated labels', () => {
  for (const [language, labels] of [['en-US', ['Explore courses', 'Compare courses']], ['es-US', ['Explorar cursos', 'Comparar cursos']]]) {
    const store = createHost({ modules: suiteModules, preferences: { language, locale: language } })
    for (const role of ['student', 'advisor']) {
      store.setRole(role)
      const page = renderAppHtml(store.getState(), store.meta)
      for (const route of BROWSE) assert.match(page, new RegExp(`data-route="${route}"`), `${language}/${role}/${route}`)
      for (const label of labels) assert.ok(page.includes(label), `${role} rail names ${label}`)
    }
  }
})

test('the suite loads the browse styles once and does not bundle the package as a role', () => {
  assert.match(readFileSync(new URL('./main.js', import.meta.url), 'utf8'), /import '@highered\/ui-catalog-browse\/browse\.css'/)
  const dependencies = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).dependencies
  assert.equal(dependencies['@highered/ui-catalog-browse'], 'file:../ui-catalog-browse')
  const manifests = readFileSync(new URL('./module-source.vite.js', import.meta.url), 'utf8')
  assert.doesNotMatch(manifests, /ui-catalog-browse/, 'the package has no src/index.js, so the role glob never matches it')
})
