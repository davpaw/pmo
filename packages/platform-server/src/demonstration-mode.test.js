import test from 'node:test'
import assert from 'node:assert/strict'
import { demonstrationMode, notLoadedHandlers } from './demonstration-mode.js'
import { liveReadHandlers } from './live-handlers.js'

test('demonstration data is on only when asked for, and refused with production or a database', () => {
  assert.equal(demonstrationMode({ env: {} }).on, false)
  assert.equal(demonstrationMode({ env: { PLATFORM_DEMONSTRATION_DATA: 'false' } }).on, false)
  assert.equal(demonstrationMode({ env: { PLATFORM_DEMONSTRATION_DATA: ' TRUE ' } }).on, true)
  const production = demonstrationMode({ env: { PLATFORM_DEMONSTRATION_DATA: 'true', NODE_ENV: 'production' } })
  assert.deepEqual([production.on, production.problems.length], [false, 1])
  assert.equal(demonstrationMode({ env: { PLATFORM_DEMONSTRATION_DATA: 'true', HIGHERED_DATABASE_URL: 'postgres://x' } }).problems.length, 1)
  assert.equal(demonstrationMode({ env: { NODE_ENV: 'production', HIGHERED_DATABASE_URL: 'postgres://x' } }).problems.length, 0, 'asking for nothing is never refused')
  assert.equal(demonstrationMode({ env: { PLATFORM_DEMONSTRATION_DATA: 'true', HIGHERED_DATABASE_URL: '  ' } }).on, true, 'a blank database setting is no database')
})

test('not-loaded handlers keep the names and the roles of what they replace', () => {
  const stand = notLoadedHandlers({ a: () => ({ secret: 1 }), b: { roles: ['x'], run: () => ({ secret: 1 }) } })
  assert.deepEqual(Object.keys(stand), ['a', 'b'])
  assert.deepEqual(stand.b.roles, ['x'])
  assert.equal(stand.a().notLoaded, true)
  assert.equal(stand.b.run().notLoaded, true)
  assert.doesNotMatch(JSON.stringify([stand.a(), stand.b.run()]), /secret/)
  assert.equal(stand.a.loaded(), false)
})

test('a live module with demonstration off is not loaded until one of its entities is published, then built from them', () => {
  let published = []
  const imports = { datasetRows: () => published, datasetVersion: () => String(published.length) }
  const builds = []
  const build = (source, options) => { builds.push([Boolean(source), options.demonstration]); return { read: () => ({ found: true, rows: source ? source.datasetRows('x').length : 'demo' }) } }
  const live = liveReadHandlers({ getImports: () => imports, entities: ['x'], build, demonstration: false, loadedWhen: ['x'] })
  assert.equal(live.read().notLoaded, true)
  assert.equal(live.read.loaded(), false)
  assert.deepEqual(builds, [[false, false]], 'only the template was built, never from demonstration data')
  published = [{}, {}]
  assert.deepEqual(live.read(), { found: true, rows: 2 })
  assert.equal(live.read.loaded(), true)
})

test('with demonstration on a live module is always loaded', () => {
  const live = liveReadHandlers({ getImports: () => null, entities: ['x'], build: () => ({ read: () => ({ found: true, rows: 'demo' }) }) })
  assert.equal(live.read().rows, 'demo')
  assert.equal(live.read.loaded(), true)
})

test('demonstration off needs to be told what loads a module', () => {
  assert.throws(() => liveReadHandlers({ getImports: () => null, entities: ['x'], build: () => ({}), demonstration: false }), /loadedWhen/)
})

test('a unit that is the product’s own is never not loaded, even when its module is', () => {
  const build = () => ({ data: () => ({ rows: 'college' }), policy: () => ({ policy: 'ours' }) })
  const live = liveReadHandlers({ getImports: () => null, entities: ['x'], build, demonstration: false, loadedWhen: ['x'], always: ['policy'] })
  assert.equal(live.data().notLoaded, true)
  assert.deepEqual(live.policy(), { policy: 'ours' })
  assert.deepEqual([live.data.loaded(), live.policy.loaded()], [false, true])
})
