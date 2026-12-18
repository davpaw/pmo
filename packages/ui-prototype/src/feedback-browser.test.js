import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

test('pilot and demo mount feedback with both launch methods; marketing and production stay disabled', { skip: !chrome, timeout: 60000 }, async t => {
  const servers = [], profile = mkdtempSync(join(tmpdir(), 'feedback-surfaces-'))
  let child, socket
  t.after(async () => { socket?.close(); if (child && child.exitCode === null && child.signalCode === null) { const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill(); await stopped } await Promise.all(servers.map(server => server.close())); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) })
  const until = async fn => { for (let n = 0; n < 400; n++) { const value = await fn(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 50)) } throw Error('Surface did not settle') }
  child = spawn(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  const port = await until(() => { try { return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { return null } })
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl)
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }))
  let sequence = 0; const pending = new Map()
  socket.addEventListener('message', event => { const data = JSON.parse(event.data), resolve = pending.get(data.id); if (resolve) { pending.delete(data.id); resolve(data.result) } })
  const call = (method, params = {}) => new Promise(resolve => { const id = ++sequence; pending.set(id, resolve); socket.send(JSON.stringify({ id, method, params })) })
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value
  for (const [root, environment, path, module] of [
    [fileURLToPath(new URL('..', import.meta.url)), 'pilot', '/', 'ui-prototype'],
    [fileURLToPath(new URL('../../..', import.meta.url)), 'demo', '/demo.html', 'root-app'],
  ]) {
    const received = []
    const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{
      name: 'feedback-runtime-fixture',
      transformIndexHtml: () => [{ tag: 'script', injectTo: 'head-prepend', children: `window.HIGHERED_FEEDBACK={environment:${JSON.stringify(environment)},endpoint:'/fixture-feedback',getToken:()=> 'runtime-reviewer'}` }],
      configureServer(vite) { vite.middlewares.use('/fixture-feedback', (req, res) => { let body = ''; req.on('data', chunk => { body += chunk }); req.on('end', () => { received.push({ body: JSON.parse(body), authorization: req.headers.authorization }); res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ ok: true, key: 'TEST-1' })) }) }) },
    }] })
    servers.push(server); await server.listen()
    const origin = `http://127.0.0.1:${server.httpServer.address().port}`
    await call('Page.navigate', { url: origin + path })
    await until(() => evaluate('Boolean(document.getElementById("highered-feedback-launcher"))'))
    assert.equal(await evaluate('Boolean(document.querySelector("main[data-private]"))'), true)
    await evaluate('document.getElementById("highered-feedback-launcher").shadowRoot.querySelector("button").click()')
    assert.equal(await evaluate('Boolean(document.getElementById("highered-feedback"))'), true)
    await evaluate('window.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape"}))')
    assert.equal(await evaluate('Boolean(document.getElementById("highered-feedback"))'), false)
    await evaluate('window.dispatchEvent(new KeyboardEvent("keydown",{code:"KeyF",altKey:true,shiftKey:true}))')
    await evaluate(`(()=>{const shadow=document.getElementById('highered-feedback').shadowRoot;[...shadow.querySelectorAll('button')].find(button=>button.textContent==='Whole screen').click();shadow.querySelector('textarea').value='Move the navigation';shadow.querySelector('form').dispatchEvent(new Event('submit',{cancelable:true}))})()`)
    await until(() => received.length)
    assert.equal(received[0].authorization, 'Bearer runtime-reviewer')
    assert.equal(received[0].body.environment, environment)
    assert.equal(received[0].body.module, module)
    assert.equal(JSON.stringify(received[0].body).includes('runtime-reviewer'), false)
    const helper = '/src/feedback.js'
    assert.equal(await evaluate(`(async()=>{document.getElementById('highered-feedback-launcher').remove();const {installSurfaceFeedback}=await import('${helper}');return installSurfaceFeedback({environment:'prod',endpoint:'/fixture-feedback'})===null})()`), true)
    if (environment === 'demo') {
      await call('Page.navigate', { url: origin + '/' })
      await until(() => evaluate('document.querySelector("#app")?.childElementCount > 0'))
      assert.equal(await evaluate('Boolean(document.getElementById("highered-feedback-launcher"))'), false)
    }
  }
})
