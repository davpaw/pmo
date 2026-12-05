import test from 'node:test'
import assert from 'node:assert/strict'
import net from 'node:net'
import { launchFixtureProcess, until } from './browser-journeys.test-support.mjs'

test('browser fixture cleanup kills an owned grandchild after its npm-like parent exits first', { skip: process.platform === 'win32', timeout: 15000 }, async t => {
  const cleanup = []
  let descendant
  t.after(async () => {
    for (const stop of cleanup.reverse()) await stop()
    // Also clean the intentional regression specimen if the assertion fails on an older implementation.
    if (descendant) { try { process.kill(descendant.pid, 'SIGKILL') } catch (error) { if (error.code !== 'ESRCH') throw error } }
  })
  const grandchild = `const net=require('node:net');process.on('SIGTERM',()=>{});const server=net.createServer().listen(0,'127.0.0.1',()=>console.log(JSON.stringify({pid:process.pid,port:server.address().port})));`
  const parent = `const{spawn}=require('node:child_process');spawn(process.execPath,['-e',${JSON.stringify(grandchild)}],{stdio:['ignore',process.stdout,process.stderr]});process.on('SIGTERM',()=>process.exit(0));`
  const fixture = launchFixtureProcess(process.execPath, ['-e', parent], process.env, process.cwd(), cleanup)
  let output = ''
  fixture.child.stdout.on('data', chunk => { output += chunk })
  descendant = await until(() => { try { return JSON.parse(output.trim()) } catch { return false } }, 'owned grandchild startup', 5000)
  const listening = () => new Promise(resolve => {
    const socket = net.connect({ host: '127.0.0.1', port: descendant.port })
    socket.once('connect', () => { socket.destroy(); resolve(true) })
    socket.once('error', () => { socket.destroy(); resolve(false) })
  })
  assert.equal(await listening(), true)
  await fixture.stop()
  await until(async () => !(await listening()), 'Vite-like grandchild must release its listener after group termination', 2000)
  assert.equal(fixture.child.stdout.destroyed, true)
  descendant = null
  await fixture.stop() // Repeated teardown does not signal a reused process group.
})
