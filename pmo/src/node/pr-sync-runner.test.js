import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { syncPrStateInChild } from './pr-sync-runner.js'
import { createPrMiddleware } from './pr-http.js'

test('a child PR sync is coalesced and leaves another HTTP request responsive until explicitly released', async t => {
  let child, launches = 0, launched
  const started = new Promise(resolve => { launched = resolve })
  const root = process.cwd() + '/fixture-pr-worker'
  const sync = () => syncPrStateInChild({ root, read: () => ({ ok: true, pullRequests: [] }), launch: (_node, args, options) => {
    launches++
    assert.deepEqual(args.slice(-2), ['prs', 'sync'])
    assert.equal(options.timeout, 240000)
    child = spawn(process.execPath, ['-e', "process.on('message', () => process.exit(0))"], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] })
    launched()
    return child
  } })
  const middleware = createPrMiddleware({ load: () => null, sync })
  const server = createServer((req, res) => { if (req.url === '/facts') { res.end('responsive'); return }; middleware(req, res, () => { res.statusCode = 404; res.end() }) })
  t.after(() => { child?.kill(); server.closeAllConnections(); server.close() })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const url = `http://127.0.0.1:${server.address().port}`
  let completed = false
  const request = fetch(url+'/api/pmo/prs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).then(value => { completed = true; return value })
  await started
  const joined = sync()
  assert.equal(await (await fetch(url+'/facts')).text(), 'responsive')
  assert.equal(completed, false)
  assert.equal(launches, 1)
  child.send('finish')
  assert.equal((await request).status, 200)
  assert.equal((await joined).ok, true)
})
