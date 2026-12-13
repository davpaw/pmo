import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

test('the independent production bundle contains Atlas and the kernel without loading suite role packages', async () => {
  const root = fileURLToPath(new URL('../', import.meta.url))
  const result = await build({ root, configFile: `${root}vite.config.js`, logLevel: 'silent', build: { write: false } })
  const modules = result.output.filter(item => item.type === 'chunk').flatMap(chunk => Object.keys(chunk.modules))
  assert.ok(modules.some(id => id.includes('/module-atlas/src/main.js')))
  assert.ok(modules.some(id => id.includes('/ui-kernel/src/bootstrap.js')))
  assert.deepEqual(modules.filter(id => /\/packages\/ui-(?!kernel\/)/.test(id)), [])
})
