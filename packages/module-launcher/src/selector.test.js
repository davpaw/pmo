import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import http from 'node:http'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { inventory, externalTools, select, createSession, freePort } from './selector.js'
import { probePort } from './processes.js'
const exec = promisify(execFile)
const root = fileURLToPath(new URL('../../../', import.meta.url))
const fixture = t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ui launcher space '))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}
const config = (dir, tools) => { const file = path.join(dir, 'tools.json'); fs.writeFileSync(file, JSON.stringify({ version: 1, tools })); return file }
const listen = async t => {
  const server = http.createServer((req, res) => res.end('unrelated'))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)) })
  return server.address().port
}
const serverEntry = async (dir, id = 'fixture', extra = '') => {
  const port = await freePort(0)
  return { id, external: true, command: process.execPath, cwd: dir, timeoutMs: 5000, port, url: `http://localhost:${port}/`, args: ['--input-type=module', '-e', `import http from 'node:http';${extra};http.createServer((req,res)=>res.end('fixture')).listen(${port},'localhost')`] }
}

test('inventory includes every catalogued UI and excludes backend services; aliases, numbers and multiple IDs agree', () => {
  const entries = inventory(root)
  const catalog = JSON.parse(fs.readFileSync(path.join(root, 'packages/pmo/data/catalog.generated.json')))
  assert.deepEqual(entries.filter(e => e.builtin).map(e => e.id).sort(), catalog.modules.filter(m => m.dev?.command).map(m => m.id).sort())
  for (const id of ['catalog', 'ui-workflow', 'module-atlas', 'ui-educator', 'pmo', 'ui-suite']) assert.ok(entries.some(e => e.id === id), id)
  assert.equal(entries.some(e => e.id.startsWith('service:')), false)
  assert.deepEqual(select(entries, ['catalog,workflow', 'catalog']).map(e => e.id), ['catalog', 'ui-workflow'])
  assert.equal(select(entries, ['1'])[0], entries[0])
  assert.throws(() => select(entries, ['catalog', 'missing']), /Unknown selection/)
  assert.throws(() => select(entries, ['']), /at least one/)
})

test('external configuration distinguishes URL-only and command tools and preserves argument boundaries and spaced paths', t => {
  const dir = fixture(t)
  const tools = externalTools(config(dir, [
    { id: 'workflow', title: 'Workflow', url: 'https://localhost:5201/#/flow' },
    { id: 'worker', title: 'Other UI', url: 'http://localhost:12345/', command: process.execPath, args: ['a script with spaces', '$HOME; echo ignored'], cwd: '.' },
  ]))
  assert.equal(tools[0].command, undefined)
  assert.equal(tools[1].cwd, dir)
  assert.deepEqual(tools[1].args, ['a script with spaces', '$HOME; echo ignored'])
  assert.equal(tools[0].id, 'external:workflow')
  for (const tool of [
    { id: 'x', title: 'X', url: 'javascript:alert(1)' },
    { id: 'x', title: 'X', url: 'https://user:password@example.com' },
    { id: 'x', title: 'X', url: 'https://example.com?token=example' },
    { id: 'x', title: 'X', url: 'http://example.com', command: 'npm', args: [], cwd: dir },
    { id: 'x', title: 'X', url: 'http://localhost', command: 'npm', args: 'run dev', cwd: dir },
    { id: 'x', title: 'X', url: 'http://localhost', command: 'npm', args: [], cwd: './absent' },
    { id: 'x', title: 'X', url: 'http://localhost', env: { SECRET: 'example' } },
    { id: 'x', title: 'X', url: 'http://localhost', timeoutMs: 0 },
  ]) assert.throws(() => externalTools(config(dir, [tool])))
  const valid = { id: 'x', title: 'X', url: 'http://localhost' }
  assert.throws(() => externalTools(config(dir, [valid, valid])), /unique/)
  fs.writeFileSync(path.join(dir, 'tools.json'), '{invalid')
  assert.throws(() => externalTools(path.join(dir, 'tools.json')), /valid JSON/)
})

test('occupied ports are avoided without altering the unrelated listener', async t => {
  const occupied = await listen(t)
  const port = await freePort(occupied)
  assert.notEqual(port, occupied)
  assert.equal(await (await fetch(`http://127.0.0.1:${occupied}/`)).text(), 'unrelated')
})

