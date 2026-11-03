import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCatalog } from './catalog-build.js'

const ROOT = fileURLToPath(new URL('../../../..', import.meta.url))
const committed = () => JSON.parse(readFileSync(join(ROOT, 'packages/pmo/data/catalog.generated.json'), 'utf8'))

test('catalog.generated.json is fresh: regenerate with npm run pmo -- build', async () => {
  const fresh = await buildCatalog({ root: ROOT })
  assert.equal(JSON.stringify(fresh, null, 2), JSON.stringify(committed(), null, 2))
})

test('every package is in the catalog, and pilots link to their modules', () => {
  const catalog = committed()
  const ids = new Set(catalog.modules.map((m) => m.id))
  for (const d of readdirSync(join(ROOT, 'packages'), { withFileTypes: true })) {
    if (d.isDirectory() && existsSync(join(ROOT, 'packages', d.name, 'package.json'))) assert.ok(ids.has(d.name), `${d.name} missing from catalog`)
  }
  assert.ok(ids.has('root-app'))
  const withPilot = catalog.modules.filter((m) => m.pilot)
  assert.ok(withPilot.length >= 20)
  for (const m of withPilot) assert.ok(ids.has(m.pilot.package), `${m.id} pilot ${m.pilot.package} is not a module`)
})

test('capabilities mirror the work-unit registry and name an owning module', () => {
  const catalog = committed()
  assert.equal(catalog.capabilities.length, catalog.counts.capabilities)
  const ids = new Set(catalog.modules.map((m) => m.id))
  for (const c of catalog.capabilities) assert.ok(ids.has(c.module), `${c.id} owner ${c.module}`)
})

test('each module that lists dependsOn is listed as a dependent of its targets', () => {
  const catalog = committed()
  const byId = Object.fromEntries(catalog.modules.map((m) => [m.id, m]))
  for (const m of catalog.modules) for (const dep of m.dependsOn) assert.ok(byId[dep]?.dependents.includes(m.id), `${dep} should list ${m.id}`)
})

test('the module launcher is tooling with tests and no dev server or build output, so nothing deploys it', () => {
  const launcher = committed().modules.find((m) => m.id === 'module-launcher')
  assert.equal(launcher.kind, 'tooling')
  assert.equal(launcher.hasTests, true)
  assert.equal(launcher.dev, null)
})

test('capabilities inherit the release phase of their owning module', () => {
  const catalog = JSON.parse(readFileSync(new URL('../../data/catalog.generated.json', import.meta.url), 'utf8'))
  for (const capability of catalog.capabilities) assert.equal(capability.phase, catalog.modules.find((module) => module.id === capability.module).phase, capability.id)
  assert.ok(catalog.modules.some((module) => module.phase === 'beta'))
  assert.ok(catalog.modules.some((module) => module.phase === 'post-beta'))
})
