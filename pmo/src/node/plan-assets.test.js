import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from 'vite'
import { pmoPlanAssetsPlugin } from './plan-assets.js'

test('large public plan/history become hashed JSON assets within the default JS budget and a nested base', async t => {
  const root = mkdtempSync(join(tmpdir(), 'pmo-plan-assets-'));t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'data/archive'), { recursive: true })
  const plan = { version: 1, notes: 'current '.repeat(170000) }, archive = { version: 1, steps: [{ id: '1.1.1', notes: 'history '.repeat(170000) }] }
  writeFileSync(join(root, 'data/plan.json'), JSON.stringify(plan));writeFileSync(join(root, 'data/archive/1.json'), JSON.stringify(archive))
  writeFileSync(join(root, 'index.html'), '<div id="app">Loading plan…</div><script type="module" src="/main.js"></script>')
  writeFileSync(join(root, 'main.js'), "import plan from './data/plan.json';const archives=import.meta.glob('./data/archive/*.json',{eager:true,import:'default'});window.result={plan,archives};")
  const { output } = await build({ configFile: false, root, base: '/nested/pmo/', plugins: [pmoPlanAssetsPlugin({ root })], logLevel: 'silent', build: { write: false } })
  const json = output.filter(file => file.type === 'asset' && file.fileName.endsWith('.json'))
  assert.equal(json.length, 2)
  assert.ok(json.every(file => /assets\/(?:plan|1)-[^/]+\.json$/.test(file.fileName)))
  const objects = json.map(file => JSON.parse(file.source))
  assert.ok(objects.some(value => JSON.stringify(value) === JSON.stringify(plan)));assert.ok(objects.some(value => JSON.stringify(value) === JSON.stringify(archive)))
  const chunks = output.filter(file => file.type === 'chunk')
  assert.ok(chunks.length);assert.ok(chunks.every(file => Buffer.byteLength(file.code) < 500000))
  assert.ok(chunks.some(file => file.code.includes('/nested/pmo/assets/')))
  assert.ok(chunks.every(file => !file.code.includes('history history history')))
})
