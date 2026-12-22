import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.19.9: a connected operations manager's rail in real Chrome has no Policy studio and the operations route is there; each of the four policy roles sees it, at 320px, in en-US
// and es-US, ltr and rtl, at 200% text: no horizontal overflow and 44px targets. Synthetic prototype data only.
const probe = async () => {
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    const { operationsModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const problems = []; let screens = 0
    const response = (body, status = 200) => ({ status, json: async () => body })
    for (const roles of [['operations-manager'], ['operations-manager', 'policy-author'], ['operations-manager', 'policy-reviewer'], ['operations-manager', 'auditor'], ['institution-admin']]) {
      for (const [language, dir, textSize] of [['en-US', 'ltr', 1], ['es-US', 'rtl', 2]]) {
        const old = document.querySelector('#app'); old.replaceWith(old.cloneNode(false))
        const store = createHost({ modules: [operationsModule], preferences: { language, locale: language, textSize, dir }, platform: { url: location.origin, development: true, online: true, fetchImpl: async url => (new URL(url, location.origin).pathname.endsWith('session') ? response({ actor: { id: 'person-1', roles } }) : response({ data: { rows: [] } })) } })
        await store.ready
        mountHost({ root: document.querySelector('#app'), store })
        await frame(); await frame(); screens++
        const label = `${roles.join('+')}/${language}/${dir}`
        const routes = [...document.querySelectorAll('#app nav.rail [data-route]')].map(el => el.dataset.route)
        const hasStudio = routes.includes('studio'), expectStudio = roles.some(role => ['policy-author', 'policy-reviewer', 'auditor', 'institution-admin'].includes(role))
        if (hasStudio !== expectStudio) problems.push(`${label}: Policy studio is ${hasStudio ? 'shown' : 'hidden'}, expected ${expectStudio ? 'shown' : 'hidden'}`)
        for (const route of ['ops']) if (!routes.includes(route)) problems.push(`${label}: ${route} is missing from the rail`)
        if (document.documentElement.scrollWidth > innerWidth + 1) problems.push(`${label}: horizontal overflow (${document.documentElement.scrollWidth} > ${innerWidth})`)
        for (const el of document.querySelectorAll('#app nav.rail .rail-item')) if (el.offsetParent !== null && el.getBoundingClientRect().height < 43.5) problems.push(`${label}: ${el.dataset.route} is ${el.getBoundingClientRect().height}px tall`)
      }
    }
    result({ problems: problems.slice(0, 20), screens, width: innerWidth })
  } catch (error) { result({ error: error.stack }) }
}

test('the operations rail has no Policy studio for a person with no policy role, and still fits at 320px in two languages and directions at 200% text, in real Chrome', { skip: !chrome, timeout: 180000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'studio-access-probe', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/studio-access-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/studio-access-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'operations-studio-access-'))
  let child, socket
  t.after(async () => { socket?.close(); if (child && child.exitCode === null && child.signalCode === null) { const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill(); await stopped } await server.close(); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) })
  await server.listen()
  child = spawn(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  const until = async fn => { for (let n = 0; n < 1200; n++) { const value = await fn(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 50)) } throw Error('Browser did not settle') }
  const port = await until(() => { try { return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { return null } })
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl)
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }))
  let sequence = 0; const pending = new Map()
  socket.addEventListener('message', event => { const data = JSON.parse(event.data), resolve = pending.get(data.id); if (resolve) { pending.delete(data.id); resolve(data.result) } })
  const call = (method, params = {}) => new Promise(resolve => { const id = ++sequence; pending.set(id, resolve); socket.send(JSON.stringify({ id, method, params })) })
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result?.value
  await call('Emulation.setDeviceMetricsOverride', { width: 320, height: 900, deviceScaleFactor: 1, mobile: true })
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/studio-access-probe` })
  const found = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
  assert.equal(found.error, undefined, found.error)
  assert.deepEqual(found.problems, [])
  assert.equal(found.width, 320)
  assert.equal(found.screens, 10, `the probe audited ${found.screens} screens`)
})
