import test from 'node:test'
import assert from 'node:assert/strict'
import { buildAllowlist, parseCommand } from './allowlist.js'

test('only the two npm forms the catalog uses are accepted, and they become argument lists, not shell text', () => {
  assert.deepEqual(parseCommand('npm run dev:pmo'), { file: 'npm', args: ['run', 'dev:pmo'] })
  assert.deepEqual(parseCommand('npm --workspace @highered/catalog run dev'), { file: 'npm', args: ['--workspace', '@highered/catalog', 'run', 'dev'] })
})

test('anything else is refused: other programs, extra words, shell syntax, paths and other scopes', () => {
  for (const command of [
    'rm -rf /', 'node scripts/serve-platform.mjs', 'npm run dev:pmo && echo hi', 'npm run dev:pmo; ls', 'npm run dev:pmo | cat', 'npm run $(whoami)', 'npm run `id`',
    'npm run dev --prefix /tmp', 'npm run ../../evil', 'npm run dev:pmo -- --host 0.0.0.0', 'npm --workspace @evil/x run dev', 'npm --workspace ../x run dev', 'npm install',
    'npm run', '', null, undefined, 42, 'npm run DEV', 'sh -c npm run dev',
  ]) assert.equal(parseCommand(command), null, String(command))
})

test('the list comes from catalog dev commands and project servers, and a command that does not parse is listed but not startable', () => {
  const catalog = { modules: [
    { id: 'campus-life', title: 'Campus life', kind: 'domain', dev: { command: 'npm run dev:campus-life', port: 5172, base: '/campus/' } },
    { id: 'library', title: 'Library', kind: 'shared' },
    { id: 'odd', title: 'Odd', kind: 'app', dev: { command: 'node evil.js', port: 5180 } },
  ] }
  const project = { services: { 'platform-server': { command: 'npm run platform:serve', port: 8787 }, airouter: { command: null, port: null } } }
  const list = buildAllowlist({ catalog, project })
  assert.deepEqual(list.map((item) => item.id), ['campus-life', 'odd', 'service:platform-server'])
  assert.equal(list[0].startable, true)
  assert.deepEqual(list[0].launch.args, ['run', 'dev:campus-life'])
  assert.equal(list[0].base, '/campus/')
  assert.equal(list[1].startable, false)
  assert.equal(list[1].launch, undefined)
  assert.equal(list[2].kind, 'service')
})

test('a bad port or base is dropped rather than used', () => {
  const [entry] = buildAllowlist({ catalog: { modules: [{ id: 'x', title: 'X', kind: 'app', dev: { command: 'npm run dev:x', port: 80, base: 'http://evil/' } }] } })
  assert.equal(entry.port, null)
  assert.equal(entry.base, '/')
})

test('the real catalog gives every module with a dev command an entry that can start', async () => {
  const { readFileSync } = await import('node:fs')
  const read = (name) => JSON.parse(readFileSync(new URL(`../../pmo/data/${name}`, import.meta.url), 'utf8'))
  const catalog = read('catalog.generated.json')
  const list = buildAllowlist({ catalog, project: read('project.json') })
  const withDev = catalog.modules.filter((module) => module.dev?.command)
  assert.ok(withDev.length >= 20)
  for (const module of withDev) assert.equal(list.find((item) => item.id === module.id)?.startable, true, module.id)
  assert.ok(list.some((item) => item.id === 'service:platform-server'))
})

test('the launcher lists the browse screens on their own port, and no entry shares that port (step 8.83.6)', async () => {
  const { readFileSync } = await import('node:fs')
  const read = (name) => JSON.parse(readFileSync(new URL(`../../pmo/data/${name}`, import.meta.url), 'utf8'))
  const list = buildAllowlist({ catalog: read('catalog.generated.json'), project: read('project.json') })
  const browse = list.find((item) => item.id === 'ui-catalog-browse')
  assert.deepEqual([browse?.startable, browse?.port, browse?.command], [true, 5178, 'npm run dev:ui-catalog-browse'])
  assert.deepEqual(list.filter((item) => item.port === 5178).map((item) => item.id), ['ui-catalog-browse'])
})