test('owned fixture readiness, multi-selection, browser fallback, and cleanup work with a spaced checkout', async t => {
  const dir = fixture(t), reports = [], opened = []
  const session = createSession({ report: line => reports.push(line), open: async url => { opened.push(url); throw Error('not installed') } })
  t.after(session.stop)
  const a = await serverEntry(dir, 'a'), b = await serverEntry(dir, 'b')
  const results = await session.start([a, b])
  assert.equal(results.length, 2)
  assert.deepEqual(opened, [a.url, b.url])
  assert.equal(await (await fetch(a.url)).text(), 'fixture')
  assert.ok(reports.some(line => line.includes('Open the URL above manually')))
  await session.stop()
  assert.equal(await probePort(a.port), false)
  assert.equal(await probePort(b.port), false)
})

test('preflight rejects an occupied external port and missing later executable before starting the earlier tool', async t => {
  const dir = fixture(t), marker = path.join(dir, 'started')
  const first = await serverEntry(dir, 'first', `import fs from 'node:fs';fs.writeFileSync(${JSON.stringify(marker)},'started')`)
  const occupied = await listen(t)
  const session = createSession({ report() {} }); t.after(session.stop)
  await assert.rejects(session.start([first, { ...first, id: 'occupied', port: occupied }]), /occupied/)
  assert.equal(fs.existsSync(marker), false)
  const second = createSession({ report() {} }); t.after(second.stop)
  await assert.rejects(second.start([first, { ...first, id: 'bad', command: 'nonexistent-ui-launcher-executable' }]), /Executable is missing/)
  assert.equal(fs.existsSync(marker), false)
  assert.equal(await probePort(occupied), true)
})

test('a later timeout rolls back owned servers; a failed child is reported', async t => {
  const dir = fixture(t), first = await serverEntry(dir)
  const silent = { ...await serverEntry(dir, 'silent'), args: ['-e', 'setInterval(()=>{},1000)'], timeoutMs: 150 }
  const session = createSession({ report() {} }); t.after(session.stop)
  await assert.rejects(session.start([first, silent], { noOpen: true }), /did not become ready/)
  assert.equal(await probePort(first.port), false)
  const failing = createSession({ report() {} }); t.after(failing.stop)
  await assert.rejects(failing.start([{ ...first, args: ['-e', 'process.exit(7)'] }]), /failed to start/)
})

test('open-only tools never spawn; no-open skips the opener', async () => {
  let opened = 0
  const session = createSession({ report() {}, open: async () => { opened++ } })
  await session.start([{ id: 'external:only', url: 'https://example.com/' }], { noOpen: true })
  await session.stop()
  assert.equal(opened, 0)
})

test('public npm command lists surfaces from outside the checkout and reports invalid flags', async () => {
  const script = path.join(root, 'packages/module-launcher/scripts/select.mjs')
  const { stdout } = await exec(process.execPath, [script, '--list'], { cwd: os.tmpdir() })
  assert.match(stdout, /catalog/); assert.match(stdout, /ui-workflow/); assert.match(stdout, /module-atlas/)
  const npm = await exec('npm', ['run', 'ui', '--', '--list'], { cwd: root })
  assert.match(npm.stdout, /ui-educator/)
  await assert.rejects(exec(process.execPath, [script, '--config']), error => /needs a JSON file/.test(error.stderr))
})

test('cleanup also stops a grandchild that ignores SIGTERM after its parent exits', { skip: process.platform === 'win32' }, async t => {
  const dir = fixture(t), port = await freePort(0)
  const code = `import http from 'node:http';process.on('SIGTERM',()=>{});http.createServer((q,r)=>r.end('child')).listen(${port},'localhost')`
  const parent = await serverEntry(dir, 'parent', `import {spawn} from 'node:child_process';spawn(process.execPath,['--input-type=module','-e',${JSON.stringify(code)}],{stdio:'ignore'})`)
  const session = createSession({ report() {} }); t.after(session.stop)
  await session.start([parent], { noOpen: true })
  for (let i = 0; i < 100 && !await probePort(port); i++) await new Promise(resolve => setTimeout(resolve, 50))
  assert.equal(await probePort(port), true)
  await session.stop()
  for (let i = 0; i < 100 && await probePort(port); i++) await new Promise(resolve => setTimeout(resolve, 50))
  assert.equal(await probePort(port), false)
})
