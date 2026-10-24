import test from 'node:test'
import assert from 'node:assert/strict'
import net from 'node:net'
import { buildAllowlist } from './allowlist.js'
import { LauncherError, createProcessManager } from './processes.js'

const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) }) })
const until = async (check, ms = 5000) => { const end = Date.now() + ms; while (Date.now() < end) { const value = await check(); if (value) return value; await new Promise((r) => setTimeout(r, 25)) } throw new Error('timed out') }
const alive = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }

// Real child processes, started with node rather than npm: `launch` is the one thing replaced.
const SERVER = (port) => `const { spawn } = require('child_process'); const c = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' }); console.log('grandchild ' + c.pid); require('net').createServer().listen(${port}, '127.0.0.1'); setInterval(() => {}, 1000)`
const setup = async (script = SERVER) => {
  const port = await freePort()
  const entries = buildAllowlist({ catalog: { modules: [{ id: 'demo', title: 'Demo', kind: 'app', dev: { command: 'npm run dev:demo', port } }, { id: 'bad', title: 'Bad', kind: 'app', dev: { command: 'node x.js', port: null } }] } })
  const manager = createProcessManager({ entries, root: process.cwd(), killGraceMs: 1500, launch: () => ({ file: process.execPath, args: ['-e', script(port)] }) })
  return { port, manager }
}

test('start runs the module, it becomes running once its port answers, and stop ends it and its children', async (t) => {
  const { manager } = await setup()
  t.after(() => manager.stopAllNow())
  assert.equal((await manager.status('demo')).state, 'stopped')
  await manager.start('demo')
  const up = await until(async () => { const s = await manager.status('demo'); return s.state === 'running' && s })
  const grandchild = Number(await until(() => manager.log('demo').join('\n').match(/grandchild (\d+)/)?.[1]))
  assert.ok(alive(up.pid) && alive(grandchild))
  await manager.stop('demo')
  await until(() => !alive(grandchild))
  assert.equal(alive(up.pid), false)
  assert.equal((await manager.status('demo')).state, 'stopped', 'a module the launcher stopped is stopped, not failed')
})

test('a module runs at most once, and a port something else holds is not started over', async (t) => {
  const { manager, port } = await setup()
  t.after(() => manager.stopAllNow())
  await manager.start('demo')
  await assert.rejects(manager.start('demo'), (error) => error instanceof LauncherError && error.code === 'ALREADY_STARTED')
  await manager.stop('demo')
  await until(async () => (await manager.status('demo')).state === 'stopped')

  const holder = net.createServer().listen(port, '127.0.0.1')
  await new Promise((resolve) => holder.once('listening', resolve))
  t.after(() => holder.close())
  assert.equal((await manager.status('demo')).state, 'external')
  await assert.rejects(manager.start('demo'), (error) => error.code === 'PORT_IN_USE')
  await assert.rejects(manager.stop('demo'), (error) => error.code === 'NOT_STARTED')
})

test('a command that is not allowlisted, or an unknown id, is never run', async () => {
  const { manager } = await setup()
  await assert.rejects(manager.start('bad'), (error) => error.code === 'NOT_ALLOWED')
  await assert.rejects(manager.start('rm -rf /'), (error) => error.code === 'UNKNOWN_MODULE')
  assert.deepEqual(manager.startedHere(), [])
})

test('a module that exits on its own is failed, with its output kept', async () => {
  const { manager } = await setup(() => "console.log('boom'); process.exitCode = 3")
  await manager.start('demo')
  const failed = await until(async () => { const s = await manager.status('demo'); return s.state === 'failed' && s })
  assert.equal(failed.exitCode, 3)
  assert.deepEqual(manager.log('demo'), ['boom'])
})

test('stopAllNow stops every module the launcher started', async () => {
  const { manager } = await setup()
  await manager.start('demo')
  const pid = (await until(async () => { const s = await manager.status('demo'); return s.state === 'running' && s })).pid
  manager.stopAllNow()
  await until(() => !alive(pid))
})

test('the output kept is bounded', async () => {
  const { manager } = await setup(() => "for (let i = 0; i < 500; i++) console.log('line ' + i + ' ' + 'x'.repeat(900))")
  await manager.start('demo')
  await until(async () => (await manager.status('demo')).state === 'stopped' && manager.log('demo').length >= 200)
  const log = manager.log('demo')
  assert.ok(log.length <= 200)
  assert.ok(log.every((line) => line.length <= 503))
})

test('a server on either loopback address is seen, so a module vite started on localhost counts as running or as already there', async (t) => {
  const { probePort } = await import('./processes.js')
  for (const host of ['127.0.0.1', '::1']) {
    const server = net.createServer()
    const bound = await new Promise((resolve) => { server.once('error', () => resolve(false)); server.listen(0, host, () => resolve(true)) })
    if (!bound) { t.diagnostic(`${host} is not available here; skipped`); continue }
    const { port } = server.address()
    assert.equal(await probePort(port), true, host)
    await new Promise((resolve) => server.close(resolve))
    assert.equal(await probePort(port), false, `${host} after close`)
  }
})
